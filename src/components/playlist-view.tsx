"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PlayCircle, usePreview } from "@/components/preview-player";
import { SavePlaylist } from "@/components/save-playlist";
import { artwork } from "@/lib/format";
import { asCsv, asText, fileName, sendPlaylist, SPOTLISTR } from "@/lib/playlist-requests";
import type { Playlist, PlaylistSong } from "@/lib/playlists";

const BUTTON = "min-h-11 rounded-full border border-muted px-5 text-sm font-bold disabled:opacity-40";

/** Ways to take a list elsewhere: paste it, or give the file to a transfer service. */
function TakeAway({ name, songs }: { name: string; songs: PlaylistSong[] }) {
  const [said, setSaid] = useState("");
  async function copy(done: string) {
    try {
      await navigator.clipboard.writeText(asText(songs));
      setSaid(done);
    } catch {
      setSaid("Your browser wouldn't copy that. Try the CSV instead.");
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([asCsv(songs)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName(name);
    link.click();
    // Safari needs the address to last a little beyond the click.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaid("Downloaded.");
  }
  return (
    <>
      {/* Spotlistr can't be sent a list, so copy it on the way there. A plain link, so phones don't block it. */}
      <a
        href={SPOTLISTR}
        target="_blank"
        rel="noreferrer"
        onClick={() => void copy("List copied. Paste it into Spotlistr's box.")}
        className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-bold text-background"
      >
        Copy and open Spotlistr
      </a>
      <button type="button" onClick={() => void copy("Copied.")} className={BUTTON}>
        Copy list
      </button>
      <button type="button" onClick={download} className={BUTTON}>
        Download CSV
      </button>
      <p role="status" className={said ? "w-full text-sm" : "sr-only"}>
        {said}
      </p>
    </>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function PlaylistView({ playlist, about, copyName }: { playlist: Playlist; about?: string; copyName?: string }) {
  const router = useRouter();
  const { stop } = usePreview();
  const own = about === undefined;
  const [songs, setSongs] = useState(playlist.songs);
  const [name, setName] = useState(playlist.name);
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Changes are sent one at a time, in the order they were made.
  const queue = useRef(Promise.resolve());
  useEffect(() => stop, [stop]);

  function send(change: object, undo: () => void) {
    setError(null);
    queue.current = queue.current.then(async () => {
      try {
        await sendPlaylist(`/${playlist.id}`, "PATCH", change);
      } catch (e) {
        undo();
        setError((e as Error).message);
      }
    });
  }
  function move(i: number, by: number) {
    const next = [...songs];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setSongs(next);
    send({ order: next.map((s) => s.id) }, () => router.refresh());
  }
  function remove(song: PlaylistSong) {
    setSongs(songs.filter((s) => s.id !== song.id));
    send({ remove: song.id }, () => setSongs((now) => [...now, song]));
  }
  function rename() {
    const next = draft?.trim();
    setDraft(null);
    if (!next || next === name) return;
    setName(next);
    send({ name: next }, () => setName(name));
  }
  async function destroy() {
    setError(null);
    try {
      await sendPlaylist(`/${playlist.id}`, "DELETE");
      router.replace("/playlists");
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  }

  return (
    <>
      <Link href="/playlists" className="inline-flex min-h-11 items-center text-sm font-bold text-accent">
        All playlists
      </Link>
      {draft === null ? (
        <h1 className="page-title text-2xl font-extrabold break-words">{name}</h1>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            rename();
          }}
        >
          <label htmlFor="playlist-name" className="sr-only">
            Playlist name
          </label>
          <input id="playlist-name" autoFocus value={draft} maxLength={100} onChange={(e) => setDraft(e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-full bg-panel px-5 text-base" />
          <button type="submit" disabled={!draft.trim()} className="min-h-12 shrink-0 rounded-full bg-accent px-5 font-bold text-background disabled:opacity-40">
            Save
          </button>
        </form>
      )}
      <p className="mt-1 text-sm text-muted">
        {songs.length === 1 ? "1 song" : `${songs.length} songs`}
        {about && `. ${about}`}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {copyName && songs.length > 0 && <SavePlaylist name={copyName} trackIds={songs.map((s) => s.id)} label="Save a copy" quiet />}
        {songs.length > 0 && <TakeAway name={name} songs={songs} />}
        {own && (
          <button
            type="button"
            aria-pressed={editing}
            onClick={() => {
              setEditing(!editing);
              setDraft(null);
              setDeleting(false);
            }}
            className={BUTTON}
          >
            {editing ? "Done" : "Edit"}
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setDraft(name)} className={BUTTON}>
            Rename
          </button>
          {deleting ? (
            <>
              <p className="w-full text-sm">Delete this playlist for good? Your songs, stars and battles stay as they are.</p>
              <button type="button" onClick={() => void destroy()} className="min-h-11 rounded-full bg-accent px-5 text-sm font-bold text-background">
                Delete playlist
              </button>
              <button type="button" onClick={() => setDeleting(false)} className={BUTTON}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setDeleting(true)} className={BUTTON}>
              Delete…
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm">
          {error}
        </p>
      )}

      {songs.length === 0 && (
        <p className="mt-6">
          {own ? "No songs yet. Use the add button beside any song's stars to put it here." : "Nothing here yet. Rate and battle a few songs first."}
        </p>
      )}
      <ol className="mt-5 space-y-1">
        {songs.map((song, i) => (
          <li key={song.id} className="flex items-center gap-3 py-1.5">
            <div className="relative size-20 shrink-0">
              {song.artwork_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={artwork(song.artwork_url, 200)} alt="" width={80} height={80} loading="lazy" className="size-20 rounded-lg" />
              )}
              <PlayCircle track={song} className="absolute right-0.5 bottom-0.5 size-11" />
            </div>
            <div className="min-w-0 flex-1">
              <Link href={`/songs/${song.id}`} className="block leading-tight font-bold break-words hover:text-accent">
                {song.title}
              </Link>
              <p className="text-sm break-words text-muted">{song.artist}</p>
            </div>
            {editing && (
              <div className="flex shrink-0">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${song.title} up`} className="grid h-11 w-9 place-items-center disabled:opacity-25">
                  <Icon d="M6 15l6-6 6 6" />
                </button>
                <button type="button" disabled={i === songs.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${song.title} down`} className="grid h-11 w-9 place-items-center disabled:opacity-25">
                  <Icon d="M6 9l6 6 6-6" />
                </button>
                <button type="button" onClick={() => remove(song)} aria-label={`Remove ${song.title}`} className="grid h-11 w-9 place-items-center">
                  <Icon d="M6 6l12 12M18 6L6 18" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {songs.length > 0 && (
        <p className="mt-6 text-sm text-muted">
          To put this in Spotify, open Spotlistr, paste the list and check its matches, as some songs exist in several versions. It can read the CSV too.
        </p>
      )}
    </>
  );
}
