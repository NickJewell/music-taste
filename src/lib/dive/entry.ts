import { z } from "zod";
import { norm } from "./names";

export const FAMILIES = [
  "jazz", "electronic", "soul", "indie", "folk", "hip hop", "rock", "punk", "metal", "reggae",
  "blues", "pop", "Latin", "classical", "global", "stage and screen",
] as const;

// Same order as the axes_vector column.
export const SCORES = [
  "production_warmth", "arrangement_density", "harmonic_complexity", "rhythmic_drive",
  "vocal_intimacy", "emotional_valence", "lyrical_irony", "dynamic_contrast",
] as const;

const BANNED =
  /masterclass|sonic tapestry|hauntingly|ethereal|genre-defying|timeless|captivating|evocative|\banthem|\bjourney|testament|showcas|soundscape|seamless|\blush\b|\bdelve|\biconic/i;

const words = (s: string) => s.trim().split(/\s+/).length;
const text = z.string().trim().min(1);
const upTo = (n: number) => text.refine((s) => words(s) <= n, `must be ${n} words or fewer`);
const between = (low: number, high: number) =>
  text.refine((s) => words(s) >= low && words(s) <= high, `must be ${low} to ${high} words`);
const score = z.number().int().min(1).max(10);

const Entry = z.object({
  family: z.enum(FAMILIES),
  confidence: z.enum(["high", "medium", "low"]),
  axes: z.object(Object.fromEntries(SCORES.map((k) => [k, score])) as Record<(typeof SCORES)[number], typeof score>),
  textures: z.array(text).min(3).max(5),
  hook: text,
  lineage: text,
  context: upTo(3),
  pitch: upTo(22),
  listen_for: upTo(25),
  palette: z.array(upTo(4)).length(3),
  bridges: z.array(between(2, 10)).length(3).refine((b) => new Set(b.map(norm)).size === 3, "must be 3 different phrases"),
  link_reason: z.string().trim(),
  core: z.array(z.string()).min(1).max(4),
  related: z.array(z.string()),
  overview: text,
});
export type Entry = z.infer<typeof Entry>;

export type Rules = {
  song: { artist: string; title: string; album: string | null };
  source: string | null;
  genres: Map<string, number>;
  /** Songs that lead on from another need a reason, and we only keep ones the model knows. */
  linked: boolean;
  /** The other song's phrase. Repeating it word for word says nothing about this one. */
  leadPhrase?: string;
};

/** Overviews need room to say something, but with no source there's less that can honestly be said. */
export const lengthFor = (source: string | null) => (source ? { ask: "110 to 155", low: 105, high: 165 } : { ask: "50 to 90", low: 40, high: 100 });

/** Checks a write-up the way the catalogue script does. Returns what's wrong, in words the model can act on. */
export function checkEntry(raw: unknown, { song, source, genres, linked, leadPhrase }: Rules): { entry: Entry | null; problems: string[] } {
  const parsed = Entry.safeParse(raw);
  if (!parsed.success) {
    return { entry: null, problems: parsed.error.issues.map((i) => `${i.path.join(".") || "entry"}: ${i.message}`).slice(0, 12) };
  }
  // Capitals in a genre name don't matter, so put them right rather than send it back.
  const named = new Map([...genres.keys()].map((g) => [g.toLowerCase(), g]));
  const tidy = (g: string) => named.get(g.trim().toLowerCase()) ?? g;
  const e = { ...parsed.data, core: parsed.data.core.map(tidy), related: parsed.data.related.map(tidy) };
  const p: string[] = [];
  let body = e.overview.replace(/\*[^*]+\*|"[^"]*"/g, "");
  for (const name of [song.title, song.artist, song.album]) if (name) body = body.replaceAll(name, "");
  const everything = [body, e.pitch, e.listen_for, e.hook, e.link_reason, ...e.palette, ...e.bridges, ...e.textures].join(" ");

  const size = lengthFor(source);
  const n = words(e.overview);
  if (n < size.low || n > size.high) p.push(`overview has ${n} words, needs ${size.ask}`);
  if (/[—–]/.test(JSON.stringify(e))) p.push("contains an em or en dash");
  const banned = everything.match(BANNED);
  if (banned) p.push(`banned word "${banned[0]}"`);
  if (/\b(?:not just|isn't just|it's not|not only|more than just)\b/i.test(e.overview)) p.push('"not just X" construction in the overview');
  const tags = [...e.core, ...e.related];
  if (tags.length < 5 || tags.length > 10 || new Set(tags).size !== tags.length) p.push("needs 5 to 10 different genres in total");
  const unknown = tags.filter((g) => !genres.has(g));
  if (unknown.length) p.push(`genres not in the list: ${unknown.join(", ")}`);
  if (linked && (!e.link_reason || words(e.link_reason) > 25)) p.push("link_reason must be 1 to 25 words");
  if (leadPhrase && e.bridges.some((b) => norm(b) === norm(leadPhrase))) p.push(`a bridge repeats the linked song's phrase "${leadPhrase}" word for word; keep the idea but word it for this song`);
  if (linked && e.confidence === "low") p.push("confidence is low");
  if (source) {
    const src = ` ${norm(source)} `;
    const mine = norm(e.overview).split(" ");
    for (let i = 0; i + 9 <= mine.length; i++) {
      const run = mine.slice(i, i + 9).join(" ");
      if (src.includes(` ${run} `)) {
        p.push(`copies the source: "${run}"`);
        break;
      }
    }
  }
  return { entry: e, problems: p };
}

export const vectorOf = (axes: Entry["axes"]) =>
  JSON.stringify(SCORES.map((k) => Number(((axes[k] - 1) / 9).toFixed(4))));
