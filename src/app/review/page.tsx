import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewList, type ReviewTrack } from "@/components/review-list";
import { allRows } from "@/lib/all-rows";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Review tracks" };

async function Tracks() {
  const supabase = await createClient();
  const tracks = await allRows<ReviewTrack>("tracks", (from, to) =>
    supabase
      .from("tracks")
      .select(
        "id, artist, title, album, artwork_url, preview_url, scene_family, scene_lineage, axes, tasting_notes, overview, overview_sources, track_genres(is_primary, strength, genres(name))",
        { count: "exact" },
      )
      .order("scene_family")
      .order("artist")
      .order("id")
      .range(from, to)
      .returns<ReviewTrack[]>(),
  ).catch((error) => {
    console.error(error);
    return null;
  });

  if (!tracks) return <p role="alert">Couldn&apos;t load tracks right now.</p>;
  return <ReviewList tracks={tracks} />;
}

export default function ReviewPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h1 className="text-2xl font-extrabold">Review tracks</h1>
      <p className="mt-1 mb-6 text-sm opacity-70">
        Play a preview while you check its overview, genres, notes and scores.
      </p>
      <Suspense fallback={<p>Loading tracks…</p>}>
        <Tracks />
      </Suspense>
    </main>
  );
}
