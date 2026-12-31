import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DiveSearch } from "@/components/dive-search";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PageHead } from "@/components/page-head";
import { getRecentDives } from "@/lib/dives";
import { artwork } from "@/lib/format";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Dive" };

async function Search() {
  const { supabase, userId } = await getViewer();
  if (!userId) {
    return (
      <div className="space-y-4">
        <p>Search for any song and get up to five that lead on from it. Sign in to start.</p>
        <GoogleSignIn />
      </div>
    );
  }
  const recent = await getRecentDives(supabase, userId).catch((error) => {
    console.error(error);
    return [];
  });
  return (
    <>
      <DiveSearch />
      {recent.length > 0 && (
        <section className="ruled mt-8">
          <h2 className="text-2xl leading-tight font-extrabold">Your recent dives</h2>
          <ul className="mt-3 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4">
            {recent.map((d) => (
              <li key={d.id}>
                <Link href={`/dive/${d.id}`} className="block">
                  {d.artwork_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={artwork(d.artwork_url, 300)} alt="" width={300} height={300} loading="lazy" className="aspect-square w-full rounded-xl" />
                  )}
                  <span className="mt-1.5 line-clamp-2 text-sm leading-tight font-bold">{d.title}</span>
                  <span className="line-clamp-1 text-sm text-muted">{d.artist}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function DivePage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="Dive" />
      <Suspense fallback={<p>Loading search…</p>}>
        <Search />
      </Suspense>
    </main>
  );
}
