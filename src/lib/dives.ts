import "server-only";
import type { ThreadSong } from "@/components/thread";
import type { getViewer } from "@/lib/viewer";

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];
export type Dive = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  status: "working" | "done" | "failed";
  step: "reading" | "writing" | "choosing" | "finding";
  created_at: string;
  /** The song it starts from, once it's in the catalogue. */
  track: (ThreadSong & { itunes_track_id: string; knowledge_confidence: string | null; tasting_notes: { pitch?: string } | null }) | null;
  dive_songs: { position: number; reason: string; is_new: boolean; track: ThreadSong }[];
};

/** A dive's time limit is 5 minutes. One still going after that was cut off. */
const CUT_OFF = 6 * 60_000;

const settle = <T extends Pick<Dive, "status" | "created_at">>(dive: T, found: number): T =>
  dive.status === "working" && Date.now() - Date.parse(dive.created_at) > CUT_OFF
    ? { ...dive, status: found ? "done" : "failed" }
    : dive;

/** One of the viewer's own dives. Row-level security hides everybody else's. */
export async function getDive(supabase: Supabase, id: string): Promise<Dive | null> {
  const song = "id, artist, title, artwork_url, preview_url, scene_family, axes";
  const { data, error } = await supabase
    .from("dives")
    .select(
      `id, artist, title, artwork_url, status, step, created_at, track:tracks!dives_track_id_fkey(${song}, itunes_track_id, knowledge_confidence, tasting_notes), dive_songs(position, reason, is_new, track:tracks!dive_songs_track_id_fkey(${song}))`,
    )
    .eq("id", id)
    .returns<Dive[]>()
    .maybeSingle();
  if (error) throw new Error(`Loading a dive failed: ${error.message}`);
  if (!data) return null;
  data.dive_songs.sort((a, b) => a.position - b.position);
  return settle(data, data.dive_songs.length);
}

export type RecentDive = Pick<Dive, "id" | "artist" | "title" | "artwork_url" | "status" | "created_at">;

export async function getRecentDives(supabase: Supabase, userId: string): Promise<RecentDive[]> {
  const { data, error } = await supabase
    .from("dives")
    .select("id, artist, title, artwork_url, status, created_at")
    .eq("user_id", userId)
    .neq("status", "failed")
    .order("created_at", { ascending: false })
    .limit(12)
    .returns<RecentDive[]>();
  if (error) throw new Error(`Loading recent dives failed: ${error.message}`);
  return data;
}
