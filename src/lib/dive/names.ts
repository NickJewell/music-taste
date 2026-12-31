// The same name and version rules as grow.py in the grow-catalogue skill. Change both together.

export const norm = (s: string) =>
  s
    .toLowerCase()
    .replaceAll("&", " and ")
    .replaceAll("ø", "o")
    .replaceAll("ß", "ss")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}_\s]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

/** The title without bracketed or dashed extras such as (Remastered) or - Single Version. */
export const bare = (title: string) =>
  norm(title.replace(/\s*[([][^)\]]*[)\]]/g, "").replace(/\s+[-–]\s+.*$/, "")) || norm(title);

export const lead = (artist: string) =>
  norm(artist.split(/\s+(?:feat\.?|ft\.?|featuring|with)\s+|,|\s+&\s+|\s+and\s+/i)[0]).replace(/^the /, "");

export const songKey = (artist: string, title: string) => `${lead(artist)}|${bare(title)}`;

const BAD_VERSION =
  /\blive\b|karaoke|tribute|re-?record|in the style of|made famous|cover version|instrumental version|\bdemo\b|remix|\bedit\b.*\bmix\b|sped up|slowed|acoustic version|alternate|rehearsal|outtake|workout|lullaby rendition|8-bit|piano version|taylor.s version|session/gi;
const OTHER_TAKE =
  /instrumental|en vivo|en directo|ao vivo|sing-?a-?long|revisited|alternat\w*|\btake \d+|work in progress|rough mix|early mix|a ?cap+ella|re-?edit|(?:exclusive|expanded) version|\bdub\b|extended|\bclub\b|\bunplugged\b|\bre-?work/gi;
const PLAIN_MIX =
  /^(?:original|single|album|mono|stereo|radio|special|us|u s|uk|7|inch|version|edit|mix|remaster(?:ed)?|\d{4} remaster(?:ed)?|\s)+$/;
/** Labels that don't change what you hear. */
const HARMLESS =
  /remaster|single version|album version|original|\bmono\b|stereo|\bfeat|\bft\b|featuring|\bwith\b|explicit/i;

const extrasOf = (name: string) => [
  ...[...name.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => m[1]),
  ...[...name.matchAll(/\s[-–]\s+(.*)$/g)].map((m) => m[1]),
];

/** True if Apple's names mark a different recording from the one asked for. */
export function wrongTake(name: string, album: string, asked: string) {
  const want = norm(asked);
  const unasked = (text: string, pattern: RegExp) =>
    [...text.matchAll(pattern)].some((m) => !want.includes(norm(m[0])));
  if (unasked(`${name} ${album}`, BAD_VERSION)) return true;
  return extrasOf(name).some(
    (x) =>
      !want.includes(norm(x)) &&
      (unasked(x, OTHER_TAKE) || (/\bmix\b/i.test(x) && !PLAIN_MIX.test(norm(x)))),
  );
}

/** True if the name carries an extra we can't vouch for, so a plainer match should win. */
export const labelled = (name: string, asked: string) =>
  extrasOf(name).some((x) => !norm(asked).includes(norm(x)) && !HARMLESS.test(x));

/** "Come Together (Remastered 2009)" becomes "Come Together". Brackets that mean something stay. */
export const cleanTitle = (name: string) =>
  name
    .replace(/\s*[([][^)\]]*[)\]]/g, (x) => (HARMLESS.test(x) ? "" : x))
    .replace(/\s+[-–]\s+(.*)$/, (x) => (HARMLESS.test(x) ? "" : x))
    .trim() || name;
