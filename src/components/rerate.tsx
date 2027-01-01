"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PlayCircle } from "@/components/preview-player";
import { StarRating } from "@/components/star-rating";
import { artwork } from "@/lib/format";
import type { SecondThought } from "@/lib/second-thoughts";

const amount = (stars: number) => (stars === 0 ? "a skull" : stars === 1 ? "1 star" : `${stars} stars`);

/** What the battles say, and a button for each way to settle it. */
function Nudge({ thought, onSettled }: { thought: SecondThought; onSettled: (stars: number) => void }) {
  const { song, stars, suggested, against } = thought;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const named = against.slice(0, 3);
  const more = against.length - named.length;

  // Keeping a rating saves it again. Only battles after that can question it.
  async function settle(next: number) {
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId: song.id, stars: next }),
      });
      if (!response.ok) throw new Error();
      onSettled(next);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <div>
      <p className="note text-sm leading-snug">
        You gave it {amount(stars)}, but it{" "}
        {suggested > stars ? "keeps beating songs you rated higher" : "keeps losing to songs you rated lower"}:{" "}
        {named.map((s, i) => (
          <span key={s.id}>
            {i > 0 && (i === named.length - 1 && !more ? " and " : ", ")}
            <i>{s.title}</i> ({s.stars === 0 ? "a skull" : s.stars})
          </span>
        ))}
        {more > 0 && ` and ${more} more`}.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void settle(suggested)}
          aria-label={`Make ${song.title} ${amount(suggested)}`}
          className="min-h-11 rounded-full bg-accent px-5 text-sm font-bold text-background disabled:opacity-40"
        >
          Make it {amount(suggested)}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void settle(stars)}
          aria-label={`Keep ${song.title} at ${amount(stars)}`}
          className="min-h-11 rounded-full border border-muted px-5 text-sm font-bold disabled:opacity-40"
        >
          Keep {amount(stars)}
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-sm">
          That wasn&apos;t saved. Please try again.
        </p>
      )}
    </div>
  );
}

/** Songs to think again about, above the ranking. */
export function SecondThoughts({ thoughts }: { thoughts: SecondThought[] }) {
  const router = useRouter();
  const [settled, setSettled] = useState<Record<string, number>>({});
  const [said, setSaid] = useState("");
  // Gone at once, without waiting for the page to catch up. New battles can bring a song back.
  const left = thoughts.filter((t) => settled[t.song.id] !== t.stars);

  return (
    <>
      <p role="status" className={said ? "my-3 text-sm font-bold" : "sr-only"}>
        {said}
      </p>
      {left.length > 0 && (
        <section className="my-5">
          <h2 className="text-xl font-extrabold">Second thoughts?</h2>
          <p className="mt-0.5 mb-3 text-sm text-muted">Your battles disagree with these ratings.</p>
          <ul className="blocks flush space-y-3">
            {left.map((t) => (
              <li key={t.song.id} className="card overflow-hidden rounded-2xl bg-panel">
                <div className="card-pad flex gap-4 p-3">
                  <div className="relative size-24 shrink-0">
                    {t.song.artwork_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={artwork(t.song.artwork_url, 300)} alt="" width={96} height={96} loading="lazy" className="size-24 rounded-xl" />
                    )}
                    <PlayCircle track={t.song} className="absolute right-1.5 bottom-1.5 size-11" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg leading-tight font-extrabold break-words">
                      <Link href={`/songs/${t.song.id}`} className="-my-2.5 block py-2.5 hover:text-accent">
                        {t.song.title}
                      </Link>
                    </h3>
                    <p className="mb-1.5 text-sm text-muted">{t.song.artist}</p>
                    <Nudge
                      thought={t}
                      onSettled={(stars) => {
                        setSettled((now) => ({ ...now, [t.song.id]: t.stars }));
                        setSaid(stars === t.stars ? `Kept ${t.song.title} at ${amount(stars)}.` : `${t.song.title} now has ${amount(stars)}.`);
                        router.refresh();
                      }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** A song's own stars, with the nudge beneath them if its battles disagree. */
export function Verdict({
  trackId,
  title,
  initial,
  rank,
  thought,
}: {
  trackId: string;
  title: string;
  initial: number | null;
  rank: number | null;
  thought: SecondThought | null;
}) {
  const router = useRouter();
  const [stars, setStars] = useState(initial);
  const [open, setOpen] = useState(thought !== null);
  const [turn, setTurn] = useState(0);
  return (
    <section aria-label="Your verdict" className="rounded-2xl bg-panel px-4 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <StarRating key={turn} trackId={trackId} title={title} initial={stars} onSaved={() => setOpen(false)} />
        {rank && <p className="py-1 text-sm font-bold">No. {rank} for you</p>}
      </div>
      {thought && open && (
        <div className="pt-1 pb-3">
          <h2 className="mb-1 font-extrabold">Second thoughts?</h2>
          <Nudge
            thought={thought}
            onSettled={(next) => {
              setStars(next);
              setTurn((n) => n + 1);
              setOpen(false);
              router.refresh();
            }}
          />
        </div>
      )}
    </section>
  );
}
