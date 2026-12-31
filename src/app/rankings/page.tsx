import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { SongList } from "@/components/song-list";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Your ranking" };

async function Ranking() {
  const { supabase, userId } = await getViewer();
  if (!userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to rate songs and build your ranking.</p>
        <GoogleSignIn />
      </div>
    );
  }

  const [ranking, tracks] = await Promise.all([
    supabase
      .from("personal_rankings")
      .select("track_id, stars, wins, losses, score")
      .eq("user_id", userId)
      .order("score", { ascending: false })
      .order("track_id"),
    supabase.from("tracks").select("id, artist, title, artwork_url, preview_url"),
  ]);
  if (ranking.error || tracks.error) {
    console.error("Loading the ranking failed:", ranking.error ?? tracks.error);
    return <p role="alert">Couldn&apos;t load your ranking right now.</p>;
  }

  const byId = new Map(tracks.data.map((t) => [t.id, t]));
  const songs = ranking.data.flatMap((r) => {
    const track = byId.get(r.track_id);
    if (!track) return [];
    const battles = r.wins + r.losses;
    return [
      {
        ...track,
        stars: r.stars === null ? null : Number(r.stars),
        note: `Score ${Math.round(r.score)} · ${battles === 0 ? "no battles yet" : `won ${r.wins} of ${battles}`}`,
      },
    ];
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
  return <SongList songs={songs} canRate ranked />;
}

export default function RankingsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Your ranking</h1>
      <p className="mt-1 mb-6 text-sm opacity-70">
        Stars set where a song starts. Battles move it up or down.
      </p>
      <Suspense fallback={<p>Loading your ranking…</p>}>
        <Ranking />
      </Suspense>
    </main>
  );
}
