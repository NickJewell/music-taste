import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

const Change = z.union([
  z.strictObject({ name: z.string().trim().min(1).max(100) }),
  z.strictObject({ add: z.uuid() }),
  z.strictObject({ remove: z.uuid() }),
  z.strictObject({ order: z.array(z.uuid()).min(1).max(500) }),
]);
type Context = { params: Promise<{ id: string }> };

const gone = () => Response.json({ error: "That playlist isn't there any more." }, { status: 404 });

/** Renames a playlist, adds or removes a song, or changes the order. */
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const { userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to change your playlists." }, { status: 401 });
  if (!z.uuid().safeParse(id).success) return gone();
  const body = Change.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "That change couldn't be read." }, { status: 400 });

  const db = createServiceClient();
  const change = body.data;
  if ("name" in change) {
    const { data, error } = await db
      .from("playlists")
      .update({ name: change.name })
      .eq("id", id)
      .eq("user_id", userId)
      .select("id");
    if (!error) return data.length ? Response.json({ ok: true }) : gone();
    console.error("Renaming a playlist failed:", error);
    return Response.json({ error: "Couldn't rename that playlist." }, { status: 500 });
  }

  const { error } = await db.rpc("change_playlist", {
    p_user_id: userId,
    p_playlist_id: id,
    p_add: "add" in change ? change.add : null,
    p_remove: "remove" in change ? change.remove : null,
    p_order: "order" in change ? change.order : null,
  });
  if (!error) return Response.json({ ok: true });
  if (error.code === "P0002") return gone();
  if (error.code === "P0429") return Response.json({ error: "That playlist is full at 500 songs." }, { status: 429 });
  console.error("Changing a playlist failed:", error);
  return Response.json({ error: "Couldn't change that playlist. Please try again." }, { status: 500 });
}

export async function DELETE(_: Request, { params }: Context) {
  const { id } = await params;
  const { userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to change your playlists." }, { status: 401 });
  if (!z.uuid().safeParse(id).success) return gone();
  const { error } = await createServiceClient().from("playlists").delete().eq("id", id).eq("user_id", userId);
  if (!error) return Response.json({ ok: true });
  console.error("Deleting a playlist failed:", error);
  return Response.json({ error: "Couldn't delete that playlist." }, { status: 500 });
}
