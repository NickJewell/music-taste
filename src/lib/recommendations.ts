import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import type { Scores } from "@/lib/axes";
import type { getViewer } from "@/lib/viewer";

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];
type Because = { id: string; artist: string; title: string; artwork_url: string | null };
export type Recommendation = {
  position: number;
  source: "liked" | "winner" | "bridge";
  reason: string | null;
  track: Because & { preview_url: string; tasting_notes: { pitch?: string } | null; axes: Partial<Scores> | null };
  because: Because;
};
type List = { created_at: string; recommendations: Recommendation[] };

/** Ratings and battles needed before the first list. make_recommendations checks this too. */
const NEEDED = 5;

async function latestList(supabase: Supabase, userId: string) {
  const { data, error } = await supabase
    .from("recommendation_lists")
    .select(
      "created_at, recommendations(position, source, reason, track:tracks!recommendations_track_id_fkey(id, artist, title, artwork_url, preview_url, tasting_notes, axes), because:tracks!recommendations_because_track_id_fkey(id, artist, title, artwork_url))",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    // Next.js answers a repeated read in one page load from memory, unless it has its own signal.
    // The second read below has to see the list that was just made.
    .abortSignal(new AbortController().signal)
    .returns<List[]>();
  if (error) throw new Error(`Loading recommendations failed: ${error.message}`);
  const list = data[0];
  list?.recommendations.sort((a, b) => a.position - b.position);
  return list ?? null;
}

/**
 * The user's newest list. Their first is made here, the first time they look once they have
 * enough votes. Every later one is made overnight.
 */
export async function getRecommendations(
  supabase: Supabase,
  userId: string,
): Promise<{ list: List } | { list: null; votesNeeded: number }> {
  const existing = await latestList(supabase, userId);
  if (existing) return { list: existing };

  const made = await createServiceClient().rpc("make_recommendations", { p_user_id: userId, p_first_only: true });
  if (made.error) throw new Error(`Making a first list failed: ${made.error.message}`);
  const list = await latestList(supabase, userId);
  if (list) return { list };

  const [ratings, battles] = await Promise.all(
    ["star_ratings", "elo_matchups"].map((table) =>
      supabase.from(table).select("*", { count: "exact", head: true }).eq("user_id", userId),
    ),
  );
  if (ratings.error || battles.error) throw new Error("Counting votes failed");
  return {
    list: null,
    votesNeeded: Math.max(0, NEEDED - (ratings.count ?? 0) - (battles.count ?? 0)),
  };
}
