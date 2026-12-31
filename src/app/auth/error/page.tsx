import Link from "next/link";

export default function AuthError() {
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-extrabold">Sign-in didn&apos;t complete</h1>
      <p className="mt-2">Please go back and try again.</p>
      <Link href="/" className="mt-4 inline-block underline">
        Back to the app
      </Link>
    </main>
  );
}
