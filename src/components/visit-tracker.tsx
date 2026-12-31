"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const GAP = 90_000;

/** Tells the server someone is here: on opening the app, moving around it, or coming back to it. */
export function VisitTracker() {
  const path = usePathname();
  const last = useRef(0);

  useEffect(() => {
    const note = () => {
      if (document.hidden || Date.now() - last.current < GAP) return;
      last.current = Date.now();
      fetch("/api/visit", { method: "POST" })
        .then((response) => {
          if (!response.ok) last.current = 0;
        })
        .catch(() => {
          last.current = 0;
        });
    };
    note();
    document.addEventListener("visibilitychange", note);
    return () => document.removeEventListener("visibilitychange", note);
  }, [path]);

  return null;
}
