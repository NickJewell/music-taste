/** Ways to play the whole song elsewhere. Plain links, which open the app on a phone. */
export function SongLinks({ artist, title, appleId }: { artist: string; title: string; appleId: string }) {
  const search = encodeURIComponent(`${artist} ${title}`);
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {[
        ["Spotify", `https://open.spotify.com/search/${search}`],
        ["Apple Music", `https://music.apple.com/gb/song/${appleId}`],
        ["YouTube Music", `https://music.youtube.com/search?q=${search}`],
      ].map(([name, href]) => (
        <li key={name}>
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="chip flex min-h-11 items-center rounded-full border border-muted px-4 text-sm font-bold"
          >
            {name}
          </a>
        </li>
      ))}
    </ul>
  );
}
