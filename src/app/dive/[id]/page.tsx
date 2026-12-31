import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { DiveView } from "@/components/dive-view";
import { GoogleSignIn } from "@/components/google-sign-in";
import { getDive } from "@/lib/dives";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Dive" };

async function Load({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, userId } = await getViewer();
  if (!userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to see your dives.</p>
        <GoogleSignIn />
      </div>
    );
  }
  const dive = await getDive(supabase, id);
  if (!dive) notFound();
  return <DiveView key={dive.id} initial={dive} />;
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
