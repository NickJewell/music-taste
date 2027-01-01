import "server-only";
import { forYouName, today } from "@/lib/format";
import { getRecommendations } from "@/lib/recommendations";
import type { getViewer } from "@/lib/viewer";

type Viewer = Awaited<ReturnType<typeof getViewer>>;
type Supabase = Viewer["supabase"];
export type PlaylistSong = {
  id: string;
  artist: string;
  title: string;
  album: string | null;
  artwork_url: string | null;
  preview_url: string;
};
export type PlaylistSummary = { id: string; name: string; count: number; covers: string[] };
export type Playlist = { id: string; name: string; songs: PlaylistSong[] };

const SONG = "id, artist, title, album, artwork_url, preview_url";

/** Playlists that keep themselves up to date. They live at their own addresses and can't be edited. */
export const AUTOMATIC = {
  "for-you": { name: "For You", about: "Your 12 newest picks. They change overnight, so save a copy of any you want to keep." },
  "top-25": { name: "Your top 25", about: "The top of your ranking right now. It moves as you rate and battle." },
} as const;
export type AutomaticId = keyof typeof AUTOMATIC;
export const isAutomatic = (id: string): id is AutomaticId => Object.hasOwn(AUTOMATIC, id);

/** The songs, and what to call a copy of them. */
export async function getAutomatic(
  { supabase, userId }: Viewer,
  id: AutomaticId,
): Promise<{ songs: PlaylistSong[]; copyName: string }> {
  let ids: string[];
  let copyName: string;
  if (id === "for-you") {
    const { list } = await getRecommendations(supabase, userId!);
    ids = list?.recommendations.map((r) => r.track.id) ?? [];
    copyName = list ? forYouName(list.created_at) : AUTOMATIC[id].name;
  } else {
    const { data, error } = await supabase
      .from("personal_rankings")
      .select("track_id")
      .eq("user_id", userId!)
      .order("score", { ascending: false })
      .order("track_id")
      .limit(25);
    if (error) throw new Error(`Loading the top 25 failed: ${error.message}`);
    ids = data.map((r) => r.track_id);
    copyName = `${AUTOMATIC[id].name}, ${today()}`;
  }
  if (!ids.length) return { songs: [], copyName };
  const { data, error } = await supabase.from("tracks").select(SONG).in("id", ids).returns<PlaylistSong[]>();
  if (error) throw new Error(`Loading songs failed: ${error.message}`);
  return { songs: data.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), copyName };
}

/** The user's playlists, the last changed first. */
export async function getPlaylists(supabase: Supabase, userId: string): Promise<PlaylistSummary[]> {
  const { data, error } = await supabase
    .from("playlists")
    .select("id, name, playlist_songs(position, tracks(artwork_url))")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .returns<{ id: string; name: string; playlist_songs: { position: number; tracks: { artwork_url: string | null } }[] }[]>();
  if (error) throw new Error(`Loading playlists failed: ${error.message}`);
  return data.map((p) => ({
    id: p.id,
    name: p.name,
    count: p.playlist_songs.length,
    covers: p.playlist_songs
      .toSorted((a, b) => a.position - b.position)
      .flatMap((s) => s.tracks.artwork_url ?? [])
      .slice(0, 4),
  }));
}

/** The user's playlists by name, and whether each already holds a song. */
export async function getPlaylistsFor(supabase: Supabase, userId: string, trackId: string) {
  const [lists, holding] = await Promise.all([
    supabase.from("playlists").select("id, name").eq("user_id", userId).order("updated_at", { ascending: false }),
    supabase.from("playlist_songs").select("playlist_id").eq("track_id", trackId),
  ]);
  const error = lists.error ?? holding.error;
  if (error) throw new Error(`Loading playlists failed: ${error.message}`);
  const has = new Set(holding.data!.map((h) => h.playlist_id));
  return lists.data!.map((p) => ({ id: p.id as string, name: p.name as string, has: has.has(p.id) }));
}

export async function getPlaylist(supabase: Supabase, userId: string, id: string): Promise<Playlist | null> {
  const { data, error } = await supabase
    .from("playlists")
    .select(`id, name, playlist_songs(position, tracks(${SONG}))`)
    .eq("user_id", userId)
    .eq("id", id)
    .returns<{ id: string; name: string; playlist_songs: { position: number; tracks: PlaylistSong }[] }[]>()
    .maybeSingle();
  if (error) throw new Error(`Loading a playlist failed: ${error.message}`);
  return data && {
    id: data.id,
    name: data.name,
    songs: data.playlist_songs.toSorted((a, b) => a.position - b.position).map((s) => s.tracks),
  };
}
