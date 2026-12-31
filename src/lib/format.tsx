/** Overviews mark album and film titles with *asterisks*. */
export function withItalics(text: string) {
  return text
    .split(/\*([^*]+)\*/)
    .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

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
