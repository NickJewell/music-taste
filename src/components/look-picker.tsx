"use client";

import { useEffect, useSyncExternalStore } from "react";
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

  function choose(next: Look) {
    apply(next);
    try {
      localStorage.setItem(LOOK_KEY, next);
    } catch {
      // Private browsing can refuse storage. The look still changes until the app is closed.
    }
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
              onChange={() => choose(key)}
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
    </fieldset>
  );
}
