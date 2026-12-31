import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PageHead } from "@/components/page-head";
import { SongList } from "@/components/song-list";
import { allRows } from "@/lib/all-rows";
import { getMyStars, getViewer } from "@/lib/viewer";

async function SignIn() {
  const { userId } = await getViewer();
  return userId ? null : (
    <div className="mb-4">
      <GoogleSignIn />
    </div>
  );
}

type Track = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  tasting_notes: { pitch?: string } | null;
};

async function Tracks() {
  const viewer = await getViewer();
  const [tracks, stars] = await Promise.all([
    allRows<Track>("tracks", (from, to) =>
      viewer.supabase
        .from("tracks")
        .select("id, artist, title, artwork_url, preview_url, tasting_notes", { count: "exact" })
        .order("artist")
        .order("id")
        .range(from, to),
    ).catch((error) => {
      console.error(error);
      return null;
    }),
    getMyStars(viewer).catch((error) => {
      console.error(error);
      return null;
    }),
  ]);

  if (!tracks) return <p role="alert">Couldn&apos;t load tracks right now.</p>;
  if (tracks.length === 0) return <p>No tracks yet.</p>;

  return (
    <SongList
      // Hide the stars if they didn't load, so a saved rating can't look blank.
      canRate={viewer.userId !== null && stars !== null}
      songs={tracks.map(({ tasting_notes, ...t }) => ({
        ...t,
        stars: stars?.[t.id] ?? null,
        pitch: tasting_notes?.pitch,
      }))}
    />
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="Music Taste" />
      <Suspense fallback={null}>
        <SignIn />
      </Suspense>
      <Suspense fallback={<p>Loading tracks…</p>}>
        <Tracks />
      </Suspense>
    </main>
  );
}
