import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { ImportSongs } from "@/components/import-songs";
import { getAdminClient } from "@/lib/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import songs" };

async function Gate() {
  if (await getAdminClient()) return <ImportSongs />;

  const { data } = await (await createClient()).auth.getClaims();
  return data?.claims ? (
    <p>This account isn&apos;t an admin.</p>
  ) : (
    <GoogleSignIn />
  );
}

export default function ImportPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <h1 className="mb-6 text-2xl font-extrabold">Import songs</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}
