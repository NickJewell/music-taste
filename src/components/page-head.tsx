import Link from "next/link";

/** A page's title, with the ways into playlists and settings beside it. */
export function PageHead({ title }: { title: string }) {
  return (
    <header className="page-head mb-3 flex items-center justify-between gap-4">
      <h1 className="page-title text-2xl font-extrabold">{title}</h1>
      <div className="-mr-2.5 flex shrink-0">
        <Link href="/playlists" aria-label="Playlists" className="grid size-11 place-items-center text-muted">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 6h16M4 12h9M4 18h7" />
            <path d="M19 17.5V10l2.5 1" strokeLinejoin="round" />
            <circle cx="16.75" cy="17.5" r="2.25" />
          </svg>
        </Link>
        <Link href="/settings" aria-label="Settings" className="grid size-11 place-items-center text-muted">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
            <circle cx="16" cy="7" r="2.75" />
            <circle cx="8" cy="17" r="2.75" />
          </svg>
        </Link>
      </div>
    </header>
  );
}
