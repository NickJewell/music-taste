"use client";

import { useEffect, useState } from "react";
import type { SearchHit } from "@/app/api/song-search/route";
import { useDive } from "@/components/dive-button";
import { PlayCircle, usePreview } from "@/components/preview-player";
import { artwork } from "@/lib/format";

type Reply = { songs: SearchHit[]; appleFailed?: boolean };

/** Find any song, hear it, and dive from it. */
export function DiveSearch() {
  const { stop } = usePreview();
  const { start, starting, error } = useDive();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; reply: Reply | null } | null>(null);
  const wanted = query.trim();
  const ready = wanted.length >= 2;

  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (!ready) return;
    const cancel = new AbortController();
    // Wait for a pause in the typing, because Apple limits how often we can ask.
    const timer = setTimeout(() => {
      fetch(`/api/song-search?q=${encodeURIComponent(wanted)}`, { signal: cancel.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((reply: Reply) => setResult({ query: wanted, reply }))
        .catch(() => cancel.signal.aborted || setResult({ query: wanted, reply: null }));
    }, 450);
    return () => {
      clearTimeout(timer);
      cancel.abort();
    };
  }, [wanted, ready]);

  const current = ready ? result : null;
  const songs = current?.reply?.songs ?? [];
  return (
    <>
      <label htmlFor="dive-search" className="sr-only">
        Song or artist
      </label>
      <input
        id="dive-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Any song, any artist"
        autoComplete="off"
        className="min-h-12 w-full rounded-full bg-panel px-5 text-base placeholder:text-muted"
      />
      <p role="status" className="my-3 text-sm text-muted">
        {!ready
          ? "Pick a song and you'll get up to five that lead on from it."
          : current?.query !== wanted
            ? "Searching…"
            : !current.reply
              ? "Search isn't working right now. Please try again in a moment."
              : !songs.length
                ? "Nothing found. Try the song and the artist together."
                : current.reply.appleFailed
                  ? "Apple isn't answering, so these are only the songs we already have."
                  : songs.length === 1 ? "1 song" : `${songs.length} songs`}
      </p>
      {error && (
        <p role="alert" className="mb-3">
          {error}
        </p>
      )}
      <ul className="flush blocks space-y-3">
        {songs.map((s) => {
          const id = s.trackId ?? s.appleId;
          return (
            <li key={id} className="card overflow-hidden rounded-2xl bg-panel">
              <div className="card-pad flex items-center gap-3 p-3">
                <div className="relative size-20 shrink-0">
                  {s.artwork_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={artwork(s.artwork_url, 200)} alt="" width={80} height={80} className="size-20 rounded-xl" />
                  )}
                  <PlayCircle track={{ id, title: s.title, preview_url: s.preview_url }} className="absolute right-1 bottom-1 size-11" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="leading-tight font-extrabold break-words">{s.title}</h2>
                  <p className="text-sm text-muted">{s.artist}</p>
                  {s.detail && <p className="line-clamp-1 text-xs text-muted">{s.detail}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void start(s.trackId ? { trackId: s.trackId } : { appleId: s.appleId })}
                  disabled={starting !== null}
                  aria-label={`Dive from ${s.title} by ${s.artist}`}
                  className="min-h-11 shrink-0 rounded-full bg-accent px-5 font-bold text-background"
                >
                  {starting === id ? "…" : "Dive"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
