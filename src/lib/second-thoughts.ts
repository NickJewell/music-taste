import "server-only";
import { allRows } from "@/lib/all-rows";
import { findDoubts, type Battle, type Rating } from "@/lib/rerate";
import type { getViewer } from "@/lib/viewer";

type Song = { id: string; artist: string; title: string; artwork_url: string | null; preview_url: string };
export type SecondThought = {
  song: Song;
  stars: number;
  suggested: number;
  against: { id: string; title: string; stars: number }[];
};

/** Songs whose stars the viewer's battles keep contradicting, or just one song's if given. */
export async function getSecondThoughts(
  { supabase, userId }: Awaited<ReturnType<typeof getViewer>>,
  trackId?: string,
  most = 3,
): Promise<SecondThought[]> {
  if (!userId) return [];
  const [ratings, battles] = await Promise.all([
    allRows<Rating>("ratings", (from, to) =>
      supabase
        .from("star_ratings")
        .select("track_id, stars, updated_at", { count: "exact" })
        .eq("user_id", userId)
        .order("track_id")
        .range(from, to),
    ),
    allRows<Battle>("battles", (from, to) => {
      const mine = supabase
        .from("elo_matchups")
        .select("winner_track_id, loser_track_id, created_at", { count: "exact" })
        .eq("user_id", userId);
      return (trackId ? mine.or(`winner_track_id.eq.${trackId},loser_track_id.eq.${trackId}`) : mine)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to);
    }),
  ]);
  const stars = new Map(ratings.map((r) => [r.track_id, Number(r.stars)]));
  const doubts = findDoubts(ratings.map((r) => ({ ...r, stars: Number(r.stars) })), battles)
    .filter((d) => !trackId || d.trackId === trackId)
    .slice(0, most);
  if (!doubts.length) return [];

  const { data, error } = await supabase
    .from("tracks")
    .select("id, artist, title, artwork_url, preview_url")
    .in("id", [...new Set(doubts.flatMap((d) => [d.trackId, ...d.against]))])
    .returns<Song[]>();
  if (error) throw new Error(`Loading songs to re-rate failed: ${error.message}`);
  const songs = new Map(data.map((s) => [s.id, s]));
  return doubts.flatMap((d) => {
    const song = songs.get(d.trackId);
    const against = d.against.flatMap((id) => {
      const other = songs.get(id);
      return other ? [{ id, title: other.title, stars: stars.get(id)! }] : [];
    });
    return song ? [{ song, stars: d.stars, suggested: d.suggested, against }] : [];
  });
}
