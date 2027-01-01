"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PlayCircle, usePreview } from "@/components/preview-player";
import { ScoreScales } from "@/components/scores";
import { SongLinks } from "@/components/song-links";
import { StarRating } from "@/components/star-rating";
import { artwork, withItalics } from "@/lib/format";
import type { MapSong } from "@/lib/taste-map";

type Notes = {
  itunes_track_id: string;
  tasting_notes: { pitch?: string; listen_for?: string; palette?: string[] } | null;
};

/** Slides up with the songs at one spot on the map: one in full, the rest as sleeves to tap. */
export function SongDrawer({
  songs,
  where,
  reasons,
  canRate,
  onRated,
  onClose,
}: {
  songs: MapSong[];
  where: string;
  reasons: Record<string, string>;
  canRate: boolean;
  onRated: (id: string, stars: number | null) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { stop } = usePreview();
  const [openId, setOpenId] = useState(songs[0].id);
  const [notes, setNotes] = useState<Record<string, Notes> | null>(null);
  const [failed, setFailed] = useState(false);
  const ids = songs.map((s) => s.id).join();
  const song = songs.find((s) => s.id === openId) ?? songs[0];

  useEffect(() => {
    dialog.current?.showModal();
    return stop;
  }, [stop]);

  useEffect(() => {
    const cancel = new AbortController();
    fetch(`/api/song-notes?ids=${ids}`, { signal: cancel.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(setNotes)
      .catch(() => cancel.signal.aborted || setFailed(true));
    return () => cancel.abort();
  }, [ids]);

  const note = notes?.[song.id];
  return (
    <dialog
      ref={dialog}
      // React also passes on the closing of any dialog opened from inside this one.
      onClose={(e) => e.target === e.currentTarget && onClose()}
      // A tap on the dimmed page behind lands on the dialog itself.
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      aria-labelledby="drawer-title"
      className="drawer m-0 mx-auto mt-auto max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-background text-foreground backdrop:bg-black/60"
    >
      <div className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">{where}</p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close"
            className="-mr-2.5 grid size-11 shrink-0 place-items-center"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-4">
          <div className="relative size-34">
            {song.artwork_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={song.id}
                src={artwork(song.artwork_url, 400)}
                alt=""
                width={400}
                height={400}
                className="size-full rounded-2xl"
              />
            )}
            <PlayCircle track={song} coral className="absolute right-2 bottom-2 size-13" />
          </div>
          <div className="min-w-0">
            <h2 id="drawer-title" className="text-2xl leading-tight font-extrabold break-words">
              {song.title}
            </h2>
            <p className="mt-1 text-muted">{song.artist}</p>
            <Link href={`/songs/${song.id}`} className="inline-flex min-h-11 items-center text-sm font-bold text-accent">
              Read more
            </Link>
          </div>
        </div>

        {canRate && (
          <StarRating
            key={song.id}
            trackId={song.id}
            title={song.title}
            initial={song.stars}
            onSaved={(stars) => onRated(song.id, stars)}
          />
        )}
        {reasons[song.id] && <p className="note leading-snug">{reasons[song.id]}</p>}
        {failed && <p role="alert">Couldn&apos;t load the notes for this song.</p>}
        {note?.tasting_notes?.pitch && (
          <p className="text-lg leading-snug font-bold">{note.tasting_notes.pitch}</p>
        )}
        {note?.tasting_notes?.listen_for && (
          <div>
            <h3 className="font-extrabold">Listen for</h3>
            <p className="mt-1 leading-snug">{withItalics(note.tasting_notes.listen_for)}</p>
            {note.tasting_notes.palette && (
              <p className="mt-1.5 text-sm text-muted">{note.tasting_notes.palette.join(", ")}</p>
            )}
          </div>
        )}
        <div>
          <h3 className="mb-2 font-extrabold">How it sounds</h3>
          <ScoreScales scores={song.axes} />
        </div>
        {note && <SongLinks artist={song.artist} title={song.title} appleId={note.itunes_track_id} />}

        {songs.length > 1 && (
          <section>
            <h3 className="font-extrabold">Also in this spot</h3>
            <ul className="-mx-5 mt-2 flex gap-3 overflow-x-auto px-5 pb-2">
              {songs
                .filter((s) => s.id !== song.id)
                .map((s) => (
                  <li key={s.id} className="w-20 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        stop();
                        setOpenId(s.id);
                        dialog.current?.scrollTo({ top: 0 });
                      }}
                      className="block w-full text-left"
                    >
                      {s.artwork_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={artwork(s.artwork_url, 200)}
                          alt=""
                          width={80}
                          height={80}
                          loading="lazy"
                          className="size-20 rounded-xl"
                        />
                      )}
                      <span className="mt-1.5 line-clamp-2 text-xs font-bold">{s.title}</span>
                      <span className="line-clamp-1 text-xs text-muted">{s.artist}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </dialog>
  );
}
