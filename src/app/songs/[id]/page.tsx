import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PlayCircle, StopOnLeave } from "@/components/preview-player";
import { DiveButton } from "@/components/dive-button";
import { Verdict } from "@/components/rerate";
import { ScoreScales } from "@/components/scores";
import { SongLinks } from "@/components/song-links";
import { StarRating } from "@/components/star-rating";
import { Thread, type ThreadSong } from "@/components/thread";
import type { Scores } from "@/lib/axes";
import { artwork, genreName, titleFit, withItalics } from "@/lib/format";
import { getSecondThoughts } from "@/lib/second-thoughts";
import { getMyStars, getViewer } from "@/lib/viewer";

type Bridge = { track_id: string; tracks: ThreadSong };
type BridgeLink = { reason: string; similarity: number | null; a: Bridge; b: Bridge };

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

async function Song({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const viewer = await getViewer();
  const { supabase, userId } = viewer;
  const [track, bridges, mine, stars, [thought]] = await Promise.all([
    supabase
      .from("tracks")
      .select(
        "id, itunes_track_id, artist, title, album, artwork_url, preview_url, scene_family, scene_lineage, knowledge_confidence, axes, sonic_textures, structural_hook, listening_context, tasting_notes, overview, track_genres(is_primary, strength, genres(id, name))",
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
          knowledge_confidence: string | null;
          axes: Partial<Scores> | null;
          sonic_textures: string[] | null;
          structural_hook: string | null;
          listening_context: string | null;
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
    // Without these the stars would look unrated, so leave them off the linked songs instead.
    getMyStars(viewer).catch((error) => {
      console.error("Loading my stars failed:", error);
      return null;
    }),
    getSecondThoughts(viewer, id).catch((error) => {
      console.error(error);
      return [];
    }),
  ]);
  if (track.error) throw new Error(`Loading a song failed: ${track.error.message}`);
  if (!track.data) notFound();
  if (bridges.error) console.error("Loading bridges failed:", bridges.error);
  if (mine?.error) console.error("Loading my rating failed:", mine.error);

  const ids = (bridges.data ?? []).map((b) => b.id).join(",");
  const other = "track_id, tracks(id, artist, title, artwork_url, preview_url, scene_family, axes)";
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
  const rate = (s: ThreadSong) =>
    userId && stars && <StarRating trackId={s.id} title={s.title} initial={stars[s.id] ?? null} />;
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
          <Verdict
            trackId={song.id}
            title={song.title}
            initial={mine?.data?.stars == null ? null : Number(mine.data.stars)}
            rank={rank}
            thought={thought ?? null}
          />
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
                <Thread key={l.song.id} link={l} last={i === all.length - 1}>
                  {rate(l.song)}
                </Thread>
              ))}
            </ul>
            {threads.length > THREADS && (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-accent">
                  {threads.length - THREADS} more {threads.length - THREADS === 1 ? "thread" : "threads"}
                </summary>
                <ul className="blocks flush">
                  {threads.slice(THREADS).map((l, i, all) => (
                    <Thread key={l.song.id} link={l} last={i === all.length - 1}>
                  {rate(l.song)}
                </Thread>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        <section className="ruled">
          <h2 className="text-2xl leading-tight font-extrabold">Dive from here</h2>
          <p className="mt-1 mb-3 text-sm text-muted">Get up to five songs that lead on from this one.</p>
          <DiveButton trackId={song.id} signedIn={userId !== null} label="Start a dive" />
        </section>

        <section className="ruled">
          <h2 className="text-2xl leading-tight font-extrabold">How it sounds</h2>
          {song.structural_hook && <p className="mt-1 mb-4 leading-snug">{withItalics(song.structural_hook)}</p>}
          <ScoreScales scores={song.axes} />
          {(song.sonic_textures?.length || song.listening_context) && (
            <dl className="mt-4 space-y-2 text-sm leading-snug">
              {song.sonic_textures?.length ? (
                <div>
                  <dt className="font-bold">In the mix</dt>
                  <dd className="text-muted">{song.sonic_textures.join(" · ")}</dd>
                </div>
              ) : null}
              {song.listening_context && (
                <div>
                  <dt className="font-bold">Good for</dt>
                  <dd className="text-muted">{song.listening_context}</dd>
                </div>
              )}
            </dl>
          )}
        </section>

        {song.overview && (
          <div className="overview space-y-4 leading-relaxed">
            {paragraphs(song.overview).map((p) => (
              <p key={p}>{withItalics(p)}</p>
            ))}
            {song.knowledge_confidence === "low" && (
              <p className="text-sm text-muted">
                We couldn&apos;t find much written about this song, so treat these notes as a best guess.
              </p>
            )}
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
          <SongLinks artist={song.artist} title={song.title} appleId={song.itunes_track_id} />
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
