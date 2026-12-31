"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";

type Playable = { id: string; title: string; preview_url: string };
type Status = "idle" | "loading" | "playing" | "paused" | "failed";
type Player = {
  trackId: string | null;
  status: Status;
  progress: number;
  /** Seconds of each song actually played, so skipping ahead doesn't count. */
  heard: Record<string, number>;
  toggle: (track: Playable) => void;
  stop: () => void;
};

const PlayerContext = createContext<Player | null>(null);

export function usePreview() {
  const player = use(PlayerContext);
  if (!player) throw new Error("usePreview needs a PreviewProvider");
  return player;
}

/** One audio element for the whole app, so only one preview can ever play. */
export function PreviewProvider({ children }: { children: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const current = useRef<string | null>(null);
  const refreshed = useRef(new Map<string, string>());
  const lastTime = useRef(0);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState(0);
  const [heard, setHeard] = useState<Record<string, number>>({});

  const stop = useCallback(() => {
    current.current = null;
    audio.current?.pause();
    setTrackId(null);
    setStatus("idle");
    setProgress(0);
  }, []);

  const toggle = useCallback((track: Playable) => {
    // Created and started inside the tap, because Safari blocks sound otherwise.
    const player = (audio.current ??= new Audio());
    const isCurrent = () => current.current === track.id;

    const start = () =>
      player.play().catch((error: unknown) => {
        // Switching songs interrupts the last play(). That isn't a failure.
        if (!isCurrent() || (error instanceof DOMException && error.name === "AbortError")) return;
        if (error instanceof DOMException && error.name === "NotAllowedError") setStatus("paused");
      });

    if (isCurrent() && player.src && !player.error) {
      if (player.paused) void start();
      else player.pause();
      return;
    }

    current.current = track.id;
    lastTime.current = 0;
    setTrackId(track.id);
    setStatus("loading");
    setProgress(0);

    player.onplaying = () => isCurrent() && setStatus("playing");
    player.onwaiting = () => isCurrent() && setStatus("loading");
    player.onpause = () => isCurrent() && setStatus("paused");
    player.onended = () => {
      if (!isCurrent()) return;
      lastTime.current = 0;
      setStatus("paused");
      setProgress(0);
    };
    player.ontimeupdate = () => {
      if (!isCurrent()) return;
      const step = player.currentTime - lastTime.current;
      lastTime.current = player.currentTime;
      if (player.duration) setProgress(player.currentTime / player.duration);
      if (step > 0 && step < 2) {
        setHeard((h) => ({ ...h, [track.id]: (h[track.id] ?? 0) + step }));
      }
    };
    player.onerror = async () => {
      if (!isCurrent()) return;
      if (refreshed.current.has(track.id)) return setStatus("failed");
      // The stored link may have expired, so ask for a new one once.
      setStatus("loading");
      const url = await fetch(`/api/preview?track=${track.id}`)
        .then((r) => r.json())
        .then((r: { url: string | null }) => r.url)
        .catch(() => null);
      if (!url) {
        if (isCurrent()) setStatus("failed");
        return;
      }
      refreshed.current.set(track.id, url);
      if (!isCurrent()) return;
      player.src = url;
      void start();
    };

    player.src = refreshed.current.get(track.id) ?? track.preview_url;
    void start();
  }, []);

  useEffect(() => () => audio.current?.pause(), []);

  const value = useMemo(
    () => ({ trackId, status, progress, heard, toggle, stop }),
    [trackId, status, progress, heard, toggle, stop],
  );
  return <PlayerContext value={value}>{children}</PlayerContext>;
}

export function PlayButton({ track, label }: { track: Playable; label?: string }) {
  const { trackId, status, progress, toggle } = usePreview();
  const mine = trackId === track.id ? status : "idle";
  const active = mine === "playing" || mine === "loading";
  const name = label ?? track.title;

  return (
    <div>
      <button
        type="button"
        onClick={() => toggle(track)}
        aria-label={`${active ? "Pause" : "Play"} preview of ${name}`}
        className="relative min-h-11 w-full overflow-hidden rounded-full border px-4 text-sm font-medium"
      >
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 bg-foreground/15"
          style={{ width: `${mine === "idle" ? 0 : progress * 100}%` }}
        />
        <span className="relative">
          {mine === "loading" ? "Loading…" : active ? "❚❚ Pause" : "▶ Play"}
        </span>
      </button>
      {mine === "failed" && (
        <p role="alert" className="mt-1 text-sm">
          No preview for this one right now.
        </p>
      )}
    </div>
  );
}

/** A round play button to sit on artwork, with a ring that fills as the preview plays. */
export function PlayCircle({
  track,
  label,
  coral = false,
  className,
}: {
  track: Playable;
  label?: string;
  /** For the one main play button on a page. */
  coral?: boolean;
  className: string;
}) {
  const { trackId, status, progress, toggle } = usePreview();
  const mine = trackId === track.id ? status : "idle";
  const active = mine === "playing" || mine === "loading";
  const filled = mine === "idle" ? 0 : progress * 360;

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => toggle(track)}
        aria-label={`${active ? "Pause" : "Play"} preview of ${label ?? track.title}`}
        className="play grid size-full place-items-center rounded-full p-[7%]"
        style={{
          background: `conic-gradient(${coral ? "var(--foreground)" : "var(--accent)"} ${filled}deg, ${mine !== "idle" ? "var(--off)" : coral ? "var(--accent)" : "var(--foreground)"} 0)`,
        }}
      >
        <span
          className={`grid size-full place-items-center rounded-full text-background ${coral ? "bg-accent" : "bg-foreground"} ${mine === "loading" ? "animate-pulse motion-reduce:animate-none" : ""}`}
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-[42%]" fill="currentColor">
            <path d={active ? "M5 4h5v16H5zM14 4h5v16h-5z" : "M6 3.5v17l14-8.5z"} />
          </svg>
        </span>
      </button>
      {mine === "failed" && (
        <p
          role="alert"
          className="absolute right-0 bottom-full mb-1 w-28 rounded-lg bg-background p-2 text-xs"
        >
          No preview right now.
        </p>
      )}
    </div>
  );
}

/** Stops the music when you leave a page that isn't otherwise a client component. */
export function StopOnLeave() {
  const { stop } = usePreview();
  useEffect(() => stop, [stop]);
  return null;
}
