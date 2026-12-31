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
            <p className="mt-3">{t.tasting_notes.pitch}</p>
            <p className="mt-2 text-sm">
              <strong>Listen for:</strong> {t.tasting_notes.listen_for}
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
