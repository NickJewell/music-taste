import "server-only";
import { bare, lead, norm } from "./names";

export type Source = { text: string; urls: string[] };
type Page = { title: string; url: string; text: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", ndash: "–", mdash: "—" };

/** Readable text from a page's source: the fact box, then the article without markup or tables. */
export function readable(wikitext: string) {
  const facts: string[] = [];
  let x = wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>/]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/'{2,}/g, "")
    .replace(/\[\[(?:File|Image|Category):(?:[^[\]]|\[\[[^\]]*\]\])*\]\]/gi, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+ ?([^\]]*)\]/g, "$1");
  const template = (_: string, inside: string) => {
    const parts = inside.split("|").map((s) => s.trim());
    const name = parts[0].toLowerCase();
    const args = parts.slice(1).filter((s) => !s.includes("="));
    if (name.startsWith("infobox")) {
      for (const part of parts.slice(1)) {
        const [key, ...value] = part.split("=");
        if (
          /^(name|artist|album|released|recorded|genre|label|writer|composer|lyricist|producer|studio|venue)$/i.test(key.trim()) &&
          value.join("=").trim()
        ) {
          facts.push(`${key.trim()}: ${value.join("=").trim().replace(/\s+/g, " ")}`);
        }
      }
      return "";
    }
    if (/^(hlist|flatlist|plainlist|ubl|unbulleted list|start date|film date)$/.test(name)) {
      return args.join(", ").replaceAll("*", ", ");
    }
    if (/^(lang|transl)/.test(name)) return args.at(-1) ?? "";
    if (/^(nihongo|nowrap|circa|convert|cvt|')/.test(name)) return args.slice(0, 2).join(" ");
    return "";
  };
  for (let i = 0; i < 8; i++) {
    const next = x.replace(/\{\{([^{}]*)\}\}/g, template);
    if (next === x) break;
    x = next;
  }
  x = x
    .replace(/\{\|[\s\S]*?\|\}/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all)
    .split(
      /\n==+ *(?:References|External links|See also|Further reading|Notes|Footnotes|Track listing|Charts|Certifications|Weekly charts|Personnel|Bibliography)/,
    )[0]
    .replace(/\n\s*\n+/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  return (facts.length ? `Fact box: ${facts.join("; ")}\n` : "") + x;
}

type Reply = {
  error?: { code: string };
  continue?: Record<string, string>;
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: { title: string; fullurl: string; revisions?: { slots: { main: { content: string } } }[] }[];
    search?: { title: string }[];
  };
};

async function ask(params: Record<string, string>): Promise<Reply> {
  const response = await fetch("https://en.wikipedia.org/w/api.php", {
    method: "POST",
    headers: { "User-Agent": "music-catalogue/1.0", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Wikipedia failed (${response.status})`);
  const reply: Reply = await response.json();
  if (reply.error) throw new Error(`Wikipedia failed (${reply.error.code})`);
  return reply;
}

/** Fetches many pages in one go. Wikipedia limits how often we may ask, but not for how much. */
export async function getPages(titles: string[]): Promise<Map<string, Page>> {
  const wanted = [
    ...new Set(titles.map((t) => t.replaceAll("_", " ").trim()).filter((t) => t && !/[#<>[\]|{}]/.test(t))),
  ].slice(0, 50);
  const out = new Map<string, Page>();
  if (!wanted.length) return out;
  const moved = new Map<string, string>();
  const found = new Map<string, Page>();
  let more: Record<string, string> = {};
  for (let i = 0; i < 4; i++) {
    const reply = await ask({
      prop: "revisions|info", rvprop: "content", rvslots: "main", inprop: "url", redirects: "1",
      titles: wanted.join("|"), ...more,
    });
    for (const m of [...(reply.query?.normalized ?? []), ...(reply.query?.redirects ?? [])]) moved.set(m.from, m.to);
    for (const p of reply.query?.pages ?? []) {
      const raw = p.revisions?.[0]?.slots.main.content;
      if (!raw || /\{\{\s*(?:[\w ]*disambig|hndis|song disambiguation|set index)/i.test(raw)) continue;
      found.set(p.title, { title: p.title, url: p.fullurl, text: readable(raw) });
    }
    if (!reply.continue) break;
    more = reply.continue;
  }
  for (const title of wanted) {
    let to = title;
    for (let i = 0; i < 3; i++) to = moved.get(to) ?? to;
    const page = found.get(to);
    if (page) out.set(title, page);
  }
  return out;
}

export async function searchPages(query: string): Promise<string[]> {
  const reply = await ask({ list: "search", srsearch: query, srlimit: "5" });
  return (reply.query?.search ?? []).map((p) => p.title);
}

export const songPageNames = (artist: string, title: string, known = "") => [
  known.replaceAll("_", " ").trim(),
  `${title} (${artist} song)`,
  `${title} (song)`,
  title,
];

/** Source text that really is about this song, or null. */
export function sourceFor(
  song: { artist: string; title: string },
  pages: Map<string, Page>,
  songPages: string[],
  albumPages: string[],
): Source | null {
  const who = lead(song.artist);
  const what = bare(song.title);
  const parts: string[] = [];
  const urls: string[] = [];
  const page = songPages
    .map((n) => pages.get(n))
    .find(
      (p) =>
        p &&
        norm(p.text).includes(who) &&
        norm(p.title).includes(what) &&
        /\b(song|single|track|composition|instrumental|recorded|piece|tune)\b/i.test(p.text.slice(0, 1800)),
    );
  if (page) {
    parts.push(`[Page: ${page.title}]\n${page.text.slice(0, 7000)}`);
    urls.push(page.url);
  }
  if (!page || page.text.length < 1800) {
    for (const name of albumPages) {
      const album = pages.get(name);
      if (!album || urls.includes(album.url) || !norm(album.text).includes(who)) continue;
      const about = album.text.split("\n").filter((x) => norm(x).includes(what));
      if (!about.length) continue;
      parts.push(`[Page: ${album.title}]\n${album.text.slice(0, 2600)}\n...\n${about.join("\n").slice(0, 3000)}`);
      urls.push(album.url);
      break;
    }
  }
  const text = parts.join("\n\n");
  return text.length < 900 ? null : { text, urls };
}
