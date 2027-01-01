import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

// stars: null removes the rating, and 0 is the skull.
const Rating = z.object({
  trackId: z.uuid(),
  stars: z.number().min(0).max(5).multipleOf(0.5).nullable(),
});

export async function POST(request: Request) {
  const { userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to rate songs." }, { status: 401 });

  const rating = Rating.safeParse(await request.json().catch(() => null));
  if (!rating.success) return Response.json({ error: "That rating couldn't be read." }, { status: 400 });

  const { error } = await createServiceClient().rpc("set_star_rating", {
    p_user_id: userId,
    p_track_id: rating.data.trackId,
    p_stars: rating.data.stars,
  });
  if (error) {
    console.error("Saving a rating failed:", error);
    return Response.json({ error: "Couldn't save that rating." }, { status: 500 });
  }
  return Response.json({ stars: rating.data.stars });
}
