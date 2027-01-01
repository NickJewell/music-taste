"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";

/** Starts a dive from a song and goes to it. */
export function useDive() {
  const router = useRouter();
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Next.js keeps the page we leave, as it was, for the Back button. So tidy up on the way out.
  useEffect(() => () => setStarting(null), []);

  async function start(song: { trackId: string } | { appleId: string }, again = false) {
    if (starting) return;
    setStarting(Object.values(song)[0]);
    setError(null);
    try {
      const response = await fetch("/api/dive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...song, again }),
      });
      const reply: { id?: string; error?: string } = await response.json();
      if (!reply.id) throw new Error(reply.error);
      router.push(`/dive/${reply.id}`);
    } catch (e) {
      // Only our own messages are fit to show.
      setError(e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError) && e.message ? e.message : "Couldn't start that dive. Please try again.");
      setStarting(null);
    }
  }
  return { start, starting, error };
}

export function DiveButton({
  trackId,
  label,
  again = false,
  quiet = false,
  signedIn = true,
}: {
  trackId: string;
  label: string;
  again?: boolean;
  quiet?: boolean;
  signedIn?: boolean;
}) {
  const { start, starting, error } = useDive();
  if (!signedIn) return <GoogleSignIn />;
  return (
    <>
      <button
        type="button"
        onClick={() => void start({ trackId }, again)}
        disabled={starting !== null}
        className={`min-h-11 rounded-full px-5 font-bold ${quiet ? "border border-muted text-sm" : "bg-accent text-background"}`}
      >
        {starting ? "Starting…" : label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
    </>
  );
}
