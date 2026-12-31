"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef } from "react";
import { SongList, type ListedSong } from "@/components/song-list";
import { orderSongs, SORTS, type Measured, type Sort } from "@/lib/song-order";

// Text under 16px makes iPhones zoom in when a menu is tapped.
const MENU =
  "menu min-h-12 min-w-0 flex-auto rounded-full border-r-[1rem] border-transparent bg-panel bg-clip-border pl-5 text-base font-bold";

/** A song list the visitor can re-sort. The choice is kept in the address, so it can be shared. */
export function RankedSongs({
  songs,
  personal,
}: {
  songs: (ListedSong & Measured)[];
  /** Whether the visitor's own votes are available. */
  personal: "loaded" | "signed-out" | "failed";
}) {
  const router = useRouter();
  const params = useSearchParams();
  const rated = useRef(false);

  const sorts = (Object.keys(SORTS) as Sort[]).filter(
    (s) => personal === "loaded" || s === "elo" || s === "community",
  );
  const sort = sorts.find((s) => s === params.get("sort")) ?? sorts[0];
  const lowestFirst = params.get("order") === "lowest";

  function choose(nextSort: Sort, nextLowest: boolean) {
    const next = new URLSearchParams({ sort: nextSort });
    if (nextLowest) next.set("order", "lowest");
    window.history.replaceState(null, "", `?${next}`);
    // Fetch fresh scores only if a rating here has changed them.
    if (rated.current) {
      rated.current = false;
      router.refresh();
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Sort by"
          value={sort}
          onChange={(e) => choose(e.target.value as Sort, lowestFirst)}
          className={MENU}
        >
          {sorts.map((s) => (
            <option key={s} value={s}>
              {SORTS[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Order"
          value={lowestFirst ? "lowest" : "highest"}
          onChange={(e) => choose(sort, e.target.value === "lowest")}
          className={MENU}
        >
          <option value="highest">Highest first</option>
          <option value="lowest">Lowest first</option>
        </select>
      </div>
      <p className="mt-3 mb-4 text-sm text-muted">
        {sort === "elo" || sort === "community"
          ? "Songs with only a few votes are held near the middle until more come in."
          : "Songs you haven’t rated or battled come last."}
        {personal === "signed-out" && " Sign in to sort by your own ranking."}
        {personal === "failed" && " Your own ranking couldn’t load right now."}
      </p>
      <SongList
        songs={orderSongs(songs, sort, lowestFirst)}
        canRate={personal === "loaded"}
        onRated={() => {
          rated.current = true;
        }}
      />
    </>
  );
}
