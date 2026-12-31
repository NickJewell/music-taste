import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewList, type ReviewTrack } from "@/components/review-list";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Review tracks" };

async function Tracks() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tracks")
    .select(
      "id, artist, title, album, artwork_url, preview_url, scene_family, scene_lineage, axes, tasting_notes, overview, overview_sources, track_genres(is_primary, strength, genres(name))",
    )
    .order("scene_family")
    .order("artist")
    .returns<ReviewTrack[]>();

  if (error) {
    console.error("Loading tracks failed:", error);
    return <p role="alert">Couldn&apos;t load tracks right now.</p>;
  }
  return <ReviewList tracks={data} />;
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
