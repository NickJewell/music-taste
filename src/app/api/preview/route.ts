import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const Lookup = z.object({
  results: z.array(z.object({ previewUrl: z.url().optional() })),
});

/** Asks Apple for a fresh preview link when the one we stored has stopped working. */
export async function GET(request: Request) {
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("track"));
  if (!id.success) return Response.json({ url: null }, { status: 400 });

  const supabase = await createClient();
  const { data } = await supabase
    .from("tracks")
    .select("itunes_track_id")
    .eq("id", id.data)
    .maybeSingle();
  if (!data) return Response.json({ url: null }, { status: 404 });

  try {
    const response = await fetch(
      `https://itunes.apple.com/lookup?country=GB&id=${encodeURIComponent(data.itunes_track_id)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    const lookup = Lookup.parse(await response.json());
    return Response.json({ url: lookup.results[0]?.previewUrl ?? null });
  } catch (error) {
    console.error("Refreshing a preview failed:", error);
    return Response.json({ url: null }, { status: 502 });
  }
}
