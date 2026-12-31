"use client";

import { useMemo, useState } from "react";
import { SongDrawer } from "@/components/song-drawer";
import { AXES, axis, type AxisKey } from "@/lib/axes";
import { artwork } from "@/lib/format";
import { cluster, isLiked, nearest, spots, type MapSong, type Spot } from "@/lib/taste-map";

export type Escape = { id: string; reason: string };

function AxisMenu({
  label,
  value,
  other,
  onChange,
}: {
  label: string;
  value: AxisKey;
  other: AxisKey;
  onChange: (key: AxisKey) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as AxisKey)}
        className="menu min-h-11 w-full rounded-full border-r-16 border-transparent bg-panel pl-4 text-base font-bold"
      >
        {AXES.map((a) => (
          <option key={a.key} value={a.key} disabled={a.key === other}>
            {a.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Every song by any two of its scores. Songs with the same two scores share a spot. */
export function TasteMap({
  songs: loaded,
  escapes,
  canRate,
}: {
  songs: MapSong[];
  escapes: Escape[];
  canRate: boolean;
}) {
  const [x, setX] = useState<AxisKey>("production_warmth");
  const [y, setY] = useState<AxisKey>("harmonic_complexity");
  const [mineOnly, setMineOnly] = useState(false);
  const [open, setOpen] = useState<{ songs: MapSong[]; where: string } | null>(null);
  const [rated, setRated] = useState<Record<string, number | null>>({});

  const songs = useMemo(
    () => loaded.map((s) => (s.id in rated ? { ...s, stars: rated[s.id] } : s)),
    [loaded, rated],
  );
  const hasMine = loaded.some((s) => s.mine !== null);
  const first = useMemo(() => escapes.map((e) => e.id), [escapes]);
  const all = useMemo(
    () => spots(mineOnly ? songs.filter((s) => s.mine !== null) : songs, x, y, first),
    [songs, mineOnly, x, y, first],
  );
  const taste = useMemo(() => cluster(songs, x, y), [songs, x, y]);
  const reasons = Object.fromEntries(escapes.map((e) => [e.id, e.reason]));
  const most = Math.max(...all.map((s) => s.songs.length));

  const place = (s: Spot) => `${axis(x).name} ${s.x}, ${axis(y).name.toLowerCase()} ${s.y}`;
  const show = (s: Spot) =>
    setOpen({
      songs: s.songs,
      where: `${s.songs.length === 1 ? "1 song" : `${s.songs.length} songs`} at ${place(s)}`,
    });

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <AxisMenu label="Left to right" value={x} other={y} onChange={setX} />
        <AxisMenu label="Bottom to top" value={y} other={x} onChange={setY} />
      </div>
      {hasMine && (
        <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={mineOnly}
            onChange={(e) => setMineOnly(e.target.checked)}
            className="size-5 accent-accent"
          />
          Only songs I&apos;ve rated or battled
        </label>
      )}

      <p aria-hidden className="mt-2 text-sm font-bold">
        ↑ {axis(y).high}
      </p>
      {/* A tap between spots opens the closest one, so small spots are easy to hit. */}
      <div
        className="taste-map relative -mx-4 mt-1 aspect-square overflow-hidden bg-panel sm:mx-0"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          const box = e.currentTarget.getBoundingClientRect();
          const near = nearest(
            all,
            ((e.clientX - box.left) / box.width) * 10 + 0.5,
            10.5 - ((e.clientY - box.top) / box.height) * 10,
          );
          if (near) show(near);
        }}
      >
        <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-off" />
        <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-off" />
        {taste && (
          <div
            aria-hidden
            className="absolute -translate-x-1/2 translate-y-1/2"
            style={{
              left: `${(taste.x.middle - 0.5) * 10}%`,
              bottom: `${(taste.y.middle - 0.5) * 10}%`,
              width: `${taste.x.spread * 40}%`,
              height: `${taste.y.spread * 40}%`,
              background: "radial-gradient(closest-side, var(--accent), transparent)",
              opacity: 0.45,
            }}
          />
        )}
        <ul>
          {all.map((s) => {
            const star = escapes.findIndex((e) => e.id === s.songs[0].id);
            const size = 46 + 50 * Math.sqrt(s.songs.length / most);
            return (
              <li
                key={`${s.x},${s.y}`}
                className="absolute size-1/10"
                style={{ left: `${(s.x - 1) * 10}%`, bottom: `${(s.y - 1) * 10}%`, zIndex: star >= 0 ? 1 : undefined }}
              >
                <button
                  type="button"
                  onClick={() => show(s)}
                  aria-label={`${place(s)}: ${s.songs.length === 1 ? "1 song" : `${s.songs.length} songs`}${s.liked ? `, ${s.liked} you like` : ""}${star >= 0 ? ", with a song to try" : ""}`}
                  className="grid size-full place-items-center"
                >
                  <span className="relative block" style={{ width: `${star >= 0 ? 96 : size}%` }}>
                    {s.songs[0].artwork_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={artwork(s.songs[0].artwork_url, 100)}
                        alt=""
                        width={100}
                        height={100}
                        className={`aspect-square w-full rounded-full ${s.liked ? "outline-2 outline-accent" : star >= 0 ? "" : "opacity-55"} ${star >= 0 ? "outline-3 outline-foreground" : ""}`}
                      />
                    )}
                    {star >= 0 && (
                      <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-foreground text-xs font-bold text-background">
                        {star + 1}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p aria-hidden className="mt-1 flex justify-between gap-4 text-sm font-bold">
        <span>
          {axis(x).low}, {axis(y).low.toLowerCase()}
        </span>
        <span>{axis(x).high} →</span>
      </p>
      <p className="mt-2 text-sm text-muted">
        Bigger spots hold more songs.
        {songs.some(isLiked) && " Ringed ones include songs you like, and the glow is where most of them sit."}
      </p>

      {escapes.length > 0 && (
        <section className="ruled mt-8">
          <h2 className="text-2xl leading-tight font-extrabold">Escape the bubble</h2>
          <ol className="blocks flush mt-3 space-y-2">
            {escapes.map((e, i) => {
              const song = songs.find((s) => s.id === e.id)!;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setOpen({ songs: [song], where: `Song ${i + 1} on the map` })}
                    className="card flex w-full items-center gap-3 rounded-2xl bg-panel p-3 text-left"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-sm font-bold text-background">
                      {i + 1}
                    </span>
                    {song.artwork_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={artwork(song.artwork_url, 200)}
                        alt=""
                        width={72}
                        height={72}
                        loading="lazy"
                        className="size-18 shrink-0 rounded-xl"
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block leading-tight font-extrabold break-words">{song.title}</span>
                      <span className="block text-sm text-muted">{song.artist}</span>
                      <span className="note mt-1 block text-sm leading-snug">{e.reason}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {open && (
        <SongDrawer
          songs={open.songs.map((s) => songs.find((x) => x.id === s.id) ?? s)}
          where={open.where}
          reasons={reasons}
          canRate={canRate}
          onRated={(id, stars) => setRated((r) => ({ ...r, [id]: stars }))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
