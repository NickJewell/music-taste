"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function GoogleSignIn() {
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setError("Couldn't start Google sign-in. Please try again.");
  }

  return (
    <div>
      <button
        type="button"
        onClick={signIn}
        className="rounded-full border px-4 py-2 text-sm font-medium"
      >
        Sign in with Google
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
