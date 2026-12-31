import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PlayCircle, StopOnLeave } from "@/components/preview-player";
import { StarRating } from "@/components/star-rating";
import { artwork, genreName, titleFit, withItalics } from "@/lib/format";
import { getViewer } from "@/lib/viewer";

type Other = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  scene_family: string | null;
};
type Bridge = { track_id: string; tracks: Other };
type BridgeLink = { reason: string; similarity: number | null; a: Bridge; b: Bridge };

const SCORES = [
  ["production_warmth", "Warm sound"],
  ["rhythmic_drive", "Drive"],
  ["harmonic_complexity", "Rich chords"],
  ["dynamic_contrast", "Loud and quiet"],
] as const;

const THREADS = 4;

// Splits a long overview near the middle, at the end of a sentence.
function paragraphs(text: string) {
  const ends = [...text.matchAll(/[.!?]["”']?\s+(?=["“*A-Z])/g)].map((m) => m.index + m[0].length);
  if (ends.length < 3) return [text];
  const middle = ends.reduce((a, b) =>
    Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a,
  );
  return [text.slice(0, middle).trim(), text.slice(middle)];
}

function Thread({ link, last }: { link: { song: Other; reason: string }; last: boolean }) {
  const { song, reason } = link;
  return (
    <li className="thread grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3">
      <div aria-hidden className="rail relative">
        <div className={`absolute top-0 left-2 w-[3px] bg-accent ${last ? "h-16" : "h-full"}`} />
        <div className="absolute top-14 left-[1px] size-[17px] rounded-full bg-accent" />
      </div>
      <div className="card mt-3.5 mb-1.5 grid grid-cols-[6.75rem_minmax(0,1fr)] overflow-hidden rounded-2xl bg-panel">
        <div className="relative min-h-28">
          {song.artwork_url && (
            // Apple already serves these sized, so skip Vercel's image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artwork(song.artwork_url, 300)}
              alt=""
              width={300}
              height={300}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <PlayCircle track={song} className="absolute right-2 bottom-2 size-11" />
        </div>
        <div className="p-3.5">
          <h3 className="text-lg leading-tight font-extrabold">
            <Link href={`/songs/${song.id}`} className="-my-2.5 block py-2.5 break-words hover:text-accent">
              {song.title}
            </Link>
          </h3>
          <p className="mb-1.5 text-sm text-muted">{song.artist}</p>
          <p className="note text-sm leading-snug">{reason}</p>
        </div>
      </div>
    </li>
  );
}

async function Song({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase, userId } = await getViewer();
  const [track, bridges, mine] = await Promise.all([
    supabase
      .from("tracks")
      .select(
        "id, itunes_track_id, artist, title, album, artwork_url, preview_url, scene_family, scene_lineage, axes, tasting_notes, overview, track_genres(is_primary, strength, genres(id, name))",
      )
      .eq("id", id)
      .returns<
        {
          id: string;
          itunes_track_id: string;
          artist: string;
          title: string;
          album: string | null;
          artwork_url: string | null;
          preview_url: string;
          scene_family: string | null;
          scene_lineage: string | null;
          axes: Record<string, number | null>;
          tasting_notes: { pitch?: string; listen_for?: string; palette?: string[] } | null;
          overview: string | null;
          track_genres: { is_primary: boolean; strength: string; genres: { id: number; name: string } }[];
        }[]
      >()
      .maybeSingle(),
    supabase.from("track_bridges").select("id").eq("track_id", id),
    userId
      ? supabase.from("personal_rankings").select("stars, score").eq("user_id", userId).eq("track_id", id).maybeSingle()
      : null,
  ]);
  if (track.error) throw new Error(`Loading a song failed: ${track.error.message}`);
  if (!track.data) notFound();
  if (bridges.error) console.error("Loading bridges failed:", bridges.error);
  if (mine?.error) console.error("Loading my rating failed:", mine.error);

  const ids = (bridges.data ?? []).map((b) => b.id).join(",");
  const other = "track_id, tracks(id, artist, title, artwork_url, preview_url, scene_family)";
  const [links, better] = await Promise.all([
    ids
      ? supabase
          .from("bridge_links")
          .select(
            `reason, similarity, a:track_bridges!bridge_links_bridge_a_fkey(${other}), b:track_bridges!bridge_links_bridge_b_fkey(${other})`,
          )
          .or(`bridge_a.in.(${ids}),bridge_b.in.(${ids})`)
          .returns<BridgeLink[]>()
      : { data: [], error: null },
    mine?.data
      ? supabase
          .from("personal_rankings")
          .select("track_id", { count: "exact", head: true })
          .eq("user_id", userId!)
          .gt("score", mine.data.score)
      : null,
  ]);
  if (links.error) console.error("Loading links failed:", links.error);

  const song = track.data;
  const seen = new Set([id]);
  const threads = (links.data ?? [])
    .map((l) => ({ ...l, song: l.a.track_id === id ? l.b.tracks : l.a.tracks }))
    // Ways out of the genre come first, then the closest matches.
    .sort(
      (x, y) =>
        Number(x.song.scene_family === song.scene_family) -
          Number(y.song.scene_family === song.scene_family) ||
        (y.similarity ?? 0) - (x.similarity ?? 0),
    )
    .filter((l) => !seen.has(l.song.id) && seen.add(l.song.id));
  const leaves = threads.some((l) => l.song.scene_family !== song.scene_family);
  const genres = song.track_genres
    .toSorted((x, y) => Number(y.is_primary) - Number(x.is_primary) || x.strength.localeCompare(y.strength))
    .map((g) => g.genres);
  const search = encodeURIComponent(`${song.artist} ${song.title}`);
  const rank = better && !better.error && better.count !== null ? better.count + 1 : null;

  return (
    // Some looks colour the page, so give each song a colour of its own.
    <article className="song" data-block={(parseInt(song.id.slice(0, 6), 16) % 7) + 1} style={titleFit(song.title)}>
      <StopOnLeave />
      <div className="song-art relative">
        {song.artwork_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={artwork(song.artwork_url, 1000)}
            alt={`Sleeve of ${song.album ?? song.title}`}
            width={1000}
            height={1000}
            className="aspect-square w-full object-cover sm:rounded-[1.25rem]"
          />
        )}
        <PlayCircle track={song} coral className="song-play absolute right-5 -bottom-8 size-18" />
      </div>
      <div className="song-body space-y-5 p-5">
        <header className="pr-22">
          <h1 className="song-title text-4xl leading-none font-extrabold tracking-tight break-words sm:text-5xl">
            {song.title}
          </h1>
          <p className="mt-2 text-lg leading-snug">{song.artist}</p>
          <p className="text-sm text-muted">{song.scene_lineage}</p>
        </header>

        {userId && !mine?.error && (
          <section
            aria-label="Your verdict"
            className="flex flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-panel px-4 py-1.5"
          >
            <StarRating trackId={song.id} title={song.title} initial={mine?.data?.stars == null ? null : Number(mine.data.stars)} />
            {rank && <p className="py-1 text-sm font-bold">No. {rank} for you</p>}
          </section>
        )}

        {song.tasting_notes?.pitch && (
          <p className="pitch text-xl leading-snug font-bold">{song.tasting_notes.pitch}</p>
        )}

        {threads.length > 0 && (
          <section className="threads ruled">
            <h2 className="text-2xl leading-tight font-extrabold">
              {leaves && song.scene_family && song.scene_family !== "global"
                ? `Follow a thread out of ${song.scene_family}`
                : "Follow a thread"}
            </h2>
            <ul className="blocks flush">
              {threads.slice(0, THREADS).map((l, i, all) => (
                <Thread key={l.song.id} link={l} last={i === all.length - 1} />
              ))}
            </ul>
            {threads.length > THREADS && (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-accent">
                  {threads.length - THREADS} more {threads.length - THREADS === 1 ? "thread" : "threads"}
                </summary>
                <ul className="blocks flush">
                  {threads.slice(THREADS).map((l, i, all) => (
                    <Thread key={l.song.id} link={l} last={i === all.length - 1} />
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        <dl className="space-y-2.5 text-sm">
          {SCORES.map(([key, label]) => {
            const score = song.axes[key];
            return score == null ? null : (
              <div key={key} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3">
                <dt>{label}</dt>
                <dd className="h-2 rounded-full bg-off">
                  <span className="sr-only">{score} out of 10</span>
                  <span aria-hidden className="block h-2 rounded-full bg-accent" style={{ width: `${score * 10}%` }} />
                </dd>
              </div>
            );
          })}
        </dl>

        {song.overview && (
          <div className="overview space-y-4 leading-relaxed">
            {paragraphs(song.overview).map((p) => (
              <p key={p}>{withItalics(p)}</p>
            ))}
          </div>
        )}

        {song.tasting_notes?.listen_for && (
          <section className="ruled rounded-2xl bg-panel p-4">
            <h2 className="font-extrabold">Listen for</h2>
            <p className="mt-1 leading-snug">{withItalics(song.tasting_notes.listen_for)}</p>
            {song.tasting_notes.palette && (
              <p className="mt-2 text-sm text-muted">{song.tasting_notes.palette.join(", ")}</p>
            )}
          </section>
        )}

        {genres.length > 0 && (
          <section>
            <h2 className="font-extrabold">Genres</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {genres.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/genres/${g.id}`}
                    className="chip flex min-h-11 items-center rounded-full bg-panel px-4 text-sm font-bold"
                  >
                    {genreName(g.name)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2 className="font-extrabold">Play the whole song</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {[
              ["Spotify", `https://open.spotify.com/search/${search}`],
              ["Apple Music", `https://music.apple.com/gb/song/${song.itunes_track_id}`],
              ["YouTube Music", `https://music.youtube.com/search?q=${search}`],
            ].map(([name, href]) => (
              <li key={name}>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="chip flex min-h-11 items-center rounded-full border border-muted px-4 text-sm font-bold"
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </article>
  );
}

export async function generateMetadata({ params }: PageProps<"/songs/[id]">): Promise<Metadata> {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return {};
  const { supabase } = await getViewer();
  const { data } = await supabase.from("tracks").select("artist, title").eq("id", id).maybeSingle();
  return data ? { title: `${data.title} by ${data.artist}` } : {};
}

export default function SongPage({ params }: PageProps<"/songs/[id]">) {
  return (
    <main className="mx-auto w-full max-w-2xl sm:p-6">
      <Suspense fallback={<p className="p-5">Loading the song…</p>}>
        <Song params={params} />
      </Suspense>
    </main>
  );
}
