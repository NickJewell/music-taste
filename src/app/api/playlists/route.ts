import { z } from "zod";
import { getPlaylistsFor } from "@/lib/playlists";
import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

const New = z.object({ name: z.string().trim().min(1).max(100), trackIds: z.array(z.uuid()).max(500) });

/** The user's playlists, and which of them already hold a song. */
export async function GET(request: Request) {
  const { supabase, userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to see your playlists." }, { status: 401 });
  const track = z.uuid().safeParse(new URL(request.url).searchParams.get("track"));
  if (!track.success) return Response.json({ error: "That song couldn't be read." }, { status: 400 });
  try {
    return Response.json(await getPlaylistsFor(supabase, userId, track.data));
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Couldn't load your playlists." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to make playlists." }, { status: 401 });
  const body = New.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Give the playlist a name of up to 100 characters." }, { status: 400 });

  const { data, error } = await createServiceClient().rpc("create_playlist", {
    p_user_id: userId,
    p_name: body.data.name,
    p_track_ids: body.data.trackIds,
  });
  if (error) {
    if (error.code === "P0429") return Response.json({ error: "You have 200 playlists, which is the most we can keep." }, { status: 429 });
    console.error("Making a playlist failed:", error);
    return Response.json({ error: "Couldn't make that playlist. Please try again." }, { status: 500 });
  }
  return Response.json({ id: data });
}
