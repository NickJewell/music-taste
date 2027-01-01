"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Stars } from "@/components/stars";
import { DEFAULT_LOOK, isLook, LOOK_KEY, LOOKS, type Look } from "@/lib/look";

const CHANGED = "lookchange";

function currentLook(): Look {
  const look = document.documentElement.dataset.look;
  return isLook(look) ? look : DEFAULT_LOOK;
}

function apply(look: Look) {
  document.documentElement.dataset.look = look;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", LOOKS[look].ground);
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

function remember(look: Look) {
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    // Private browsing can refuse storage. The look still changes until the app is closed.
  }
}

/** When a look was last picked here, and how many picks are still being saved. */
let pickedAt = 0;
let saving = 0;
let queue = Promise.resolve();

/** Saves to the account, one pick at a time so the last one sticks. Says whether it worked. */
function save(look: Look): Promise<boolean> {
  saving++;
  pickedAt = Date.now();
  const sent = queue.then(async () => {
    const response = await fetch("/api/look", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ look }),
    }).catch(() => null);
    return response?.ok ?? false;
  });
  queue = sent.then(() => {
    saving--;
  });
  return sent;
}

/** Follows the look saved to the account, unless one was picked here since we asked for it. */
export function matchAccount(look: unknown, askedAt: number) {
  if (saving || pickedAt >= askedAt) return;
  if (isLook(look)) {
    if (look !== currentLook()) apply(look);
    remember(look);
    return;
  }
  // Nothing saved yet, so start with what this device already uses.
  try {
    const mine = localStorage.getItem(LOOK_KEY);
    if (isLook(mine)) void save(mine);
  } catch {}
}

/** Colours the browser's own bar to match, and follows a change made in another tab. */
export function LookSync() {
  useEffect(() => {
    apply(currentLook());
    const follow = (e: StorageEvent) => {
      if (e.key === LOOK_KEY) apply(isLook(e.newValue) ? e.newValue : DEFAULT_LOOK);
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);
  return null;
}

export function LookPicker() {
  const look = useSyncExternalStore(subscribe, currentLook, () => null);

  const [failed, setFailed] = useState(false);

  async function choose(next: Look) {
    apply(next);
    remember(next);
    setFailed(!(await save(next)));
  }

  return (
    <fieldset disabled={look === null}>
      <legend className="sr-only">Style</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {(Object.keys(LOOKS) as Look[]).map((key) => (
          // Each card wears its own look, whichever one the app is in.
          <label
            key={key}
            data-look={key}
            className="relative block cursor-pointer bg-background p-4 text-foreground has-checked:outline-4 has-checked:outline-offset-2 has-focus-visible:underline"
            style={{
              borderRadius: key === "late" ? "1.25rem" : 0,
              border: "1px solid var(--off)",
              outlineColor: "var(--picked)",
              fontFamily: "var(--body-font)",
            }}
          >
            <input
              type="radio"
              name="look"
              value={key}
              checked={look === key}
              onChange={() => void choose(key)}
              className="sr-only"
            />
            <span className="flex items-baseline justify-between gap-2">
              <span
                className="text-2xl leading-none"
                style={{ fontFamily: "var(--display-font)", fontWeight: "var(--display-weight)" }}
              >
                {LOOKS[key].name}
              </span>
              {look === key && <span style={{ fontSize: "0.875rem", fontWeight: 700 }}>On</span>}
            </span>
            <span className="mt-2 block text-muted" style={{ fontSize: "0.9375rem", lineHeight: 1.35 }}>
              {LOOKS[key].blurb}
            </span>
            <span aria-hidden className="mt-3 flex items-center gap-3">
              <Stars value={4} className="h-5 w-25" />
              <span
                className="bg-accent text-background"
                style={{
                  borderRadius: key === "late" ? 99 : 0,
                  padding: "0.35rem 0.9rem",
                  fontSize: "0.875rem",
                  fontWeight: 700,
                }}
              >
                Pick A
              </span>
            </span>
          </label>
        ))}
      </div>
      {failed && (
        <p role="alert" className="mt-3 text-sm">
          That&apos;s changed here, but it wasn&apos;t saved to your account. Pick it again to retry.
        </p>
      )}
    </fieldset>
  );
}
