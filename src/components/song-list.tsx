"use client";

import { useEffect } from "react";
import { PlayButton, usePreview } from "@/components/preview-player";
import { StarRating } from "@/components/star-rating";

export type ListedSong = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  stars: number | null;
  note?: string;
};

export function SongList({
  songs,
  canRate,
  ranked = false,
}: {
  songs: ListedSong[];
  canRate: boolean;
  ranked?: boolean;
}) {
  const { stop } = usePreview();
  useEffect(() => stop, [stop]);
  const List = ranked ? "ol" : "ul";

  return (
    <List className="space-y-6">
      {songs.map((song, i) => (
        <li key={song.id} className="space-y-2">
          <div className="flex gap-4">
            {song.artwork_url && (
              // Apple already serves these sized, so skip Vercel's image optimizer.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={song.artwork_url}
                alt=""
                width={96}
                height={96}
                loading="lazy"
                className="h-24 w-24 rounded"
              />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <h2 className="font-semibold">
                  {ranked && `${i + 1}. `}
                  {song.title}
                </h2>
                <p className="text-sm opacity-70">{song.artist}</p>
                {song.note && <p className="mt-1 text-sm">{song.note}</p>}
              </div>
              <PlayButton track={song} />
            </div>
          </div>
          {canRate && <StarRating trackId={song.id} title={song.title} initial={song.stars} />}
        </li>
      ))}
    </List>
  );
}
