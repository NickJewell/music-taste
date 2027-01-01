"use client";

import { useEffect, useRef, useState } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PlayCircle, usePreview } from "@/components/preview-player";
import { Traits } from "@/components/scores";
import { StarRating } from "@/components/star-rating";
import { titleFit } from "@/lib/format";
import type { Pair, Song } from "@/lib/battles";
import { pairKey } from "@/lib/pairing";

const BLIND_SECONDS = 5;
type Vote = { battleId: string; winnerId: string; loserId: string };

const keyOf = ([a, b]: Pair) => pairKey(a.id, b.id);

function SongCard({
  song,
  letter,
  hidden,
  canPick,
  picked,
  signedIn,
  onPick,
  onRated,
}: {
  song: Song;
  letter: "A" | "B";
  hidden: boolean;
  canPick: boolean;
  picked: boolean | null;
  signedIn: boolean;
  onPick: () => void;
  onRated: (stars: number | null) => void;
}) {
  const name = hidden ? `Song ${letter}` : song.title;
  return (
    <li
      data-block={letter === "A" ? 2 : 5}
      className="card battle-card flex flex-col overflow-hidden rounded-[1.25rem] bg-panel"
      style={titleFit(name)}
    >
      <div className="battle-art relative h-[clamp(8.5rem,21svh,12rem)] sm:aspect-square sm:h-auto">
        {hidden || !song.artwork_url ? (
          <div
            aria-hidden
            className="flex h-full items-center justify-center bg-off text-7xl font-extrabold"
          >
            {letter}
          </div>
        ) : (
          // Apple already serves these sized, so skip Vercel's image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={song.artwork_url}
            alt=""
            width={600}
            height={600}
            className="h-full w-full object-cover object-[50%_30%]"
          />
        )}
        <PlayCircle track={song} label={name} className="absolute top-3 right-3 size-14" />
      </div>
      <div className="battle-body flex flex-1 flex-col gap-1.5 p-4 pb-2">
        <div className="battle-head flex items-center justify-between gap-3">
          <div className="battle-name min-w-0">
            <h2 className="text-xl leading-tight font-extrabold break-words">{name}</h2>
            <p className="text-sm text-muted">{hidden ? "Hidden until you vote" : song.artist}</p>
          </div>
          {picked === null ? (
            <button
              type="button"
              disabled={!canPick}
              onClick={onPick}
              className="battle-pick min-h-12 shrink-0 rounded-full bg-accent px-6 font-extrabold text-background disabled:opacity-40"
            >
              Pick {letter}
            </button>
          ) : (
            picked && <p className="battle-pick shrink-0 font-extrabold text-accent">Your pick</p>
          )}
        </div>
        {!hidden && (
          <div className="battle-words">
            <p className="note battle-note line-clamp-2 text-sm leading-snug sm:line-clamp-none">{song.pitch}</p>
            <Traits scores={song.axes} className="mt-1.5" />
          </div>
        )}
        {signedIn && !hidden && (
          <div className="battle-stars mt-auto">
            <StarRating
              key={song.id}
              trackId={song.id}
              title={song.title}
              initial={song.stars}
              playlists={false}
              onSaved={onRated}
            />
          </div>
        )}
      </div>
    </li>
  );
}

