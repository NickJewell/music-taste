"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { matchAccount } from "@/components/look-picker";

const GAP = 90_000;

/** Tells the server someone is here: on opening the app, moving around it, or coming back to it. */
export function VisitTracker() {
  const path = usePathname();
  const last = useRef(0);

  useEffect(() => {
    const note = () => {
      if (document.hidden || Date.now() - last.current < GAP) return;
      const asked = Date.now();
      last.current = asked;
      fetch("/api/visit", { method: "POST" })
        .then(async (response) => {
          if (!response.ok) last.current = 0;
          else if (response.status === 200) matchAccount((await response.json()).look, asked);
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
