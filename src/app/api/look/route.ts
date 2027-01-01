import { z } from "zod";
import { LOOKS, type Look } from "@/lib/look";
import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

const Choice = z.object({ look: z.enum(Object.keys(LOOKS) as [Look, ...Look[]]) });

/** Remembers the user's style. Signed out, it stays on the device. */
export async function PUT(request: Request) {
  const choice = Choice.safeParse(await request.json().catch(() => null));
  if (!choice.success) return Response.json({ error: "That style couldn't be read." }, { status: 400 });
  const { userId } = await getViewer();
  if (!userId) return new Response(null, { status: 204 });

  const { error } = await createServiceClient().from("user_profiles").upsert({ id: userId, look: choice.data.look });
  if (error) {
    console.error("Saving a style failed:", error);
    return Response.json({ error: "Couldn't save that style." }, { status: 500 });
  }
  return new Response(null, { status: 204 });
}
