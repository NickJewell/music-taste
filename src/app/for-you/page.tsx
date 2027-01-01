import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { PageHead } from "@/components/page-head";
import { PlayCircle, StopOnLeave } from "@/components/preview-player";
import { SavePlaylist } from "@/components/save-playlist";
import { Traits } from "@/components/scores";
import { StarRating } from "@/components/star-rating";
import { artwork, forYouName } from "@/lib/format";
import { getRecommendations, type Recommendation } from "@/lib/recommendations";
import { getMyStars, getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "For you" };

const WHY = {
  liked: "Because you rated this highly",
  winner: "Because this wins your battles",
  bridge: "A thread out of your usual genres, from",
};

function Pick({ pick, stars }: { pick: Recommendation; stars: Record<string, number> | null }) {
  const { track, because, source, reason } = pick;
  return (
    <li>
      <p className="sr-only">{WHY[source]}:</p>
      <Link href={`/songs/${because.id}`} className="flex min-h-12 items-center gap-3">
        {because.artwork_url && (
          // Apple already serves these sized, so skip Vercel's image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={artwork(because.artwork_url, 100)}
            alt=""
            width={48}
            height={48}
            loading="lazy"
            className="size-12 rounded-lg"
          />
        )}
        <span className="min-w-0 text-sm leading-snug">
          <span aria-hidden className="block text-muted">
            {WHY[source]}
          </span>
          <span className="block font-bold break-words">
            {because.title} by {because.artist}
          </span>
        </span>
      </Link>
      {/* The coral thread from the song they know to the new one. */}
      <div aria-hidden className="ml-[1.40625rem] h-5 w-[3px] bg-accent" />
      <div className="card overflow-hidden rounded-2xl bg-panel">
        <div className="grid grid-cols-[8.5rem_minmax(0,1fr)]">
          <div className="relative min-h-34">
            {track.artwork_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={artwork(track.artwork_url, 400)}
                alt=""
                width={400}
                height={400}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <PlayCircle track={track} className="absolute right-2 bottom-2 size-12" />
          </div>
          <div className="p-3.5">
            <h2 className="text-lg leading-tight font-extrabold">
              <Link href={`/songs/${track.id}`} className="-my-3 block py-3 break-words hover:text-accent">
                {track.title}
              </Link>
            </h2>
            <p className="text-sm text-muted">{track.artist}</p>
            <p className="note mt-1.5 text-sm leading-snug">{reason ?? track.tasting_notes?.pitch}</p>
            <Traits scores={track.axes} className="mt-2" />
          </div>
        </div>
        {stars && (
          <div className="card-pad px-3 py-1">
            <StarRating trackId={track.id} title={track.title} initial={stars[track.id] ?? null} />
          </div>
        )}
      </div>
    </li>
  );
}

async function Picks() {
  const viewer = await getViewer();
  if (!viewer.userId) {
    return (
      <div className="space-y-4">
        <p>Sign in to get 12 songs picked from what you rate and battle.</p>
        <GoogleSignIn />
      </div>
    );
  }

  const [result, stars] = await Promise.all([
    getRecommendations(viewer.supabase, viewer.userId).catch((error) => {
      console.error(error);
      return null;
    }),
    // Hide the stars if they didn't load, so a saved rating can't look blank.
    getMyStars(viewer).catch((error) => {
      console.error(error);
      return null;
    }),
  ]);
  if (!result) return <p role="alert">Couldn&apos;t load your songs right now.</p>;

  if (!result.list) {
    return result.votesNeeded > 0 ? (
      <div className="space-y-4">
        <p>
          Rate or battle {result.votesNeeded} more {result.votesNeeded === 1 ? "song" : "songs"} and
          your first 12 picks will be here.
        </p>
        <Link
          href="/play"
          className="inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-bold text-background"
        >
          Start a battle
        </Link>
      </div>
    ) : (
      <p>Nothing new to suggest just now. Rate a few more songs to open up some new directions.</p>
    );
  }

  const date = new Date(result.list.created_at).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return (
    <>
      <StopOnLeave />
      <p className="mb-6 text-sm text-muted">Picked on {date}. New songs arrive overnight.</p>
      <div className="-mt-3 mb-6 flex flex-wrap gap-2">
        <SavePlaylist
          name={forYouName(result.list.created_at)}
          trackIds={result.list.recommendations.map((r) => r.track.id)}
          label="Save as a playlist"
        />
        <Link href="/playlists/for-you" className="inline-flex min-h-11 items-center rounded-full border border-muted px-5 text-sm font-bold">
          Copy or export
        </Link>
      </div>
      <ol className="blocks space-y-8">
        {result.list.recommendations.map((pick) => (
          <Pick key={pick.track.id} pick={pick} stars={stars} />
        ))}
      </ol>
    </>
  );
}

export default function ForYouPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageHead title="For you" />
      <Suspense fallback={<p>Loading your songs…</p>}>
        <Picks />
      </Suspense>
    </main>
  );
}
