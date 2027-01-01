/** Ratings that a user's own battles keep disagreeing with. */

export type Rating = { track_id: string; stars: number; updated_at: string };
export type Battle = { winner_track_id: string; loser_track_id: string; created_at: string };
export type Doubt = {
  trackId: string;
  stars: number;
  /** What the battles point to. */
  suggested: number;
  /** The songs it beat that were rated higher, or lost to that were rated lower. Newest first. */
  against: string[];
};

/** How many different songs must disagree with a rating before it's worth mentioning. */
const ENOUGH = 2;

/**
 * Only battles since the rating was last set count, so changing it or choosing to keep it settles
 * the matter until new battles say otherwise. Battles must be newest first.
 */
export function findDoubts(ratings: Rating[], battles: Battle[]): Doubt[] {
  const rated = new Map(ratings.map((r) => [r.track_id, r]));
  // The latest result against each opponent, so a repeated battle counts once.
  const results = new Map<string, Map<string, boolean>>();
  const note = (id: string, opponent: string, won: boolean, at: string) => {
    const mine = rated.get(id);
    if (!mine || Date.parse(at) <= Date.parse(mine.updated_at)) return;
    const row = results.get(id) ?? new Map<string, boolean>();
    if (!row.has(opponent)) row.set(opponent, won);
    results.set(id, row);
  };
  for (const b of battles) {
    note(b.winner_track_id, b.loser_track_id, true, b.created_at);
    note(b.loser_track_id, b.winner_track_id, false, b.created_at);
  }

  const doubts: Doubt[] = [];
  for (const [id, row] of results) {
    const { stars } = rated.get(id)!;
    const all = [...row].map(([opponent, won]) => ({ opponent, won, stars: rated.get(opponent)?.stars }));
    const wins = all.filter((r) => r.won).length;
    const beat = all.filter((r) => r.won && r.stars !== undefined && r.stars > stars);
    const lostTo = all.filter((r) => !r.won && r.stars !== undefined && r.stars < stars);
    // It has to do better (or worse) than it does the opposite, or the rating is fair enough.
    const up = beat.length >= ENOUGH && beat.length > all.length - wins;
    const down = stars > 0.5 && lostTo.length >= ENOUGH && lostTo.length > wins;
    if (!up && !down) continue;
    const against = up ? beat : lostTo;
    const theirs = against.map((r) => r.stars!);
    doubts.push({
      trackId: id,
      stars,
      // Level with the nearest of the songs that disagree, which is as much as they show.
      // A skull is never suggested. Hating a song is the user's call.
      suggested: up ? Math.min(...theirs) : Math.max(0.5, ...theirs),
      against: against.map((r) => r.opponent),
    });
  }
  return doubts.sort(
    (a, b) =>
      b.against.length - a.against.length ||
      Math.abs(b.suggested - b.stars) - Math.abs(a.suggested - a.stars) ||
      a.trackId.localeCompare(b.trackId),
  );
}
