import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { GoogleSignIn } from "@/components/google-sign-in";
import { createClient } from "@/lib/supabase/server";

async function Account() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) return <GoogleSignIn />;

  return (
    <form action={signOut} className="flex items-center gap-3 text-sm">
      <span>{data.claims.email}</span>
      <button className="rounded-full border px-4 py-2 font-medium">
        Sign out
      </button>
    </form>
  );
}

async function Tracks() {
  const supabase = await createClient();
  const { data: tracks, error } = await supabase
    .from("tracks")
    .select("id, artist, title, artwork_url, preview_url, tasting_notes")
    .order("artist")
    .limit(25);

  if (error) {
    console.error("Loading tracks failed:", error);
    return <p role="alert">Couldn&apos;t load tracks right now.</p>;
  }
  if (tracks.length === 0) return <p>No tracks yet.</p>;

  return (
    <ul className="space-y-6">
      {tracks.map((track) => (
        <li key={track.id} className="flex gap-4">
          {track.artwork_url && (
            // Apple already serves these sized, so skip Vercel's image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={track.artwork_url}
              alt=""
              width={96}
              height={96}
              className="h-24 w-24 rounded"
            />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{track.title}</h2>
            <p className="text-sm opacity-70">{track.artist}</p>
            <p className="mt-1 text-sm">{track.tasting_notes?.pitch}</p>
            <audio
              controls
              preload="none"
              src={track.preview_url}
              className="mt-2 w-full"
              aria-label={`Preview of ${track.title}`}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-xl p-6">
      <header className="mb-8 flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Music Taste</h1>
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
