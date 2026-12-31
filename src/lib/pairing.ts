export type Candidate = { id: string; global_elo: number };

export const pairKey = (a: string, b: string) => [a, b].sort().join(":");

const CLOSEST = 15;

function shuffle<T>(items: T[], random: () => number) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Picks battles between songs with similar global ELO. Songs this user has
 * battled least come first, pairs they've already battled are skipped, and no
 * song appears twice in one batch.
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

  let pool = shuffle(songs, random).sort(
    (a, b) => (times.get(a.id) ?? 0) - (times.get(b.id) ?? 0),
  );
  const pairs: [string, string][] = [];

  for (const first of [...pool]) {
    if (pairs.length === count) break;
    if (!pool.includes(first)) continue;
    const rivals = pool
      .filter((s) => s.id !== first.id && !done.has(pairKey(first.id, s.id)))
      .sort(
        (a, b) =>
          Math.abs(a.global_elo - first.global_elo) -
          Math.abs(b.global_elo - first.global_elo),
      )
      .slice(0, CLOSEST);
    if (rivals.length === 0) continue;
    const second = rivals[Math.floor(random() * rivals.length)];
    pairs.push(random() < 0.5 ? [first.id, second.id] : [second.id, first.id]);
    pool = pool.filter((s) => s !== first && s !== second);
  }
  return pairs;
}
