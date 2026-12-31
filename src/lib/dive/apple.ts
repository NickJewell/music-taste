import "server-only";
import { z } from "zod";
import { bare, cleanTitle, labelled, lead, norm, songKey, wrongTake } from "./names";

export type AppleSong = {
  id: string;
  artist: string;
  title: string;
  appleTitle: string;
  album: string | null;
  artwork_url: string;
  preview_url: string;
  released: string;
  seconds: number;
};

const Results = z.object({
  results: z.array(
    z.object({
      trackId: z.number().optional(),
      kind: z.string().optional(),
      trackName: z.string().optional(),
      artistName: z.string().optional(),
      collectionName: z.string().optional(),
      collectionArtistName: z.string().optional(),
      artworkUrl100: z.url().optional(),
      previewUrl: z.url().optional(),
      releaseDate: z.string().optional(),
      trackTimeMillis: z.number().optional(),
    }),
  ),
});

type Found = AppleSong & { compilation: boolean };
const COMPILATION = /greatest|best of|hits|collection|essential|anthology|now that|various|100 |ultimate|gold\b/i;
/** Other people's versions, which crowd out the real one in a search. */
const COVER = /\bcover(?:s|ed)?\b|\bperforms\b|\b(?:songs|music) of\b|\brenditions?\b/i;

async function ask(path: string, params: Record<string, string>): Promise<Found[]> {
  const response = await fetch(
    `https://itunes.apple.com/${path}?${new URLSearchParams({ country: "GB", ...params })}`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!response.ok) throw new Error(`Apple search failed (${response.status})`);
  return Results.parse(await response.json()).results.flatMap((r) =>
    r.kind === "song" && r.trackId && r.trackName && r.artistName && r.previewUrl && r.artworkUrl100
      ? [
          {
            id: String(r.trackId),
            artist: r.artistName,
            title: cleanTitle(r.trackName),
            appleTitle: r.trackName,
            album: r.collectionName ?? null,
            artwork_url: r.artworkUrl100.replace("100x100bb", "600x600bb"),
            preview_url: r.previewUrl,
            released: r.releaseDate?.slice(0, 10) ?? "9999",
            seconds: Math.round((r.trackTimeMillis ?? 0) / 1000),
            compilation:
              COMPILATION.test(r.collectionName ?? "") || /various/i.test(r.collectionArtistName ?? ""),
          },
        ]
      : [],
  );
}

/** Songs matching what somebody typed, one per song, in Apple's order. */
export async function searchApple(query: string, limit: number): Promise<AppleSong[]> {
  const found = await ask("search", { term: query, media: "music", entity: "song", limit: "50" });
  const best = new Map<string, Found>();
  for (const song of found) {
    // Asking for "live" or "acoustic" lets those through.
    if (wrongTake(song.appleTitle, song.album ?? "", query)) continue;
    if (COVER.test(`${song.appleTitle} ${song.album ?? ""}`) && !COVER.test(query)) continue;
    const key = songKey(song.artist, song.title);
    const now = best.get(key);
    if (!now || better(song, now, song.title)) best.set(key, song);
  }
  return [...best.values()].slice(0, limit);
}

const rank = (s: Found, asked: string) =>
  `${Number(labelled(s.appleTitle, asked))}${Number(s.compilation)}${s.released}`;
const better = (a: Found, b: Found, asked: string) => rank(a, asked) < rank(b, asked);

/** One song by its Apple ID. */
export async function lookUpApple(id: string): Promise<AppleSong | null> {
  return (await ask("lookup", { id }))[0] ?? null;
}

/** The original studio version of a song somebody has named, or null. */
export async function findOnApple(artist: string, title: string): Promise<AppleSong | null> {
  const found = await ask("search", { term: `${artist} ${title}`, media: "music", entity: "song", limit: "25" });
  const matches = found.filter(
    (s) =>
      bare(s.appleTitle) === bare(title) &&
      norm(s.artist).includes(lead(artist)) &&
      !wrongTake(s.appleTitle, s.album ?? "", title),
  );
  const best = matches.reduce<Found | null>((b, s) => (!b || better(s, b, title) ? s : b), null);
  return best && { ...best, artist, title };
}
