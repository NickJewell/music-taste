import Link from "next/link";
import { PlayCircle } from "@/components/preview-player";
import { Traits } from "@/components/scores";
import type { Scores } from "@/lib/axes";
import { artwork } from "@/lib/format";

export type ThreadSong = {
  id: string;
  artist: string;
  title: string;
  artwork_url: string | null;
  preview_url: string;
  scene_family: string | null;
  axes: Partial<Scores> | null;
};

/** A song reached from another, on the coral line that joins them, with why it follows. */
export function Thread({
  link,
  last,
  children,
}: {
  link: { song: ThreadSong; reason: string };
  last: boolean;
  children?: React.ReactNode;
}) {
  const { song, reason } = link;
  return (
    <li className="thread grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3">
      <div aria-hidden className="rail relative">
        <div className={`absolute top-0 left-2 w-[3px] bg-accent ${last ? "h-16" : "h-full"}`} />
        <div className="absolute top-14 left-[1px] size-[17px] rounded-full bg-accent" />
      </div>
      <div className="card mt-3.5 mb-1.5 grid min-w-0 grid-cols-[6.75rem_minmax(0,1fr)] overflow-hidden rounded-2xl bg-panel">
        <div className="relative min-h-28">
          {song.artwork_url && (
            // Apple already serves these sized, so skip Vercel's image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artwork(song.artwork_url, 300)}
              alt=""
              width={300}
              height={300}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <PlayCircle track={song} className="absolute right-2 bottom-2 size-11" />
        </div>
        <div className="p-3.5">
          <h3 className="text-lg leading-tight font-extrabold">
            <Link href={`/songs/${song.id}`} className="-my-2.5 block py-2.5 break-words hover:text-accent">
              {song.title}
            </Link>
          </h3>
          <p className="mb-1.5 text-sm text-muted">{song.artist}</p>
          <p className="note text-sm leading-snug">{reason}</p>
          <Traits scores={song.axes} className="mt-2" />
        </div>
        {children && <div className="card-pad col-span-2 px-3 py-2">{children}</div>}
      </div>
    </li>
  );
}
