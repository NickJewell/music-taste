/** Sends a playlist change from the browser. Throws an Error whose message is fit to show. */
export async function sendPlaylist<T = { ok: true }>(path: string, method: "GET" | "POST" | "PATCH" | "DELETE", body?: object): Promise<T> {
  const response = await fetch(`/api/playlists${path}`, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => null);
  const reply = await response?.json().catch(() => null);
  if (!response?.ok || !reply) throw new Error(reply?.error ?? "That didn't go through. Please try again.");
  return reply;
}

/** Where Spotlistr takes a pasted list, one "Artist - Title" to a line, and makes a Spotify playlist. */
export const SPOTLISTR = "https://www.spotlistr.com/search/textbox/spotify";

type Listed = { artist: string; title: string; album: string | null };

export const asText = (songs: Listed[]) => songs.map((s) => `${s.artist} - ${s.title}`).join("\n");

const cell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

/** Title, artist and album, under the headings Spotlistr looks for. */
export const asCsv = (songs: Listed[]) =>
  [["Track Name", "Artist(s) Name", "Album Name"], ...songs.map((s) => [s.title, s.artist, s.album ?? ""])]
    .map((row) => row.map(cell).join(","))
    .join("\r\n") + "\r\n";

export const fileName = (name: string) =>
  `${name.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "playlist"}.csv`;
