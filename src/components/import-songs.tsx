"use client";

import { useRef, useState } from "react";
import { matchSongs, saveImports } from "@/app/admin/import/actions";
import type { Match } from "@/lib/import/match";
import { parseSongs } from "@/lib/import/parse";

type Row = Match & { failed?: boolean; pick: number; include: boolean };

const BATCH = 4;
const button =
  "min-h-11 rounded-full border px-5 text-sm font-medium disabled:opacity-40";

export function ImportSongs() {
  const [text, setText] = useState("");
  const [listName, setListName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const playing = useRef<HTMLAudioElement | null>(null);
  const busy = progress !== null;
  const chosen = rows.filter((r) => r.include && r.candidates[r.pick]);

  async function readFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
    setListName(file.name.replace(/\.\w+$/, ""));
  }

  async function findMatches() {
    setMessage(null);
    setRows([]);
    let songs;
    try {
      songs = parseSongs(text);
    } catch {
      return setMessage("That file couldn't be read.");
    }
    if (!songs.length)
      return setMessage("No songs found. Use a CSV, or one “Artist - Title” per line.");

    try {
      for (let i = 0; i < songs.length; i += BATCH) {
        setProgress(`Matching ${i + 1} of ${songs.length}…`);
        const found = await matchSongs(songs.slice(i, i + BATCH));
        if ("error" in found) return setMessage(found.error);
        setRows((old) => [
          ...old,
          ...found.map((m) => ({ ...m, pick: 0, include: m.confident })),
        ]);
      }
    } catch {
      setMessage("Matching stopped early. Please try again.");
    } finally {
      setProgress(null);
    }
  }

  async function save() {
    setMessage(null);
    setProgress("Saving…");
    try {
      const result = await saveImports(
        chosen.map((r) => r.candidates[r.pick]),
        listName,
      );
      if ("error" in result) return setMessage(result.error);
      setMessage(`${result.added} added, ${result.skipped} already in the app.`);
      setRows([]);
      setText("");
    } catch {
      setMessage("Couldn't save the songs. Please try again.");
    } finally {
      setProgress(null);
    }
  }

  const update = (i: number, change: Partial<Row>) =>
    setRows((old) => old.map((r, j) => (j === i ? { ...r, ...change } : r)));

  return (
    <>
      <label className="block text-sm font-medium" htmlFor="file">
        Playlist file (CSV or JSON)
      </label>
      <input
        id="file"
        type="file"
        accept=".csv,.json,.txt"
        disabled={busy}
        onChange={(e) => readFile(e.target.files?.[0])}
        className="mt-2 block w-full text-sm"
      />
      <label className="mt-4 block text-sm font-medium" htmlFor="songs">
        Or paste one “Artist - Title” per line
      </label>
      <textarea
        id="songs"
        rows={6}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        className="mt-2 w-full rounded border p-3 text-base"
      />
      <button
        type="button"
        onClick={findMatches}
        disabled={busy || !text.trim()}
        className={`${button} mt-3`}
      >
        Find matches
      </button>
      <p role="status" className="mt-3 min-h-6 text-sm">
        {progress ?? message}
      </p>

      {rows.length > 0 && (
        <>
          <p className="mt-4 text-sm opacity-70">
            Unticked songs need a check: play the preview or pick another version.
          </p>
          <ul className="mt-4 space-y-6">
            {rows.map((r, i) => {
              const c = r.candidates[r.pick];
              const name = `${r.input.artist}: ${r.input.title}`;
              return (
                <li key={`${name}-${i}`}>
                  <label className="flex items-start gap-3 font-medium">
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5"
                      checked={r.include}
                      disabled={!c || busy}
                      onChange={(e) => update(i, { include: e.target.checked })}
                    />
                    {name}
                  </label>
                  {c ? (
                    <div className="mt-2 pl-8">
                      <select
                        aria-label={`Version of ${name}`}
                        value={r.pick}
                        disabled={busy}
                        onChange={(e) => update(i, { pick: Number(e.target.value) })}
                        className="min-h-11 w-full rounded border bg-background px-2 text-base"
                      >
                        {r.candidates.map((o, j) => (
                          <option key={o.itunes_track_id} value={j}>
                            {o.title} · {o.artist} · {o.album} ({o.year})
                          </option>
                        ))}
                      </select>
                      <audio
                        controls
                        preload="none"
                        src={c.preview_url}
                        aria-label={`Preview of ${name}`}
                        className="mt-2 w-full"
                        onPlay={(e) => {
                          if (playing.current !== e.currentTarget) playing.current?.pause();
                          playing.current = e.currentTarget;
                        }}
                      />
                    </div>
                  ) : (
                    <p className="mt-1 pl-8 text-sm opacity-70">
                      {r.failed ? "iTunes didn't respond. Try this one again." : "Not found on iTunes."}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={save}
            disabled={busy || !chosen.length}
            className={`${button} mt-6`}
          >
            Add {chosen.length} {chosen.length === 1 ? "song" : "songs"}
          </button>
        </>
      )}
    </>
  );
}
