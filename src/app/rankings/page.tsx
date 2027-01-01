import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PageHead } from "@/components/page-head";
import { StopOnLeave } from "@/components/preview-player";
import { SecondThoughts } from "@/components/rerate";
import { Skull } from "@/components/skull";
import { Stars } from "@/components/stars";
import { allRows } from "@/lib/all-rows";
import { artwork } from "@/lib/format";
import { getSecondThoughts } from "@/lib/second-thoughts";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Your ranking" };

type Ranked = { track_id: string; stars: number | null; wins: number; losses: number; score: number };
type Track = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
};

async function Ranking() {
  const viewer = await getViewer();
  const { supabase, userId } = viewer;
  if (!userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to rate songs and build your ranking.</p>
        <GoogleSignIn />
      </div>
    );
  }

  const loaded = await Promise.all([
    allRows<Ranked>("the ranking", (from, to) =>
      supabase
        .from("personal_rankings")
        .select("track_id, stars, wins, losses, score", { count: "exact" })
        .eq("user_id", userId)
        .order("score", { ascending: false })
        .order("track_id")
        .range(from, to),
    ),
    allRows<Track>("tracks", (from, to) =>
      supabase
        .from("tracks")
        .select("id, artist, title, artwork_url, preview_url", { count: "exact" })
        .order("id")
        .range(from, to),
    ),
    // The ranking matters more, so it shows with or without these.
    getSecondThoughts(viewer).catch((error) => {
      console.error(error);
      return [];
    }),
  ]).catch((error) => {
    console.error(error);
    return null;
  });
  if (!loaded) return <p role="alert">Couldn&apos;t load your ranking right now.</p>;
  const [ranking, tracks, thoughts] = loaded;

  const byId = new Map(tracks.map((t) => [t.id, t]));
  const songs = ranking.flatMap((r) => {
    const track = byId.get(r.track_id);
    return track ? [{ ...track, ...r, stars: r.stars === null ? null : Number(r.stars) }] : [];
  });
  if (songs.length === 0) {
    return (
      <p>
        Nothing here yet. Rate a song or{" "}
        <Link href="/play" className="underline">
          start a battle
        </Link>
        .
      </p>
    );
  }

  // Each battle has one winner, so wins across all songs is the number of battles.
  const battles = songs.reduce((n, s) => n + s.wins, 0);
  const rated = songs.filter((s) => s.stars !== null).length;
  const [first, ...rest] = songs;
  return (
    <>
      <StopOnLeave />
      <p className="mb-4 text-sm text-muted">
        {battles === 1 ? "1 battle" : `${battles} battles`},{" "}
        {rated === 1 ? "1 song rated" : `${rated} songs rated`}
      </p>
      <Link href="/playlists/top-25" className="-mt-3 inline-flex min-h-11 items-center text-sm font-bold text-accent">
        Your top 25 as a playlist
      </Link>
      <SecondThoughts thoughts={thoughts} />
      <Link
        href={`/songs/${first.id}`}
        data-block="7"
        className="card leader grid grid-cols-2 overflow-hidden rounded-[1.25rem] bg-panel"
      >
        {first.artwork_url && (
          // Apple already serves these sized, so skip Vercel's image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={first.artwork_url} alt="" width={600} height={600} className="h-full min-h-48 w-full object-cover" />
        )}
        <span className="flex min-w-0 flex-col justify-end gap-1 p-4">
          <span className="display leader-no text-5xl leading-none font-extrabold text-accent">1</span>
          <span className="display text-xl leading-tight font-extrabold break-words">{first.title}</span>
          <span className="text-sm text-muted">{first.artist}</span>
          <span className="text-sm text-muted">{Math.round(first.score)} points</span>
          {first.stars !== null && (
            first.stars === 0 ? <Skull label="Hated" className="mt-1 size-6" /> : <Stars value={first.stars} label={`${first.stars} stars`} className="mt-1 h-5 w-25" />
          )}
        </span>
      </Link>
      <ol start={2} className="rank-list blocks flush mt-5 grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4">
        {rest.map((song, i) => (
          <li key={song.id} className="card">
            <Link href={`/songs/${song.id}`} className="rank-link block">
              {song.artwork_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={artwork(song.artwork_url, 300)}
                  alt=""
                  width={300}
                  height={300}
                  loading="lazy"
                  className="rank-art aspect-square w-full rounded-xl"
                />
              )}
              <span className="rank-meta mt-2 flex items-center justify-between gap-1">
                <span className="display rank-no text-sm font-extrabold">{i + 2}</span>
                {song.stars !== null && (
                  song.stars === 0 ? <Skull label="Hated" className="size-5" /> : <Stars value={song.stars} label={`${song.stars} stars`} className="rank-stars h-3.5 w-17.5" />
                )}
              </span>
              <span className="display rank-title mt-1 block text-sm leading-tight font-bold">{song.title}</span>
              <span className="rank-artist block text-[0.8125rem] leading-tight text-muted">{song.artist}</span>
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}

export default function RankingsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="Your ranking" />
      <p className="mb-1 text-sm text-muted">
        Stars set where a song starts. Battles move it up or down.
      </p>
      <Suspense fallback={<p>Loading your ranking…</p>}>
        <Ranking />
      </Suspense>
    </main>
  );
}
