import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PageHead } from "@/components/page-head";
import { artwork } from "@/lib/format";
import { AUTOMATIC, getAutomatic, getPlaylists, type AutomaticId, type PlaylistSummary } from "@/lib/playlists";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Playlists" };

function Shelf({ lists }: { lists: PlaylistSummary[] }) {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
      {lists.map((l) => (
        <li key={l.id}>
          <Link href={`/playlists/${l.id}`} className="block">
            <span aria-hidden className="grid aspect-square grid-cols-2 overflow-hidden rounded-xl bg-panel">
              {(l.covers.length >= 4 ? l.covers : l.covers.slice(0, 1)).map((url, i, all) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={artwork(url, 300)} alt="" width={300} height={300} loading="lazy" className={`size-full object-cover ${all.length === 1 ? "col-span-2" : ""}`} />
              ))}
            </span>
            <span className="mt-2 line-clamp-2 leading-tight font-bold break-words">{l.name}</span>
            <span className="text-sm text-muted">{l.count === 1 ? "1 song" : `${l.count} songs`}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Playlists() {
  const viewer = await getViewer();
  if (!viewer.userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to build playlists from the songs you find.</p>
        <GoogleSignIn />
      </div>
    );
  }
  const [own, ...automatic] = await Promise.all([
    getPlaylists(viewer.supabase, viewer.userId).catch((error) => {
      console.error(error);
      return null;
    }),
    ...(Object.keys(AUTOMATIC) as AutomaticId[]).map((id) =>
      getAutomatic(viewer, id).then(
        ({ songs }) => ({ id, name: AUTOMATIC[id].name, count: songs.length, covers: songs.flatMap((s) => s.artwork_url ?? []).slice(0, 4) }),
        (error) => {
          console.error(error);
          return null;
        },
      ),
    ),
  ]);
  const ready = automatic.filter((a) => a !== null).filter((a) => a.count > 0);
  return (
    <>
      {ready.length > 0 && (
        <section>
          <h2 className="text-xl font-extrabold">Always up to date</h2>
          <Shelf lists={ready} />
        </section>
      )}
      <section className="ruled mt-8">
        <h2 className="text-xl font-extrabold">Your playlists</h2>
        {!own ? (
          <p role="alert" className="mt-2">Couldn&apos;t load your playlists right now.</p>
        ) : own.length ? (
          <Shelf lists={own} />
        ) : (
          <p className="mt-2">None yet. Use the add button beside any song&apos;s stars, or save a dive or your For You list.</p>
        )}
      </section>
    </>
  );
}

export default function PlaylistsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="Playlists" />
      <Suspense fallback={<p>Loading your playlists…</p>}>
        <Playlists />
      </Suspense>
    </main>
  );
}
