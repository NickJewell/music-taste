export const SORTS = {
  mine: "Your ranking",
  stars: "Your stars",
  elo: "Everyone’s battles",
  community: "Everyone’s stars",
} as const;
export type Sort = keyof typeof SORTS;

export type Measured = {
  id: string;
  artist: string;
  title: string;
  stars: number | null;
  /** The viewer's own ranking, or null if they haven't rated or battled the song. */
  mine: { score: number; wins: number; losses: number } | null;
  elo: number;
  battles: number;
  starCount: number;
  starTotal: number;
};

// Until a song has plenty of votes, treat it as if it also had this many neutral ones,
// so one lucky vote can't top a chart.
const NEUTRAL_VOTES = 5;
const steadyElo = (s: Measured) =>
  ((s.elo - 1500) * s.battles) / (s.battles + NEUTRAL_VOTES) + 1500;
const steadyStars = (s: Measured) =>
  (s.starTotal + 3 * NEUTRAL_VOTES) / (s.starCount + NEUTRAL_VOTES);

/** What a song is sorted by, or null if it has no votes of that kind. */
function value(song: Measured, sort: Sort): number | null {
  switch (sort) {
    case "mine":
      return song.mine?.score ?? null;
    case "stars":
      return song.stars;
    case "elo":
      return song.battles ? steadyElo(song) : null;
    case "community":
      return song.starCount ? steadyStars(song) : null;
  }
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The real figure and how many votes are behind it. */
function measure(song: Measured, sort: Sort): string | undefined {
  switch (sort) {
    case "mine": {
      if (!song.mine) return "Not ranked yet";
      const battles = song.mine.wins + song.mine.losses;
      return `${Math.round(song.mine.score)} points, ${count(battles, "battle")}`;
    }
    case "stars":
      return undefined; // The song's own star row already shows it.
    case "elo":
      return song.battles
        ? `${Math.round(song.elo)} points from ${count(song.battles, "battle")}`
        : "No battles yet";
    case "community":
      return song.starCount
        ? `${(song.starTotal / song.starCount).toFixed(1)} stars from ${count(song.starCount, "rating")}`
        : "No ratings yet";
  }
}

/**
 * Songs in order. `rank` is always the place counting from the highest, and songs
 * without votes come last whichever way round the list is.
 */
export function orderSongs<T extends Measured>(songs: T[], sort: Sort, lowestFirst: boolean) {
  const byName = (a: T, b: T) =>
    a.artist.localeCompare(b.artist, "en") ||
    a.title.localeCompare(b.title, "en") ||
    (a.id < b.id ? -1 : 1);
  const voted = songs
    .flatMap((song) => {
      const v = value(song, sort);
      return v === null ? [] : [{ song, v }];
    })
    .sort((a, b) => b.v - a.v || byName(a.song, b.song))
    .map(({ song }, i) => ({ ...song, rank: i + 1, measure: measure(song, sort) }));
  if (lowestFirst) voted.reverse();
  const unvoted = songs
    .filter((s) => value(s, sort) === null)
    .sort(byName)
    .map((song) => ({ ...song, rank: null, measure: measure(song, sort) }));
  return [...voted, ...unvoted];
}
