"use client";

import { useEffect, useState } from "react";
import type { Dive } from "@/lib/dives";

/** What's really happening, and some livelier ways to put it. */
const STAGES: Record<Dive["step"], { doing: string; words: string[] }> = {
  reading: {
    doing: "Reading up on this song",
    words: ["Squinting at sleeve notes", "Leafing", "Thumbing the inlay card", "Rummaging", "Eavesdropping", "Dusting off the needle", "Bibliothecating", "Pestering the librarian"],
  },
  writing: {
    doing: "Writing it up",
    words: ["Scribbling", "Rewinding", "Humming the middle eight", "Chewing the pencil", "Playing it once more", "Crossing out adjectives", "Untangling the headphones", "Wordsmithing"],
  },
  choosing: {
    doing: "Working out where to go next",
    words: ["Meandering", "Following the bassline", "Flipping to the B-side", "Pontificating", "Changing key", "Asking the drummer", "Gallivanting", "Taking the scenic route"],
  },
  finding: {
    doing: "Finding more songs",
    words: ["Crate-digging", "Noodling", "Moseying", "Syncopating", "Tuning up", "Jiggling the aux lead", "Counting in", "Shuffling", "Rifling through the racks", "Riffing", "Borrowing a cowbell", "Soundchecking"],
  },
};
const EVERY = 3000;

/** Something to watch while a dive is under way. Screen readers hear only the plain version. */
export function Holding({ dive, lost }: { dive: Pick<Dive, "id" | "step" | "created_at">; lost: boolean }) {
  const { doing, words } = STAGES[dive.step];
  const [picked, setPicked] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  // Each dive opens on a different word, and the server and browser agree on which.
  const word = picked && words.includes(picked) ? picked : words[parseInt(dive.id.slice(0, 6), 16) % words.length];

  useEffect(() => {
    const timer = setInterval(() => {
      setPicked((now) => {
        const others = words.filter((w) => w !== now);
        return others[Math.floor(Math.random() * others.length)];
      });
    }, EVERY);
    return () => clearInterval(timer);
  }, [words]);
  useEffect(() => {
    const began = Date.parse(dive.created_at);
    const timer = setInterval(() => setSeconds(Math.max(0, Math.round((Date.now() - began) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [dive.created_at]);

  const plain = lost ? "Lost touch for a moment. Still trying" : doing;
  return (
    <div>
      <p role="status" className="sr-only">
        {plain}
      </p>
      <div aria-hidden className="flex items-center gap-3.5">
        <span className="equaliser flex h-8 items-end gap-1 text-accent">
          <i />
          <i />
          <i />
          <i />
        </span>
        <div className="min-w-0">
          <p key={word} className="holding-word text-xl leading-tight font-extrabold">
            {word}…
          </p>
          <p className="text-sm text-muted tabular-nums">
            {plain}
            {seconds !== null && ` · ${seconds}s`}
          </p>
        </div>
      </div>
    </div>
  );
}
