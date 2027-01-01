"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DiveButton } from "@/components/dive-button";
import { Holding } from "@/components/holding";
import { PlayCircle, usePreview } from "@/components/preview-player";
import { SavePlaylist } from "@/components/save-playlist";
import { StarRating } from "@/components/star-rating";
import { Thread } from "@/components/thread";
import { artwork } from "@/lib/format";
import type { Dive } from "@/lib/dives";

const EVERY = 2500;

/** A dive as it happens. Songs appear as each one is ready. */
export function DiveView({ initial, stars }: { initial: Dive; stars: Record<string, number> }) {
  const { stop } = usePreview();
  const [dive, setDive] = useState(initial);
  const [lost, setLost] = useState(false);
  const working = dive.status === "working";

  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (!working) return;
    let timer: ReturnType<typeof setTimeout>;
    let misses = 0;
    let over = false;
    const look = async () => {
      try {
        const response = await fetch(`/api/dive/${initial.id}`);
        if (!response.ok) throw new Error();
        const next: Dive = await response.json();
        if (over) return;
        misses = 0;
        setLost(false);
        setDive(next);
      } catch {
        if (++misses >= 3 && !over) setLost(true);
      }
      if (!over) timer = setTimeout(look, EVERY);
    };
    timer = setTimeout(look, EVERY);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [working, initial.id]);

  const { track, dive_songs: songs } = dive;
  return (
    <>
      <div className="flex gap-4">
        <div className="relative size-34 shrink-0">
          {dive.artwork_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={artwork(dive.artwork_url, 400)} alt="" width={400} height={400} className="size-34 rounded-2xl" />
          )}
          {track && <PlayCircle track={track} coral className="absolute right-2 bottom-2 size-13" />}
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted">Diving from</p>
          <h1 className="text-2xl leading-tight font-extrabold break-words">
            {track ? (
              <Link href={`/songs/${track.id}`} className="hover:text-accent">
                {track.title}
              </Link>
            ) : (
              dive.title
            )}
          </h1>
          <p className="text-muted">{dive.artist}</p>
          {track && (
            <Link href={`/songs/${track.id}`} className="inline-flex min-h-11 items-center text-sm font-bold text-accent">
              Read more
            </Link>
          )}
        </div>
      </div>
      {track && (
        <div className="mt-2">
          <StarRating trackId={track.id} title={track.title} initial={stars[track.id] ?? null} />
        </div>
      )}
      {track?.tasting_notes?.pitch && (
        <p className="mt-4 text-lg leading-snug font-bold">{track.tasting_notes.pitch}</p>
      )}

      <div className="mt-4">
        {working && <Holding dive={dive} lost={lost} />}
        {working && !songs.length && (
          <p className="mt-3 text-sm text-muted">
            This takes a minute or two. You can leave the page and it will carry on.
          </p>
        )}
        {dive.status === "failed" && (
          <p role="alert">This dive didn&apos;t work out. {track ? "Try it again, or start from another song." : "We couldn't write this song up well enough to add it. Try another version of it, or another song."}</p>
        )}
      </div>

      {songs.length > 0 && (
        <ul className="blocks flush mt-2">
          {songs.map((s, i) => (
            <Thread key={s.track.id} link={{ song: s.track, reason: s.reason }} last={i === songs.length - 1 && !working}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <StarRating trackId={s.track.id} title={s.track.title} initial={stars[s.track.id] ?? null} />
                <div>
                  <DiveButton trackId={s.track.id} label="Dive from here" quiet />
                </div>
              </div>
            </Thread>
          ))}
        </ul>
      )}

      {!working && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {track && <DiveButton trackId={track.id} label={songs.length ? "Find more like these" : "Try again"} again />}
          {track && songs.length > 0 && (
            <SavePlaylist name={`Dive: ${track.title}`} trackIds={[track.id, ...songs.map((s) => s.track.id)]} label="Save as a playlist" quiet />
          )}
          <Link href="/dive" className="inline-flex min-h-11 items-center rounded-full border border-muted px-5 text-sm font-bold">
            Dive from another song
          </Link>
        </div>
      )}
    </>
  );
}
