"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  ["/play", "Battle"],
  ["/for-you", "For you"],
  ["/dive", "Dive"],
  ["/explore", "Map"],
  ["/", "Songs"],
  ["/genres", "Genres"],
  ["/rankings", "Ranking"],
] as const;

function Links({ path }: { path: string | null }) {
  return (
    <ul className="mx-auto grid w-full max-w-2xl grid-cols-7">
      {LINKS.map(([href, label]) => {
        const here =
          path === href || !!path?.startsWith(href === "/" ? "/songs/" : `${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={path === href ? "page" : undefined}
              className={`flex min-h-15 items-center justify-center text-[clamp(0.6875rem,3.1vw,0.875rem)] font-bold ${here ? "text-accent shadow-[inset_0_3px_0_var(--accent)]" : "text-muted"}`}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function CurrentLinks() {
  return <Links path={usePathname()} />;
}

/** Tabs along the bottom on phones, where thumbs are, and along the top on wider screens. */
export function SiteNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 bg-panel pb-[env(safe-area-inset-bottom)] sm:sticky sm:top-0 sm:bottom-auto sm:pb-0"
    >
      <Suspense fallback={<Links path={null} />}>
        <CurrentLinks />
      </Suspense>
    </nav>
  );
}
