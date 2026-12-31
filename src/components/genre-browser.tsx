"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { genreName, plain } from "@/lib/format";

export type FoundGenre = { id: number; name: string; parent: string | null; songs: number; related: number };

const MOST = 40;

/** Searches every genre. Shows `children` until something is typed. */
export function GenreBrowser({ genres, children }: { genres: FoundGenre[]; children: ReactNode }) {
  const [query, setQuery] = useState("");
  const wanted = plain(query.trim());
  const matches = wanted
    ? genres
        .filter((g) => plain(g.name).includes(wanted))
        // Names that begin with the search come first. The rest stay biggest first.
        .sort(
          (a, b) =>
            Number(plain(b.name).startsWith(wanted)) - Number(plain(a.name).startsWith(wanted)),
        )
    : [];

  return (
    <>
      <label htmlFor="genre-search" className="sr-only">
        Find a genre
      </label>
      <input
        id="genre-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a genre"
        className="min-h-12 w-full rounded-full bg-panel px-5 text-base placeholder:text-muted"
      />
      <p role="status" className="my-3 text-sm text-muted">
        {wanted
          ? `${matches.length} ${matches.length === 1 ? "genre" : "genres"} found`
          : `${genres.length} genres with songs`}
      </p>
      {wanted ? (
        <ul className="space-y-2">
          {matches.slice(0, MOST).map((g) => (
            <li key={g.id}>
              <Link
                href={`/genres/${g.id}`}
                className="chip flex min-h-14 items-center justify-between gap-4 rounded-2xl bg-panel px-4 py-2"
              >
                <span className="min-w-0">
                  <span className="display block leading-tight font-bold break-words">{genreName(g.name)}</span>
                  {g.parent && <span className="block text-sm text-muted">in {genreName(g.parent)}</span>}
                </span>
                <span className="shrink-0 text-sm text-muted">
                  {g.songs === 0
                    ? `${g.related} related`
                    : `${g.songs} ${g.songs === 1 ? "song" : "songs"}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        children
      )}
    </>
  );
}
