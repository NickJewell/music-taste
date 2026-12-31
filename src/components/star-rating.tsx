"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";

const VALUES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const noChanges = () => () => {};

/** Ten half-star radio buttons, so touch, mouse and keyboard all work. */
export function StarRating({
  trackId,
  title,
  initial,
  onSaved,
}: {
  trackId: string;
  title: string;
  initial: number | null;
  onSaved?: (stars: number | null) => void;
}) {
  const name = useId();
  // A tap before React is ready would check the radio without saving it, and tapping the same
  // star again would then do nothing. So the stars stay disabled until taps can be handled.
  const ready = useSyncExternalStore(noChanges, () => true, () => false);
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
      <div className="flex flex-wrap items-center gap-x-2">
        <fieldset disabled={!ready} className="relative">
          <legend className="sr-only">Your rating for {title}</legend>
          <div aria-hidden className="pointer-events-none flex text-3xl leading-[2.75rem]">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className="relative w-11 text-center">
                <span className="opacity-25">★</span>
                <span
                  className="absolute inset-y-0 left-0 overflow-hidden text-amber-500"
                  style={{ width: `${Math.max(0, Math.min(1, (stars ?? 0) - n + 1)) * 100}%` }}
                >
                  <span className="block w-11">★</span>
                </span>
              </span>
            ))}
          </div>
          <div className="absolute inset-0 flex">
            {VALUES.map((v) => (
              <label
                key={v}
                className="flex-1 cursor-pointer rounded-sm has-focus-visible:outline-2"
              >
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
        </fieldset>
        {stars !== null && (
          <button
            type="button"
            onClick={() => choose(null)}
            aria-label={`Clear your rating for ${title}`}
            className="min-h-11 px-2 text-sm underline opacity-70"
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
