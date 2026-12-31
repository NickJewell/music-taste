import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PageHead } from "@/components/page-head";
import { TasteMap } from "@/components/taste-map";
import { allRows } from "@/lib/all-rows";
import { AXES, type Scores } from "@/lib/axes";
import { getRecommendations } from "@/lib/recommendations";
import type { MapSong } from "@/lib/taste-map";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Taste map" };

const ESCAPES = 3;

/** Which way the viewer's battles lean on each score, strongest first. */
function Leanings({ weights, battles }: { weights: Partial<Scores>; battles: number }) {
  const lean = AXES.map((a) => ({ ...a, weight: Number(weights[a.key] ?? 0) }))
    .filter((a) => Math.abs(a.weight) >= 0.01)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  if (!battles || !lean.length) return null;
  const most = Math.abs(lean[0].weight);
  return (
    <section className="ruled mt-8">
      <h2 className="text-2xl leading-tight font-extrabold">What your battles say</h2>
      <p className="mt-1 text-sm text-muted">
        Which way you lean after {battles === 1 ? "1 battle" : `${battles} battles`}, strongest first.
      </p>
      <ul className="mt-3 space-y-3 text-sm">
        {lean.map((a) => (
          <li key={a.key}>
            <p className="flex justify-between gap-4">
              <span className={a.weight < 0 ? "font-bold" : "text-muted"}>
                {a.low}
                {a.weight < 0 && <span className="sr-only"> (your side)</span>}
              </span>
              <span className={a.weight > 0 ? "font-bold" : "text-muted"}>
                {a.high}
                {a.weight > 0 && <span className="sr-only"> (your side)</span>}
              </span>
            </p>
            <div aria-hidden className="relative mt-1 h-2 rounded-full bg-off">
              <div
                className="absolute inset-y-0 rounded-full bg-accent"
                style={{
                  width: `${(Math.abs(a.weight) / most) * 50}%`,
                  [a.weight > 0 ? "left" : "right"]: "50%",
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Explore() {
  const { supabase, userId } = await getViewer();
  const [tracks, mine, list, profile] = await Promise.all([
    allRows<Omit<MapSong, "elo" | "stars" | "mine"> & { global_elo: number }>("the map", (from, to) =>
      supabase
        .from("tracks")
        .select("id, title, artist, artwork_url, preview_url, axes, global_elo", { count: "exact" })
        .order("id")
        .range(from, to),
    ),
    userId
      ? allRows<{ track_id: string; stars: number | null; score: number }>("your ranking", (from, to) =>
          supabase
            .from("personal_rankings")
            .select("track_id, stars, score", { count: "exact" })
            .eq("user_id", userId)
            .order("track_id")
            .range(from, to),
        ).catch((error) => {
          console.error(error);
          return null;
        })
      : [],
    userId
      ? getRecommendations(supabase, userId).catch((error) => {
          console.error(error);
          return null;
        })
      : null,
    userId
      ? supabase.from("user_profiles").select("taste_weights, matchups_completed").eq("id", userId).maybeSingle()
      : null,
  ]);
  if (profile?.error) console.error("Loading taste weights failed:", profile.error);

  const ranked = new Map((mine ?? []).map((r) => [r.track_id, r]));
  const songs = tracks
    // A song with a blank score has no place on the map.
    .filter((t) => AXES.every((a) => typeof t.axes[a.key] === "number"))
    .map(({ global_elo, ...t }): MapSong => {
      const r = ranked.get(t.id);
      return { ...t, elo: global_elo, stars: r?.stars == null ? null : Number(r.stars), mine: r ? Number(r.score) : null };
    });
  if (!songs.length) return <p>No songs to show yet.</p>;

  const here = new Set(songs.map((s) => s.id));
  const escapes = (list?.list?.recommendations ?? [])
    .filter((r) => r.source === "bridge" && r.reason && here.has(r.track.id))
    .slice(0, ESCAPES)
    .map((r) => ({ id: r.track.id, reason: `From ${r.because.title}: ${r.reason}` }));

  return (
    <>
      {!userId && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>Sign in to see where your own taste sits.</p>
          <GoogleSignIn />
        </div>
      )}
      <TasteMap songs={songs} escapes={escapes} canRate={userId !== null && mine !== null} />
      {profile?.data && (
        <Leanings weights={profile.data.taste_weights ?? {}} battles={profile.data.matchups_completed ?? 0} />
      )}
    </>
  );
}

export default function ExplorePage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="Taste map" />
      <Suspense fallback={<p>Loading the map…</p>}>
        <Explore />
      </Suspense>
    </main>
  );
}
