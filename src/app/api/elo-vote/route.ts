import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

const Vote = z.object({
  battleId: z.uuid(),
  winnerId: z.uuid(),
  loserId: z.uuid(),
}).refine((v) => v.winnerId !== v.loserId);

export async function POST(request: Request) {
  const { userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to save votes." }, { status: 401 });

  const vote = Vote.safeParse(await request.json().catch(() => null));
  if (!vote.success) return Response.json({ error: "That vote couldn't be read." }, { status: 400 });

  const { data, error } = await createServiceClient().rpc("record_battle", {
    p_battle_id: vote.data.battleId,
    p_user_id: userId,
    p_winner_id: vote.data.winnerId,
    p_loser_id: vote.data.loserId,
  });
  if (error) {
    console.error("Recording a battle failed:", error);
    return Response.json({ error: "Couldn't save that vote." }, { status: 500 });
  }
  return Response.json(data);
}
