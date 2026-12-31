import { after } from "next/server";
import { z } from "zod";
import { allRows } from "@/lib/all-rows";
import { lookUpApple, type AppleSong } from "@/lib/dive/apple";
import { songKey } from "@/lib/dive/names";
import { runDive } from "@/lib/dive/run";
import { createServiceClient } from "@/lib/supabase/service";
import { getViewer } from "@/lib/viewer";

// The writing carries on after the reply, for up to 5 minutes.
export const maxDuration = 300;

const Start = z.union([
  z.object({ trackId: z.uuid(), again: z.boolean().optional() }),
  z.object({ appleId: z.string().regex(/^\d{1,20}$/), again: z.boolean().optional() }),
]);
const LIMITS: Record<string, string> = {
  "user limit": "That's all your dives for today. Come back tomorrow for more.",
  "shared limit": "Dives are all used up for today. Come back tomorrow for more.",
};
const COLUMNS = "id, itunes_track_id, artist, title, artwork_url";
type Track = { id: string; itunes_track_id: string; artist: string; title: string; artwork_url: string | null };

export async function POST(request: Request) {
  const { supabase, userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to start a dive." }, { status: 401 });

  const start = Start.safeParse(await request.json().catch(() => null));
  if (!start.success) return Response.json({ error: "That song couldn't be read." }, { status: 400 });

  // Always look in the catalogue first, so no song is ever written up twice.
  let track: Track | null = null;
  let song: AppleSong | null = null;
  try {
    const found = await ("trackId" in start.data
      ? supabase.from("tracks").select(COLUMNS).eq("id", start.data.trackId)
      : supabase.from("tracks").select(COLUMNS).eq("itunes_track_id", start.data.appleId)
    ).maybeSingle<Track>();
    if (found.error) throw new Error(found.error.message);
    track = found.data;
    if (!track && "appleId" in start.data) {
      song = await lookUpApple(start.data.appleId);
      if (song) {
        const key = songKey(song.artist, song.title);
        const all = await allRows<Track>("the catalogue", (from, to) =>
          supabase.from("tracks").select(COLUMNS, { count: "exact" }).order("id").range(from, to),
        );
        track = all.find((t) => songKey(t.artist, t.title) === key) ?? null;
      }
    }
  } catch (error) {
    console.error("Looking up a song for a dive failed:", error);
    return Response.json({ error: "Couldn't look that song up. Please try again." }, { status: 502 });
  }
  const from = track ?? (song && { ...song, itunes_track_id: song.id });
  if (!from) return Response.json({ error: "Apple doesn't have a preview of that song." }, { status: 404 });

  const { data, error } = await createServiceClient()
    .rpc("start_dive", {
      p_user_id: userId,
      p_itunes_track_id: from.itunes_track_id,
      p_artist: from.artist,
      p_title: from.title,
      p_artwork_url: from.artwork_url,
      p_track_id: track?.id ?? null,
      p_again: start.data.again ?? false,
    })
    .single<{ dive_id: string; is_new: boolean }>();
  if (error) {
    const limit = LIMITS[error.message];
    if (limit) return Response.json({ error: limit }, { status: 429 });
    console.error("Starting a dive failed:", error);
    return Response.json({ error: "Couldn't start that dive. Please try again." }, { status: 500 });
  }

  if (data.is_new) {
    after(() => runDive({ id: data.dive_id, userId, trackId: track?.id ?? null, song: track ? null : song }));
  }
  return Response.json({ id: data.dive_id });
}
