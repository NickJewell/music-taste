import Link from "next/link";

const LINKS = [
  ["/", "Songs"],
  ["/play", "Battle"],
  ["/rankings", "Your ranking"],
] as const;

export function SiteNav() {
  return (
    <nav aria-label="Main" className="border-b">
      <ul className="mx-auto flex w-full max-w-2xl gap-2 px-4 sm:px-6">
        {LINKS.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="flex min-h-11 items-center pr-4 text-sm font-medium">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
