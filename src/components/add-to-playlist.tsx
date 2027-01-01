"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sendPlaylist } from "@/lib/playlist-requests";

type Choice = { id: string; name: string; has: boolean };

function Picker({ trackId, title, onClose }: { trackId: string; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [lists, setLists] = useState<Choice[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    let over = false;
    sendPlaylist<Choice[]>(`?track=${trackId}`, "GET").then(
      (found) => over || setLists(found),
      (e: Error) => over || setError(e.message),
    );
    return () => {
      over = true;
    };
  }, [trackId]);

  async function attempt(what: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(what);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const toggle = (list: Choice) =>
    attempt(list.id, async () => {
      await sendPlaylist(`/${list.id}`, "PATCH", list.has ? { remove: trackId } : { add: trackId });
      setLists((now) => now?.map((l) => (l.id === list.id ? { ...l, has: !list.has } : l)) ?? now);
    });
  const make = () =>
    attempt("new", async () => {
      const made = await sendPlaylist<{ id: string }>("", "POST", { name: name.trim(), trackIds: [trackId] });
      setLists((now) => [{ id: made.id, name: name.trim(), has: true }, ...(now ?? [])]);
      setName("");
    });

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      aria-labelledby="picker-title"
      className="drawer m-0 mx-auto mt-auto max-h-[80dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-background text-foreground backdrop:bg-black/60"
    >
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <h2 id="picker-title" className="pt-2 text-xl leading-tight font-extrabold break-words">
            Add {title} to a playlist
          </h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="-mr-2.5 grid size-11 shrink-0 place-items-center">
            <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void make();
          }}
        >
          <label htmlFor="picker-name" className="sr-only">
            New playlist name
          </label>
          <input
            id="picker-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder="New playlist name"
            autoComplete="off"
            className="min-h-12 min-w-0 flex-1 rounded-full bg-panel px-5 text-base placeholder:text-muted"
          />
          <button type="submit" disabled={!name.trim() || busy !== null} className="min-h-12 shrink-0 rounded-full bg-accent px-5 font-bold text-background disabled:opacity-40">
            Create
          </button>
        </form>
        {error && (
          <p role="alert" className="mt-3 text-sm">
            {error}
          </p>
        )}
        {!lists && !error && <p className="mt-4 text-sm text-muted">Loading your playlists…</p>}
        {lists && lists.length > 0 && (
          <ul className="mt-4">
            {lists.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  aria-pressed={l.has}
                  disabled={busy !== null}
                  onClick={() => void toggle(l)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 text-left"
                >
                  <span className="min-w-0 font-bold break-words">{l.name}</span>
                  <span className={`shrink-0 text-sm font-bold ${l.has ? "text-accent" : "text-muted"}`}>{l.has ? "Added" : "Add"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link href="/playlists" className="mt-3 inline-flex min-h-11 items-center text-sm font-bold text-accent">
          See your playlists
        </Link>
      </div>
    </dialog>
  );
}

/** A small button that opens the user's playlists to put a song in. */
export function AddToPlaylist({ trackId, title }: { trackId: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Add ${title} to a playlist`}
        className="grid h-11 w-10 shrink-0 place-items-center text-foreground"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
          <path d="M3 6h13M3 12h8M3 18h8M17.5 12v9M13 16.5h9" />
        </svg>
      </button>
      {/* Drawn outside the song's card, so it keeps the page's own colours. */}
      {open && createPortal(<Picker trackId={trackId} title={title} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
