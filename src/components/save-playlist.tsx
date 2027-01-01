"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sendPlaylist } from "@/lib/playlist-requests";

/** Turns a list of songs into a playlist of the user's own, then opens it. */
export function SavePlaylist({ name, trackIds, label, quiet = false }: { name: string; trackIds: string[]; label: string; quiet?: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Next.js keeps the page we leave, as it was, for the Back button. So tidy up on the way out.
  useEffect(() => () => setSaving(false), []);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { id } = await sendPlaylist<{ id: string }>("", "POST", { name: name.slice(0, 100).trim(), trackIds });
      router.push(`/playlists/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className={`min-h-11 rounded-full px-5 text-sm font-bold disabled:opacity-40 ${quiet ? "border border-muted" : "bg-accent text-background"}`}
      >
        {saving ? "Saving…" : label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
