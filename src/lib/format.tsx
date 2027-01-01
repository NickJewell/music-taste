/** Overviews mark album and film titles with *asterisks*. */
export function withItalics(text: string) {
  return text
    .split(/\*([^*]+)\*/)
    .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

/**
 * Sizes for looks that set titles as large as they'll go: the longest word has to fit
 * the line, and long titles start smaller.
 */
export const titleFit = (title: string) =>
  ({
    "--longest": Math.max(4, ...title.split(/[\s/-]+/).map((w) => w.length)),
    "--cap": title.length <= 14 ? 1 : title.length <= 28 ? 0.7 : 0.5,
  }) as React.CSSProperties;

/** Text with accents, apostrophes and capitals removed, for searching. */
export const plain = (s: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase();

/** Genre names are stored in a mix of cases, so capitalise each word for display. */
export const genreName = (s: string) =>
  s.replace(/(^|\s)(?!(?:and|of|the)\s)(\p{Ll})/gu, (_, gap, letter) => gap + letter.toUpperCase());

/** Apple serves its artwork at any size, so ask for one that fits. */
export function artwork(url: string, size: number) {
  return url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`);
}

/** What a saved For You list is called, such as "2027-01-01 For You", so they sort by date. */
export const forYouName = (made: string) => `${new Date(made).toISOString().slice(0, 10)} For You`;

/** A date for naming things, such as "1 January". Call it only after reading something live. */
export const today = (date = new Date()) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
