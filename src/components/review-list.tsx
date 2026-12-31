"use client";

import { useRef, useState } from "react";

export type ReviewTrack = {
  id: string;
  artist: string;
  title: string;
  album: string | null;
  artwork_url: string | null;
  preview_url: string;
  scene_family: string | null;
  scene_lineage: string | null;
  axes: Record<string, number | null>;
  tasting_notes: { pitch: string; listen_for: string; palette: string[] };
  overview: string | null;
  overview_sources: string[];
  track_genres: {
    is_primary: boolean;
    strength: "core" | "related";
    genres: { name: string };
  }[];
};

const AXES = [
  ["production_warmth", "Warmth"],
  ["arrangement_density", "Density"],
  ["harmonic_complexity", "Harmony"],
  ["rhythmic_drive", "Drive"],
  ["vocal_intimacy", "Intimacy"],
  ["emotional_valence", "Mood"],
  ["lyrical_irony", "Irony"],
  ["dynamic_contrast", "Dynamics"],
] as const;

// Overviews mark album and film titles with *asterisks*.
function withItalics(text: string) {
  return text
    .split(/\*([^*]+)\*/)
    .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

function sourceName(url: string) {
  const { hostname, pathname } = new URL(url);
  const site = hostname.replace(/^www\./, "");
  return site === "en.wikipedia.org"
    ? `Wikipedia: ${decodeURIComponent(pathname.replace("/wiki/", "")).replaceAll("_", " ")}`
    : site;
}

function Genres({ tags }: { tags: ReviewTrack["track_genres"] }) {
  const names = (strength: "core" | "related") =>
    tags
      .filter((t) => t.strength === strength)
      .sort(
        (a, b) =>
          Number(b.is_primary) - Number(a.is_primary) ||
          a.genres.name.localeCompare(b.genres.name),
      );
  const core = names("core");
  const related = names("related");

  return (
    <div className="mt-3 space-y-2 text-sm">
      {core.length > 0 && (
        <ul aria-label="Core genres" className="flex flex-wrap gap-2">
          {core.map((t) => (
            <li
              key={t.genres.name}
              className={`rounded-full border px-3 py-1 ${t.is_primary ? "bg-foreground text-background" : ""}`}
            >
              {t.genres.name}
              {t.is_primary && <span className="sr-only"> (main genre)</span>}
            </li>
          ))}
        </ul>
      )}
      {related.length > 0 && (
        <p className="opacity-70">
          Related: {related.map((t) => t.genres.name).join(", ")}
        </p>
      )}
    </div>
  );
}

export function ReviewList({ tracks }: { tracks: ReviewTrack[] }) {
  const [family, setFamily] = useState("all");
  const playing = useRef<HTMLAudioElement | null>(null);
  const families = ["all", ...new Set(tracks.flatMap((t) => t.scene_family ?? []))];
  const shown = tracks.filter((t) => family === "all" || t.scene_family === family);

  // Only one preview plays at a time.
  function onPlay(audio: HTMLAudioElement) {
    if (playing.current !== audio) playing.current?.pause();
    playing.current = audio;
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2">
        {families.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={family === f}
            onClick={() => {
              playing.current?.pause();
              setFamily(f);
            }}
            className="min-h-11 rounded-full border px-4 text-sm capitalize aria-pressed:bg-foreground aria-pressed:text-background"
          >
            {f}
          </button>
        ))}
      </div>

      <ul className="space-y-10">
        {shown.map((t) => (
          <li key={t.id}>
            <div className="flex items-center gap-4">
              {t.artwork_url && (
                // Apple already serves these sized, so skip Vercel's image optimizer.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={t.artwork_url}
                  alt=""
                  width={80}
                  height={80}
                  loading="lazy"
                  className="h-20 w-20 rounded"
                />
              )}
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">{t.title}</h2>
                <p className="text-sm">{t.artist}</p>
                <p className="text-sm opacity-70">{t.scene_lineage}</p>
              </div>
            </div>
            <audio
              controls
              preload="none"
              src={t.preview_url}
              onPlay={(e) => onPlay(e.currentTarget)}
              className="mt-3 w-full"
              aria-label={`Preview of ${t.title} by ${t.artist}`}
            />
            <Genres tags={t.track_genres} />
            {t.overview && (
              <p className="mt-4 leading-relaxed">{withItalics(t.overview)}</p>
            )}
            {t.overview_sources.length > 0 && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer py-2 opacity-70">Sources</summary>
                <ul className="space-y-2">
                  {t.overview_sources.map((url) => (
                    <li key={url}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="break-words underline"
                      >
                        {sourceName(url)}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <p className="mt-4 text-sm">{t.tasting_notes.pitch}</p>
            <p className="mt-2 text-sm">
              <strong>Listen for:</strong> {withItalics(t.tasting_notes.listen_for)}
            </p>
            <p className="mt-2 text-sm opacity-70">
              {t.tasting_notes.palette.join(" · ")}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
              {AXES.map(([key, label]) => (
                <div key={key} className="flex justify-between">
                  <dt className="opacity-70">{label}</dt>
                  <dd className="font-medium">{t.axes[key] ?? "–"}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
