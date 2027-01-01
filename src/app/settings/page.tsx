import type { Metadata } from "next";
import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { GoogleSignIn } from "@/components/google-sign-in";
import { LookPicker } from "@/components/look-picker";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

async function Account() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return (
      <div className="space-y-3">
        <p>Sign in to save your ratings and battles.</p>
        <GoogleSignIn />
      </div>
    );
  }
  return (
    <form action={signOut} className="space-y-3">
      <p className="break-words">Signed in as {data.claims.email}</p>
      <button className="chip min-h-11 rounded-full border border-muted px-4 text-sm font-bold">
        Sign out
      </button>
    </form>
  );
}

export default function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <header className="page-head mb-3">
        <h1 className="page-title text-2xl font-extrabold">Settings</h1>
      </header>
      <section>
        <h2 className="text-lg font-extrabold">Style</h2>
        <p className="mt-1 mb-4 text-sm text-muted">Changes straight away. Sign in and your other devices will match.</p>
        <LookPicker />
      </section>
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-extrabold">Account</h2>
        <Suspense fallback={<p>Loading your account…</p>}>
          <Account />
        </Suspense>
      </section>
    </main>
  );
}
