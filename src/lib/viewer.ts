import "server-only";
import { allRows } from "@/lib/all-rows";
import { createClient } from "@/lib/supabase/server";

/** The visitor's own database client, and their user id if they're signed in. */
export async function getViewer() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

/** The viewer's star ratings by track id. Row-level security limits this to their own. */
export async function getMyStars({
  supabase,
  userId,
}: Awaited<ReturnType<typeof getViewer>>): Promise<Record<string, number>> {
  if (!userId) return {};
  const ratings = await allRows<{ track_id: string; stars: number }>("ratings", (from, to) =>
    supabase
      .from("star_ratings")
      .select("track_id, stars", { count: "exact" })
      .eq("user_id", userId)
      .order("track_id")
      .range(from, to),
  );
  return Object.fromEntries(ratings.map((r) => [r.track_id, Number(r.stars)]));
}