export function Arena({ initialPairs, signedIn }: { initialPairs: Pair[]; signedIn: boolean }) {
  const { heard, status, trackId, stop } = usePreview();
  const [pairs, setPairs] = useState(initialPairs);
  const [stars, setStars] = useState<Record<string, number | null>>({});
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [votes, setVotes] = useState(0);
  const [unsaved, setUnsaved] = useState<Vote[]>([]);
  const [noMore, setNoMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const seen = useRef(new Set(initialPairs.map(keyOf)));
  const loading = useRef(false);

  useEffect(() => stop, [stop]);

  async function refill() {
    if (loading.current) return;
    loading.current = true;
    setLoadFailed(false);
    try {
      const response = await fetch("/api/battle-pairs");
      if (!response.ok) throw new Error();
      const more: Pair[] = await response.json();
      const fresh = more.filter((p) => !seen.current.has(keyOf(p)));
      fresh.forEach((p) => seen.current.add(keyOf(p)));
      setPairs((now) => [...now, ...fresh]);
      setNoMore(more.length === 0);
    } catch {
      setLoadFailed(true);
    } finally {
      loading.current = false;
    }
  }

  async function save(vote: Vote) {
    setUnsaved((list) => list.filter((v) => v.battleId !== vote.battleId));
    try {
      const response = await fetch("/api/elo-vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vote),
        keepalive: true,
      });
      if (!response.ok) throw new Error();
    } catch {
      // The battle id stays the same, so a retry can't count twice.
      setUnsaved((list) => [...list, vote]);
    }
  }

  function next() {
    stop();
    setRevealed(null);
    setPairs((now) => now.slice(1));
    if (pairs.length <= 4) void refill();
  }

  function pick(winner: Song, loser: Song) {
    setVotes((n) => n + 1);
    if (signedIn) {
      void save({ battleId: crypto.randomUUID(), winnerId: winner.id, loserId: loser.id });
    }
    if (blind) setRevealed(winner.id);
    else next();
  }

  const pair = pairs[0];
  const hidden = blind && !revealed;
  // A preview that won't play shouldn't block a blind vote.
  const enough = (s: Song) =>
    (heard[s.id] ?? 0) >= BLIND_SECONDS || (trackId === s.id && status === "failed");
  const canPick = !hidden || (pair?.every(enough) ?? false);

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={blind}
            disabled={revealed !== null}
            onChange={(e) => setBlind(e.target.checked)}
            className="size-5 accent-accent"
          />
          Blind mode
        </label>
        <p aria-live="polite" className="text-sm text-muted">
          {votes === 0 ? "" : votes === 1 ? "1 battle" : `${votes} battles`}
        </p>
      </div>

      {!signedIn && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>Have a go. Sign in to save your votes and rate songs.</p>
          <GoogleSignIn />
        </div>
      )}
      {unsaved.length > 0 && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 text-sm">
          <p>
            {unsaved.length === 1 ? "1 vote wasn't saved." : `${unsaved.length} votes weren't saved.`}
          </p>
          <button
            type="button"
            onClick={() => unsaved.forEach((v) => void save(v))}
            className="min-h-11 rounded-full border px-4 font-medium"
          >
            Try again
          </button>
        </div>
      )}

      {pair ? (
        <>
          {hidden && (
            <p className="mb-3 text-sm">
              Play {BLIND_SECONDS} seconds of each song to unlock your vote.
            </p>
          )}
          <ul key={keyOf(pair)} className="battle-list grid gap-4 sm:grid-cols-2">
            {pair.map((song, i) => (
              <SongCard
                key={song.id}
                song={song.id in stars ? { ...song, stars: stars[song.id] } : song}
                letter={i === 0 ? "A" : "B"}
                hidden={hidden}
                canPick={canPick}
                picked={revealed && revealed === song.id ? true : revealed ? false : null}
                signedIn={signedIn}
                onPick={() => pick(song, pair[1 - i])}
                onRated={(value) => setStars((s) => ({ ...s, [song.id]: value }))}
              />
            ))}
          </ul>
          <button
            type="button"
            onClick={next}
            className="mt-3 min-h-11 w-full rounded-full px-4 text-sm font-bold text-muted"
          >
            {revealed ? "Next battle" : "Skip this pair"}
          </button>
        </>
      ) : loadFailed || noMore ? (
        <div>
          <p>
            {noMore
              ? "You've battled every pair we have. More songs are on the way."
              : "Couldn't load more songs."}
          </p>
          <button
            type="button"
            onClick={() => void refill()}
            className="mt-3 min-h-11 rounded-full border border-muted px-4 text-sm font-medium"
          >
            Try again
          </button>
        </div>
      ) : (
        <p>Loading songs…</p>
      )}
    </>
  );
}
