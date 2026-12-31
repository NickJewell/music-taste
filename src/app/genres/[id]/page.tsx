import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RankedSongs } from "@/components/ranked-songs";
import { SongList } from "@/components/song-list";
import { allRows } from "@/lib/all-rows";
import { genreName } from "@/lib/format";
import { getGenreTree } from "@/lib/genres";
import { getViewer } from "@/lib/viewer";

type Row = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  tasting_notes: { pitch?: string } | null;
  global_elo: number;
  global_battles: number;
  star_count: number;
  star_total: number;
  track_genres: { genre_id: number; strength: "core" | "related" }[];
};
type Mine = { track_id: string; stars: number | null; wins: number; losses: number; score: number };

const CHIPS = 6;
const isId = (id: string) => /^[1-9]\d{0,8}$/.test(id);

function Chips({ genres }: { genres: { id: number; name: string; songs: number }[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {genres.map((g) => (
        <li key={g.id}>
          <Link
            href={`/genres/${g.id}`}
            className="chip flex min-h-11 items-center gap-2 rounded-full border border-off px-4 text-sm font-bold"
          >
            {genreName(g.name)} <span className="font-normal text-muted">{g.songs}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function GenreSongs({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  if (!isId(raw)) notFound();
  const id = Number(raw);

  const { supabase, userId } = await getViewer();
  const tree = await getGenreTree(supabase);
  const genre = tree.byId.get(id);
  if (!genre) notFound();

  const [rows, mine] = await Promise.all([
    allRows<Row>("a genre's songs", (from, to) =>
      supabase
        .from("tracks")
        .select(
          "id, artist, title, artwork_url, preview_url, tasting_notes, global_elo, global_battles, star_count, star_total, track_genres!inner(genre_id, strength)",
          { count: "exact" },
        )
        .in("track_genres.genre_id", [...tree.family(id)])
        .order("id")
        .range(from, to)
        .returns<Row[]>(),
    ),
    userId
      ? allRows<Mine>("your ranking", (from, to) =>
          supabase
            .from("personal_rankings")
            .select("track_id, stars, wins, losses, score", { count: "exact" })
            .eq("user_id", userId)
            .order("track_id")
            .range(from, to),
        ).catch((error) => {
          // Hide the personal parts, so a saved rating can't look blank.
          console.error(error);
          return null;
        })
      : null,
  ]);

  const myVotes = new Map(mine?.map((m) => [m.track_id, m]));
  // A song belongs here if the genre, or one inside it, is one of its core genres.
  // Songs with only a looser tag are listed apart and not ranked.
  const isCore = (t: Row) => t.track_genres.some((g) => g.strength === "core");
  const toSong = (t: Row) => {
    const my = myVotes.get(t.id);
    return {
      id: t.id,
      artist: t.artist,
      title: t.title,
      artwork_url: t.artwork_url,
      preview_url: t.preview_url,
      pitch: t.tasting_notes?.pitch,
      stars: my?.stars == null ? null : Number(my.stars),
      mine: my ? { score: Number(my.score), wins: my.wins, losses: my.losses } : null,
      elo: Number(t.global_elo),
      battles: t.global_battles,
      starCount: t.star_count,
      starTotal: Number(t.star_total),
    };
  };
  const core = rows.filter(isCore);
  const songs = core.map(toSong);
  const related = rows
    .filter((t) => !isCore(t))
    .map(toSong)
    .sort((a, b) => a.artist.localeCompare(b.artist, "en") || a.title.localeCompare(b.title, "en"));

  const inside = tree
    .childrenOf(id)
    .map((g) => {
      const family = tree.family(g.id);
      const count = core.filter((t) =>
        t.track_genres.some((x) => x.strength === "core" && family.has(x.genre_id)),
      ).length;
      return { id: g.id, name: g.name, songs: count };
    })
    .filter((g) => g.songs > 0)
    .sort((a, b) => b.songs - a.songs || a.name.localeCompare(b.name, "en"));

  return (
    <>
      <nav aria-label="Genres above this one">
        <ol className="flex flex-wrap items-center gap-x-2 text-sm font-bold text-muted">
          {[{ id: null, name: "Genres" }, ...tree.parents(id)].map((g, i) => (
            <li key={g.id} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden>/</span>}
              <Link href={g.id === null ? "/genres" : `/genres/${g.id}`} className="flex min-h-11 items-center">
                {genreName(g.name)}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <h1 className="page-title text-4xl leading-none font-extrabold tracking-tight break-words">
        {genreName(genre.name)}
      </h1>

      {inside.length > 0 && (
        <section aria-label="Sub-genres" className="mt-4">
          <Chips genres={inside.slice(0, CHIPS)} />
          {inside.length > CHIPS && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-accent">
                {inside.length - CHIPS} more
              </summary>
              <Chips genres={inside.slice(CHIPS)} />
            </details>
          )}
        </section>
      )}

      <section aria-label="Songs" className="mt-6">
        {songs.length === 0 ? (
          <p>{related.length > 0 ? "No song has this as a core genre yet." : "No songs here yet."}</p>
        ) : (
          <RankedSongs songs={songs} personal={!userId ? "signed-out" : mine ? "loaded" : "failed"} />
        )}
      </section>

      {related.length > 0 && (
        <section aria-labelledby="also-related" className="ruled mt-10">
          <h2 id="also-related" className="text-2xl leading-tight font-extrabold">
            Also related
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {related.length === 1 ? "1 song has" : `${related.length} songs have`} a touch of this, but
            other genres at heart.
          </p>
          <SongList songs={related} canRate={mine !== null} search={false} />
        </section>
      )}
    </>
  );
}

export async function generateMetadata({ params }: PageProps<"/genres/[id]">): Promise<Metadata> {
  const { id } = await params;
  if (!isId(id)) return {};
  const { supabase } = await getViewer();
  const { data } = await supabase.from("genres").select("name").eq("id", Number(id)).maybeSingle();
  return data ? { title: genreName(data.name) } : {};
}

export default function GenrePage({ params }: PageProps<"/genres/[id]">) {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <Suspense fallback={<p>Loading the genre…</p>}>
        <GenreSongs params={params} />
      </Suspense>
    </main>
  );
}
