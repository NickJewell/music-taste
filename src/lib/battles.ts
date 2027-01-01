import "server-only";
import type { Scores } from "@/lib/axes";
import { allRows } from "@/lib/all-rows";
import { choosePairs } from "@/lib/pairing";
import type { getViewer } from "@/lib/viewer";

export type Song = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  pitch: string;
  axes: Partial<Scores> | null;
  stars: number | null;
};
export type Pair = [Song, Song];

export async function getBattlePairs(
  viewer: Awaited<ReturnType<typeof getViewer>>,
  count = 6,
): Promise<Pair[]> {
  const { supabase, userId } = viewer;
  const [tracks, genres, battles, ranking] = await Promise.all([
    allRows<{ id: string; global_elo: number; scene_family: string | null; axes: Record<string, number | null> }>(
      "tracks",
      (from, to) =>
        supabase
          .from("tracks")
          .select("id, global_elo, scene_family, axes", { count: "exact" })
          .order("id")
          .range(from, to),
    ),
    allRows<{ track_id: string; genre_id: number }>("core genres", (from, to) =>
      supabase
        .from("track_genres")
        .select("track_id, genre_id", { count: "exact" })
        .eq("strength", "core")
        .order("track_id")
        .order("genre_id")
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
    userId
      ? allRows<{ track_id: string; stars: number | null; score: number }>(
          "the ranking",
          (from, to) =>
            supabase
              .from("personal_rankings")
              .select("track_id, stars, score", { count: "exact" })
              .eq("user_id", userId)
              .order("track_id")
              .range(from, to),
        )
      : [],
  ]);
  if (battles.error) throw new Error(`Loading battles failed: ${battles.error.message}`);

  const mine = new Map(ranking.map((r) => [r.track_id, r]));
  const core = new Map<string, number[]>();
  for (const g of genres) core.set(g.track_id, [...(core.get(g.track_id) ?? []), g.genre_id]);
  // Songs with blank scores can't teach us anything about taste, and nobody wants to sit through
  // one they hate.
  const ready = tracks.filter((t) => Number(mine.get(t.id)?.stars ?? 1) > 0 && Object.values(t.axes).every((v) => v !== null));
  const pairs = choosePairs(
    ready.map((t) => ({
      id: t.id,
      global_elo: t.global_elo,
      family: t.scene_family,
      core: core.get(t.id) ?? [],
      mine: mine.has(t.id) ? Number(mine.get(t.id)!.score) : null,
    })),
    battles.data.map((b) => [b.winner_track_id, b.loser_track_id]),
    count,
  );
  if (pairs.length === 0) return [];

  const details = await supabase
    .from("tracks")
    .select("id, artist, title, artwork_url, preview_url, tasting_notes, axes")
    .in("id", pairs.flat());
  if (details.error) throw new Error(`Loading songs failed: ${details.error.message}`);

  const songs = new Map<string, Song>(
    details.data.map(({ tasting_notes, ...t }) => [
      t.id,
      { ...t, pitch: tasting_notes?.pitch ?? "", stars: mine.get(t.id)?.stars == null ? null : Number(mine.get(t.id)!.stars) },
    ]),
  );
  return pairs.flatMap(([a, b]) => {
    const pair = [songs.get(a), songs.get(b)];
    return pair[0] && pair[1] ? [pair as Pair] : [];
  });
}
