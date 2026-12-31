import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GenreBrowser } from "@/components/genre-browser";
import { PageHead } from "@/components/page-head";
import { allRows } from "@/lib/all-rows";
import { artwork, genreName } from "@/lib/format";
import { getGenreTree } from "@/lib/genres";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Genres" };

type Tag = { track_id: string; genre_id: number; is_primary: boolean; strength: "core" | "related" };

async function Genres() {
  const { supabase } = await getViewer();
  const [tree, tags, tracks] = await Promise.all([
    getGenreTree(supabase),
    allRows<Tag>("genre tags", (from, to) =>
      supabase
        .from("track_genres")
        .select("track_id, genre_id, is_primary, strength", { count: "exact" })
        .order("track_id")
        .order("genre_id")
        .range(from, to),
    ),
    allRows<{ id: string; artwork_url: string | null }>("sleeves", (from, to) =>
      supabase.from("tracks").select("id, artwork_url", { count: "exact" }).order("id").range(from, to),
    ),
  ]);

  // A song counts once towards each of its genres and everything above them.
  // Only core tags make it one of the genre's songs. Looser ones are kept apart.
  const songs = new Map<number, Set<string>>();
  const related = new Map<number, Set<string>>();
  for (const tag of tags) {
    const group = tag.strength === "core" ? songs : related;
    const lineage = [tag.genre_id, ...tree.parents(tag.genre_id).map((g) => g.id)];
    for (const id of lineage) {
      if (!group.has(id)) group.set(id, new Set());
      group.get(id)!.add(tag.track_id);
    }
  }
  const size = (id: number) => songs.get(id)?.size ?? 0;
  const found = tree.genres
    .filter((g) => songs.has(g.id) || related.has(g.id))
    .sort((a, b) => size(b.id) - size(a.id) || a.name.localeCompare(b.name, "en"));

  // Four sleeves each, from songs where the genre is the main one if possible. Smaller
  // genres choose first, and no sleeve is used twice while there are others left.
  const sleeve = new Map(tracks.map((t) => [t.id, t.artwork_url]));
  const used = new Set<string>();
  const covers = new Map<number, string[]>();
  const top = found.filter((g) => g.parent_id === null && size(g.id) > 0);
  for (const genre of top.toReversed()) {
    const family = tree.family(genre.id);
    const main = tags.filter((t) => t.is_primary && family.has(t.genre_id)).map((t) => t.track_id);
    const urls = new Set(
      [...main, ...songs.get(genre.id)!].flatMap((id) => sleeve.get(id) ?? []),
    );
    const fresh = [...urls].filter((url) => !used.has(url));
    const four = [...new Set([...fresh, ...urls])].slice(0, 4);
    four.forEach((url) => used.add(url));
    covers.set(genre.id, four);
  }

  return (
    <GenreBrowser
      genres={found.map((g) => ({
        id: g.id,
        name: g.name,
        parent: tree.parents(g.id).at(-1)?.name ?? null,
        songs: size(g.id),
        related: related.get(g.id)?.size ?? 0,
      }))}
    >
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3">
        {top.map((g) => (
          <li key={g.id}>
            <Link href={`/genres/${g.id}`} className="block">
              <span className="grid aspect-square grid-cols-2 overflow-hidden rounded-2xl bg-panel">
                {covers.get(g.id)!.map((url) => (
                  // Apple already serves these sized, so skip Vercel's image optimizer.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={url}
                    src={artwork(url, 200)}
                    alt=""
                    width={200}
                    height={200}
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                ))}
              </span>
              <span className="display mt-2 block text-lg leading-tight font-extrabold">{genreName(g.name)}</span>
              <span className="block text-sm text-muted">
                {size(g.id)} {size(g.id) === 1 ? "song" : "songs"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </GenreBrowser>
  );
}

export default function GenresPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="Genres" />
      <Suspense fallback={<p>Loading genres…</p>}>
        <Genres />
      </Suspense>
    </main>
  );
}
