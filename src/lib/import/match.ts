import type { SongInput } from "./parse";

export type Candidate = {
  itunes_track_id: string;
  artist: string;
  title: string;
  album: string | null;
  artwork_url: string | null;
  preview_url: string;
  year: string;
};
export type Match = {
  input: SongInput;
  candidates: Candidate[];
  /** True when the best candidate looks right without a person checking it. */
  confident: boolean;
};

type ItunesSong = {
  trackId: number;
  artistName: string;
  trackName: string;
  collectionName?: string;
  collectionArtistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  releaseDate?: string;
};

const VERSION = /\b(remaster(ed)?|mix|remix|edit|version|mono|stereo|radio|live|single)\b/i;
const ALTERNATE =
  /\b(live|remix|karaoke|tribute|cover|instrumental|re-?record(ed)?|acoustic|orchestrated|orchestral|demo|a cappella|made famous|in the style of)\b/i;

export const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .normalize("NFKD")
    .replace(/[^a-z0-9]/g, "");

/** "I Can't Dance - Remastered 2007" becomes "I Can't Dance". */
export function baseTitle({ artist, title }: SongInput): string {
  let t = title;
  const lead = artist.split(",")[0].trim();
  if (t.toLowerCase().startsWith(`${lead.toLowerCase()} - `)) t = t.slice(lead.length + 3);
  const parts = t.split(/\s+-\s+/);
  while (parts.length > 1 && VERSION.test(parts[parts.length - 1])) parts.pop();
  return parts
    .join(" - ")
    .replace(/\s*[([][^)\]]*[)\]]/g, (m) =>
      VERSION.test(m) || /\b(feat|ft)\b/i.test(m) ? "" : m,
    )
    .trim();
}

function score(input: SongInput, song: ItunesSong): number {
  const want = normalise(baseTitle(input));
  const got = normalise(baseTitle({ artist: song.artistName, title: song.trackName }));
  const theirs = normalise(song.artistName);
  const artistOk =
    normalise(input.artist) === theirs ||
    input.artist.split(",").some((a) => {
      const n = normalise(a);
      return n.length > 1 && (theirs.includes(n) || n.includes(theirs));
    });
  if (!artistOk || !want || !got) return 0;

  let s = want === got ? 100 : got.startsWith(want) || want.startsWith(got) ? 70 : 0;
  if (!s) return 0;
  if (ALTERNATE.test(`${song.trackName} ${song.collectionName ?? ""}`)) s -= 30;
  // A duet matched to one singer's solo version is probably the wrong recording.
  const everyone = normalise(`${song.artistName} ${song.trackName}`);
  const missing = input.artist
    .split(",")
    .some((a) => !everyone.includes(normalise(a)));
  if (missing) s -= 40;
  // Prefer the artist's own release to a compilation.
  if (song.collectionArtistName) s -= 5;
  return s;
}

export function rank(input: SongInput, results: ItunesSong[]): Match {
  const scored = results
    .filter((r) => r.previewUrl)
    .map((r) => ({ r, s: score(input, r) }))
    .filter((x) => x.s > 0)
    .sort(
      (a, b) =>
        b.s - a.s || (a.r.releaseDate ?? "9").localeCompare(b.r.releaseDate ?? "9"),
    );
  return {
    input,
    confident: (scored[0]?.s ?? 0) >= 95,
    candidates: scored.slice(0, 5).map(({ r }) => ({
      itunes_track_id: String(r.trackId),
      artist: r.artistName,
      title: r.trackName,
      album: r.collectionName ?? null,
      artwork_url: r.artworkUrl100?.replace("100x100bb", "600x600bb") ?? null,
      preview_url: r.previewUrl!,
      year: r.releaseDate?.slice(0, 4) ?? "",
    })),
  };
}

export async function matchSong(input: SongInput): Promise<Match> {
  const lead = input.artist.split(",")[0].trim();
  const params = new URLSearchParams({
    term: `${lead} ${baseTitle(input)}`,
    media: "music",
    entity: "song",
    country: "GB",
    limit: "50",
  });
  const res = await fetch(`https://itunes.apple.com/search?${params}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`iTunes search failed (${res.status})`);
  return rank(input, (await res.json()).results);
}
