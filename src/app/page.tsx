import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { GoogleSignIn } from "@/components/google-sign-in";
import { SongList } from "@/components/song-list";
import { createClient } from "@/lib/supabase/server";
import { getMyStars, getViewer } from "@/lib/viewer";

async function Account() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) return <GoogleSignIn />;

  return (
    <form action={signOut} className="flex items-center gap-3 text-sm">
      <span className="hidden text-muted sm:inline">{data.claims.email}</span>
      <button className="min-h-11 rounded-full border border-muted px-4 font-bold">
        Sign out
      </button>
    </form>
  );
}

async function Tracks() {
  const viewer = await getViewer();
  const [tracks, stars] = await Promise.all([
    viewer.supabase
      .from("tracks")
      .select("id, artist, title, artwork_url, preview_url, tasting_notes")
      .order("artist"),
    getMyStars(viewer).catch((error) => {
      console.error(error);
      return null;
    }),
  ]);

  if (tracks.error) {
    console.error("Loading tracks failed:", tracks.error);
    return <p role="alert">Couldn&apos;t load tracks right now.</p>;
  }
  if (tracks.data.length === 0) return <p>No tracks yet.</p>;

  return (
    <SongList
      // Hide the stars if they didn't load, so a saved rating can't look blank.
      canRate={viewer.userId !== null && stars !== null}
      songs={tracks.data.map(({ tasting_notes, ...t }) => ({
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
      <header className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold">Music Taste</h1>
        <Suspense fallback={null}>
          <Account />
        </Suspense>
      </header>
      <Suspense fallback={<p>Loading tracks…</p>}>
        <Tracks />
      </Suspense>
    </main>
  );
}
