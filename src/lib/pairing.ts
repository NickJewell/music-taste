export type Candidate = {
  id: string;
  global_elo: number;
  /** The user's own score for it, or null if they haven't rated or battled it. */
  mine: number | null;
  family: string | null;
  /** Ids of the genres at the heart of the song. */
  core: number[];
};

export const pairKey = (a: string, b: string) => [a, b].sort().join(":");

const CLOSEST = 15;
/** A contest between songs further apart than this is a foregone conclusion. */
const FAIR_GAP = 150;
/** One battle in this many leaves the genre, so songs from different genres can still be ranked together. */
const LEAP_EVERY = 6;

/** How alike two songs are in genre: 2 if they share a core genre, 1 for the same family, 0 if neither. */
export const kinship = (a: Candidate, b: Candidate) =>
  a.core.some((g) => b.core.includes(g)) ? 2 : a.family !== null && a.family === b.family ? 1 : 0;

/** Keeps the songs from the same genre, or for a leap the songs from others. */
const suited = <T extends Candidate>(song: Candidate, rivals: T[], leap: boolean) =>
  rivals.filter((r) => kinship(song, r) > 0 !== leap);

/** Picks a rival. Ones sharing a core genre come up more. */
const pickRival = <T extends Candidate>(song: Candidate, rivals: T[], random: () => number) =>
  weighted(rivals, (r) => (kinship(song, r) === 2 ? 3 : 1), random);

// What a batch is made of. A contest is between two songs close together in the user's own
// ranking, mostly near the top. A challenge puts a song they haven't ranked against one of
// their best. Fresh pairs keep the rest of the catalogue coming through.
const BATCH = ["contest", "challenge", "contest", "fresh", "contest", "fresh"] as const;
const CONTENDERS = 6;
const RANKED_ENOUGH = 10;

function shuffle<T>(items: T[], random: () => number) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Battles between songs with similar global ELO, in the same genre unless it's a leap. Songs this user has battled least come
 * first, pairs they've already battled are skipped, and no song appears twice in one batch.
 */
function freshPairs(
  songs: Candidate[],
  battled: [string, string][],
  count: number,
  random: () => number,
  isLeap: (i: number) => boolean,
): [string, string][] {
  const done = new Set(battled.map(([a, b]) => pairKey(a, b)));
  const times = new Map<string, number>();
  for (const id of battled.flat()) times.set(id, (times.get(id) ?? 0) + 1);

  let pool = shuffle(songs, random).sort(
    (a, b) => (times.get(a.id) ?? 0) - (times.get(b.id) ?? 0),
  );
  const pairs: [string, string][] = [];

  for (const first of [...pool]) {
    if (pairs.length === count) break;
    if (!pool.includes(first)) continue;
    const open = pool.filter((s) => s.id !== first.id && !done.has(pairKey(first.id, s.id)));
    const fitting = suited(first, open, isLeap(pairs.length));
    // Better a battle outside the genre than none.
    const rivals = (fitting.length ? fitting : open)
      .sort(
        (a, b) =>
          Math.abs(a.global_elo - first.global_elo) -
          Math.abs(b.global_elo - first.global_elo),
      )
      .slice(0, CLOSEST);
    const second = pickRival(first, rivals, random);
    if (!second) continue;
    pairs.push(random() < 0.5 ? [first.id, second.id] : [second.id, first.id]);
    pool = pool.filter((s) => s !== first && s !== second);
  }
  return pairs;
}

/** Picks one item, each with its own chance. */
function weighted<T>(items: T[], weight: (item: T, i: number) => number, random: () => number) {
  const weights = items.map(weight);
  let left = random() * weights.reduce((a, b) => a + b, 0);
  return items.find((_, i) => (left -= weights[i]) < 0) ?? items.at(-1);
}

/**
 * Picks the next battles so that a user's best songs keep having to defend their places.
 * Most are between songs of the same genre, with the odd leap outside it.
 */
export function choosePairs(
  songs: Candidate[],
  battled: [string, string][],
  count: number,
  random: () => number = Math.random,
): [string, string][] {
  const done = new Set(battled.map(([a, b]) => pairKey(a, b)));
  const times = new Map<string, number>();
  for (const id of battled.flat()) times.set(id, (times.get(id) ?? 0) + 1);

  // Shuffled first, so songs on the same score aren't always in the same order.
  const ranked = shuffle(songs, random)
    .flatMap((s) => (s.mine === null ? [] : [{ ...s, score: s.mine }]))
    .sort((a, b) => b.score - a.score);
  const offset = Math.floor(random() * LEAP_EVERY);
  const isLeap = (i: number) => i % LEAP_EVERY === offset;
  if (ranked.length < RANKED_ENOUGH) return freshPairs(songs, battled, count, random, isLeap);

  const used = new Set<string>();
  const place = new Map(ranked.map((s, i) => [s.id, i]));
  // Higher places come up more often. Songs that have already fought a lot come up less.
  const chance = (s: { id: string }) =>
    1 / (place.get(s.id)! + CONTENDERS) ** 2 / (1 + (times.get(s.id) ?? 0) / 4);
  const free = (id: string, rival?: string) =>
    !used.has(id) && id !== rival && !(rival && done.has(pairKey(id, rival)));
  const pairs: [string, string][] = [];
  const add = (a: string, b: string) => {
    used.add(a).add(b);
    pairs.push(random() < 0.5 ? [a, b] : [b, a]);
  };

  for (let i = 0; i < count; i++) {
    const kind = BATCH[i % BATCH.length];
    const first =
      kind === "fresh" ? undefined : weighted(ranked.filter((s) => free(s.id)), chance, random);
    if (first && kind === "contest") {
      const gap = (s: { score: number }) => Math.abs(s.score - first.score);
      const rivals = suited(first, ranked, isLeap(i))
        .filter((s) => free(s.id, first.id) && gap(s) <= FAIR_GAP)
        .sort((a, b) => gap(a) - gap(b))
        .slice(0, CONTENDERS);
      const rival = pickRival(first, rivals, random);
      if (rival) {
        add(first.id, rival.id);
        continue;
      }
    }
    // Also where a contest ends up when no ranked song of its genre is a fair match.
    if (first) {
      const unknown = songs.filter((s) => s.mine === null && free(s.id, first.id));
      const rival = pickRival(first, suited(first, unknown, isLeap(i)), random);
      if (rival) {
        add(first.id, rival.id);
        continue;
      }
    }
    const [pair] = freshPairs(songs.filter((s) => free(s.id)), battled, 1, random, () => isLeap(i));
    if (pair) add(...pair);
  }
  return pairs;
}
