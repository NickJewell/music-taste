"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PlayCircle, usePreview } from "@/components/preview-player";
import { StarRating } from "@/components/star-rating";
import { artwork, plain } from "@/lib/format";

export type ListedSong = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  stars: number | null;
  pitch?: string;
  /** Its place in the list, on pages that rank songs. */
  rank?: number | null;
  /** What it's ranked by, such as "1532 points from 4 battles". */
  measure?: string;
};

const PAGE = 30;

export function SongList({
  songs,
  canRate,
  onRated,
  search = true,
}: {
  songs: ListedSong[];
  canRate: boolean;
  onRated?: () => void;
  search?: boolean;
}) {
  const { stop } = usePreview();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  // Kept here so a rating survives searching, which removes and re-adds rows.
  const [stars, setStars] = useState<Record<string, number | null>>({});
  useEffect(() => stop, [stop]);

  const wanted = plain(query.trim());
  const matches = wanted
    ? songs.filter((s) => plain(`${s.artist} ${s.title} ${s.artist}`).includes(wanted))
    : songs;

  return (
    <>
      {search && (
        <>
          <label htmlFor="song-search" className="sr-only">
            Find a song or artist
          </label>
          <input
            id="song-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Find a song or artist"
            className="min-h-12 w-full rounded-full bg-panel px-5 text-base placeholder:text-muted"
          />
          <p role="status" className="my-3 text-sm text-muted">
            {matches.length === 1 ? "1 song" : `${matches.length} songs`}
          </p>
        </>
      )}
      <ul className="blocks flush space-y-3">
        {matches.slice(0, shown).map((song) => (
          <li key={song.id} className="card overflow-hidden rounded-2xl bg-panel">
            <div className="card-pad flex gap-4 p-3">
              <div className="relative h-28 w-28 shrink-0">
                {song.artwork_url && (
                  // Apple already serves these sized, so skip Vercel's image optimizer.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={artwork(song.artwork_url, 300)}
                    alt=""
                    width={112}
                    height={112}
                    loading="lazy"
                    className="h-28 w-28 rounded-xl"
                  />
                )}
                <PlayCircle track={song} className="absolute right-1.5 bottom-1.5 size-11" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg leading-tight font-extrabold">
                  <Link href={`/songs/${song.id}`} className="-my-2.5 block py-2.5 break-words hover:text-accent">
                    {song.title}
                  </Link>
                </h2>
                <p className="text-sm text-muted">{song.artist}</p>
                {(song.rank || song.measure) && (
                  <p className="mt-1.5 text-sm font-bold">
                    {song.rank && <span className="mr-1 text-accent">No. {song.rank}</span>}{" "}
                    {song.measure}
                  </p>
                )}
                {song.pitch && <p className="note mt-1.5 text-sm leading-snug">{song.pitch}</p>}
              </div>
            </div>
            {canRate && (
              <div className="card-pad px-3 pb-1.5">
                <StarRating
                  trackId={song.id}
                  title={song.title}
                  initial={song.id in stars ? stars[song.id] : song.stars}
                  onSaved={(value) => {
                    setStars((s) => ({ ...s, [song.id]: value }));
                    onRated?.();
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      {matches.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="mt-4 min-h-12 w-full rounded-full border border-muted text-sm font-bold"
        >
          Show more
        </button>
      )}
    </>
  );
}
