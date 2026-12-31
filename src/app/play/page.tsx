import type { Metadata } from "next";
import { Suspense } from "react";
import { Arena } from "@/components/arena";
import { getBattlePairs } from "@/lib/battles";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Song battle" };

async function Battle() {
  const viewer = await getViewer();
  const pairs = await getBattlePairs(viewer).catch((error) => {
    console.error(error);
    return null;
  });
  if (!pairs) return <p role="alert">Couldn&apos;t load songs right now.</p>;
  return <Arena initialPairs={pairs} signedIn={viewer.userId !== null} />;
}

export default function PlayPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h1 className="mb-2 text-2xl font-semibold">Which do you prefer?</h1>
      <Suspense fallback={<p>Loading songs…</p>}>
        <Battle />
      </Suspense>
    </main>
  );
}
