import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-2xl p-5">
      <h1 className="text-2xl font-extrabold">We don&apos;t have that one</h1>
      <p className="mt-2 text-muted">The page or song you were after isn&apos;t here.</p>
      <Link
        href="/"
        className="mt-5 inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-extrabold text-background"
      >
        Browse the songs
      </Link>
    </main>
  );
}
