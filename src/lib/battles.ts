import "server-only";
import { allRows } from "@/lib/all-rows";
import { choosePairs } from "@/lib/pairing";
import { getMyStars, getViewer } from "@/lib/viewer";

export type Song = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  pitch: string;
  stars: number | null;
};
export type Pair = [Song, Song];

export async function getBattlePairs(
  viewer: Awaited<ReturnType<typeof getViewer>>,
  count = 6,
): Promise<Pair[]> {
  const { supabase, userId } = viewer;
  const [tracks, battles, stars] = await Promise.all([
    allRows<{ id: string; global_elo: number; axes: Record<string, number | null> }>(
      "tracks",
      (from, to) =>
        supabase
          .from("tracks")
          .select("id, global_elo, axes", { count: "exact" })
          .order("id")
          .range(from, to),
    ),
    userId
      ? supabase
          .from("elo_matchups")
          .select("winner_track_id, loser_track_id")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1000)
      : { data: [], error: null },
    getMyStars(viewer),
  ]);
  if (battles.error) throw new Error(`Loading battles failed: ${battles.error.message}`);

  // Songs with blank scores can't teach us anything about taste.
  const ready = tracks.filter((t) => Object.values(t.axes).every((v) => v !== null));
  const pairs = choosePairs(
    ready,
    battles.data.map((b) => [b.winner_track_id, b.loser_track_id]),
    count,
  );
  if (pairs.length === 0) return [];

  const details = await supabase
    .from("tracks")
    .select("id, artist, title, artwork_url, preview_url, tasting_notes")
    .in("id", pairs.flat());
  if (details.error) throw new Error(`Loading songs failed: ${details.error.message}`);

  const songs = new Map<string, Song>(
    details.data.map(({ tasting_notes, ...t }) => [
      t.id,
      { ...t, pitch: tasting_notes?.pitch ?? "", stars: stars[t.id] ?? null },
    ]),
  );
  return pairs.flatMap(([a, b]) => {
    const pair = [songs.get(a), songs.get(b)];
    return pair[0] && pair[1] ? [pair as Pair] : [];
  });
}
