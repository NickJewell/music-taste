/** Overviews mark album and film titles with *asterisks*. */
export function withItalics(text: string) {
  return text
    .split(/\*([^*]+)\*/)
    .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

/** Apple serves its artwork at any size, so ask for one that fits. */
export function artwork(url: string, size: number) {
  return url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`);
}
