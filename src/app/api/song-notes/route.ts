import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const Ids = z.array(z.uuid()).min(1).max(100);

/** Tasting notes for a handful of songs, so pages that show hundreds needn't load them all. */
export async function GET(request: Request) {
  const ids = Ids.safeParse(new URL(request.url).searchParams.get("ids")?.split(","));
  if (!ids.success) return Response.json({ error: "Those songs couldn't be read." }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tracks")
    .select("id, itunes_track_id, tasting_notes")
    .in("id", ids.data);
  if (error) {
    console.error("Loading tasting notes failed:", error);
    return Response.json({ error: "Couldn't load those notes." }, { status: 500 });
  }
  return Response.json(Object.fromEntries(data.map(({ id, ...notes }) => [id, notes])));
}
