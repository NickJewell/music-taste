import { allRows } from "@/lib/all-rows";
import { searchApple } from "@/lib/dive/apple";
import { songKey } from "@/lib/dive/names";
import { plain } from "@/lib/format";
import { getViewer } from "@/lib/viewer";

export type SearchHit = {
  /** Set if the song is already in the catalogue. */
  trackId: string | null;
  appleId: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  detail: string | null;
};
type Track = { id: string; itunes_track_id: string; artist: string; title: string; artwork_url: string | null; preview_url: string };

const MOST = 12;

/** Finds a song by name: ours first, then anything else Apple has a preview of. */
export async function GET(request: Request) {
  const { supabase, userId } = await getViewer();
  if (!userId) return Response.json({ error: "Sign in to search." }, { status: 401 });
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (query.length < 2) return Response.json({ songs: [] });

  const [tracks, apple] = await Promise.all([
    allRows<Track>("the catalogue", (from, to) =>
      supabase
        .from("tracks")
        .select("id, itunes_track_id, artist, title, artwork_url, preview_url", { count: "exact" })
        .order("id")
        .range(from, to),
    ).catch((error) => {
      console.error(error);
      return null;
    }),
    searchApple(query, MOST).catch((error) => {
      console.error(error);
      return null;
    }),
  ]);
  if (!tracks || (!apple && !tracks.length)) {
    return Response.json({ error: "Search isn't working right now. Please try again." }, { status: 502 });
  }

  const terms = plain(query).split(/\s+/);
  const hit = (t: Track): SearchHit => ({
    trackId: t.id, appleId: t.itunes_track_id, artist: t.artist, title: t.title,
    artwork_url: t.artwork_url, preview_url: t.preview_url, detail: null,
  });
  const byKey = new Map(tracks.map((t) => [songKey(t.artist, t.title), t]));
  const byApple = new Map(tracks.map((t) => [t.itunes_track_id, t]));
  const matching = tracks.filter((t) => {
    const name = plain(`${t.artist} ${t.title}`);
    return terms.every((term) => name.includes(term));
  });
  const songs = new Map<string, SearchHit>(matching.slice(0, 5).map((t) => [t.id, hit(t)]));
  for (const s of apple ?? []) {
    const ours = byApple.get(s.id) ?? byKey.get(songKey(s.artist, s.title));
    if (ours) songs.set(ours.id, hit(ours));
    else {
      songs.set(s.id, {
        trackId: null, appleId: s.id, artist: s.artist, title: s.title, artwork_url: s.artwork_url, preview_url: s.preview_url,
        detail: [s.album, s.released.slice(0, 4)].filter(Boolean).join(", "),
      });
    }
  }
  return Response.json({ songs: [...songs.values()].slice(0, MOST), appleFailed: !apple });
}
