export type SongInput = { artist: string; title: string };

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const TITLE_HEADERS = ["track name", "title", "song", "track", "name"];
const ARTIST_HEADERS = ["artist name(s)", "artist name", "artist", "artists"];

function fromJson(text: string): SongInput[] {
  const data = JSON.parse(text);
  // Spotify's own account download: { playlists: [{ items: [{ track }] }] }
  const playlists = Array.isArray(data?.playlists) ? data.playlists : [];
  return playlists.flatMap((p: { items?: { track?: Record<string, string> }[] }) =>
    (p.items ?? []).map((i) => ({
      artist: i.track?.artistName ?? "",
      title: i.track?.trackName ?? "",
    })),
  );
}

/**
 * Reads a CSV (Exportify, TuneMyMusic or similar), Spotify's account JSON, or
 * lines of "Artist - Title". Keeps only artist and title; the rest is dropped.
 */
export function parseSongs(raw: string): SongInput[] {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  let songs: SongInput[];
  if (text.startsWith("{")) {
    songs = fromJson(text);
  } else {
    const rows = parseCsv(text);
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const find = (names: string[]) =>
      names.map((n) => header.indexOf(n)).find((i) => i >= 0) ?? -1;
    const title = find(TITLE_HEADERS);
    const artist = find(ARTIST_HEADERS);
    songs =
      title >= 0 && artist >= 0
        ? rows.slice(1).map((r) => ({ artist: r[artist] ?? "", title: r[title] ?? "" }))
        : text.split(/\r?\n/).map((line) => {
            const [a, ...rest] = line.split(/\s+[-–—]\s+/);
            return { artist: a, title: rest.join(" - ") };
          });
  }

  const seen = new Set<string>();
  return songs
    .map((s) => ({ artist: s.artist.trim(), title: s.title.trim() }))
    .filter((s) => {
      const key = `${s.artist}|${s.title}`.toLowerCase();
      if (!s.artist || !s.title || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
