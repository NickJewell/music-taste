import type { AxisKey, Scores } from "@/lib/axes";

export type MapSong = {
  id: string;
  title: string;
  artist: string;
  artwork_url: string | null;
  preview_url: string;
  axes: Scores;
  elo: number;
  stars: number | null;
  /** The viewer's own ranking score, or null if they haven't rated or battled the song. */
  mine: number | null;
};
export type Spot = {
  x: number;
  y: number;
  /** Songs to try first, then the viewer's own favourites, then everything else. */
  songs: MapSong[];
  liked: number;
};

/** Above 1500 means rated over 3 stars, or winning battles. */
export const isLiked = (s: MapSong) => s.mine !== null && s.mine > 1500;

/**
 * Scores are whole numbers from 1 to 10, so many songs land on exactly the same point.
 * Each point becomes one spot on the map that holds all of them.
 */
export function spots(songs: MapSong[], x: AxisKey, y: AxisKey, first: string[]): Spot[] {
  const found = new Map<string, Spot>();
  for (const song of songs) {
    const at = `${song.axes[x]},${song.axes[y]}`;
    if (!found.has(at)) found.set(at, { x: song.axes[x], y: song.axes[y], songs: [], liked: 0 });
    const spot = found.get(at)!;
    spot.songs.push(song);
    if (isLiked(song)) spot.liked++;
  }
  const place = (s: MapSong) => (first.includes(s.id) ? first.indexOf(s.id) : first.length);
  for (const spot of found.values()) {
    spot.songs.sort(
      (a, b) =>
        place(a) - place(b) ||
        (b.mine ?? 0) - (a.mine ?? 0) ||
        b.elo - a.elo ||
        (a.id < b.id ? -1 : 1),
    );
  }
  // Top row first, left to right, so the keyboard moves through it like a page.
  return [...found.values()].sort((a, b) => b.y - a.y || a.x - b.x);
}

/** Where the songs the viewer likes sit, and how widely they spread. Needs a few to mean anything. */
export function cluster(songs: MapSong[], x: AxisKey, y: AxisKey) {
  const liked = songs.filter(isLiked);
  if (liked.length < 3) return null;
  const along = (key: AxisKey) => {
    const values = liked.map((s) => s.axes[key]);
    const middle = values.reduce((a, b) => a + b, 0) / values.length;
    const spread = Math.sqrt(values.reduce((a, v) => a + (v - middle) ** 2, 0) / values.length);
    return { middle, spread: Math.max(1, spread) };
  };
  return { x: along(x), y: along(y) };
}

export function nearest(all: Spot[], x: number, y: number): Spot | undefined {
  const gap = (s: Spot) => (s.x - x) ** 2 + (s.y - y) ** 2;
  return all.reduce<Spot | undefined>((best, s) => (!best || gap(s) < gap(best) ? s : best), undefined);
}
