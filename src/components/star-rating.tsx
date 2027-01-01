"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";
import { AddToPlaylist } from "@/components/add-to-playlist";
import { Skull } from "@/components/skull";
import { Stars } from "@/components/stars";

const VALUES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const noChanges = () => () => {};

/** A skull for hate, then ten half stars. They're radio buttons, so touch, mouse and keyboard all work, with a way to keep the song. */
export function StarRating({
  trackId,
  title,
  initial,
  onSaved,
  playlists = true,
}: {
  trackId: string;
  title: string;
  initial: number | null;
  onSaved?: (stars: number | null) => void;
  /** Whether to offer playlists here too. */
  playlists?: boolean;
}) {
  const name = useId();
  // A tap before React is ready would check the radio without saving it, and tapping the same
  // star again would then do nothing. So the stars stay disabled until taps can be handled.
  const ready = useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  );
  const [stars, setStars] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(initial);
  const latest = useRef(0);
  // Saves run one after another, so the last choice is the one that sticks.
  const queue = useRef(Promise.resolve());

  function choose(next: number | null) {
    const turn = ++latest.current;
    setStars(next);
    setError(null);
    queue.current = queue.current.then(async () => {
      if (turn !== latest.current) return;
      try {
        const response = await fetch("/api/rate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ trackId, stars: next }),
        });
        if (!response.ok) throw new Error();
        saved.current = next;
        onSaved?.(next);
      } catch {
        if (turn !== latest.current) return;
        setStars(saved.current);
        setError("That rating wasn't saved. Please try again.");
      }
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center">
        <fieldset disabled={!ready} className="flex">
          <legend className="sr-only">Your rating for {title}</legend>
          <label
            title="Hate it"
            className={`grid hate h-11 w-9 shrink-0 cursor-pointer place-items-center rounded-sm has-focus-visible:outline-2 ${stars === 0 ? "text-star" : "text-off"}`}
          >
            <input type="radio" name={name} value={0} checked={stars === 0} onChange={() => choose(0)} className="sr-only" />
            <span className="sr-only">Hate it</span>
            <Skull className="size-8" />
          </label>
          <div className="relative">
            <Stars value={stars ?? 0} className="pointer-events-none h-11 w-52" />
            <div className="absolute inset-0 flex">
              {VALUES.map((v) => (
                <label key={v} className="flex-1 cursor-pointer rounded-sm has-focus-visible:outline-2">
                  <input
                    type="radio"
                    name={name}
                    value={v}
                    checked={stars === v}
                    onChange={() => choose(v)}
                    className="sr-only"
                  />
                  <span className="sr-only">{v === 1 ? "1 star" : `${v} stars`}</span>
                </label>
              ))}
            </div>
          </div>
        </fieldset>
        {playlists && <AddToPlaylist trackId={trackId} title={title} />}
        {stars !== null && (
          <button
            type="button"
            onClick={() => choose(null)}
            aria-label={`Clear your rating for ${title}`}
            className="min-h-11 px-1 text-sm underline text-muted"
          >
            Clear
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
