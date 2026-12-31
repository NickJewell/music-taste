import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { DiveView } from "@/components/dive-view";
import { GoogleSignIn } from "@/components/google-sign-in";
import { getDive } from "@/lib/dives";
import { getMyStars, getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Dive" };

async function Load({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const viewer = await getViewer();
  const { supabase, userId } = viewer;
  if (!userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to see your dives.</p>
        <GoogleSignIn />
      </div>
    );
  }
  const [dive, stars] = await Promise.all([getDive(supabase, id), getMyStars(viewer)]);
  if (!dive) notFound();
  return <DiveView key={dive.id} initial={dive} stars={stars} />;
}

export default function DiveResultPage({ params }: PageProps<"/dive/[id]">) {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <Suspense fallback={<p>Loading your dive…</p>}>
        <Load params={params} />
      </Suspense>
    </main>
  );
}
