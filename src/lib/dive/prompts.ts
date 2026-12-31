import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AppleSong } from "./apple";
import { FAMILIES, lengthFor, type Entry } from "./entry";
import type { Source } from "./wikipedia";

export type Target = AppleSong & { source: Source | null };
/** The song a new one leads on from, and what they share. */
export type Lead = { artist: string; title: string; phrase: string; shared: string };
export type Near = { track_id: string; artist: string; title: string; scene_family: string | null; phrase: string; their_phrase: string };
export type Origin = {
  artist: string;
  title: string;
  family: string;
  genres: string[];
  hook: string;
  listenFor: string;
  bridges: string[];
};

/** The catalogue's own writing guide. next.config.ts makes sure it's uploaded with the dive route. */
export async function writeSystem(genres: string[]) {
  const guide = await readFile(path.join(process.cwd(), "src/lib/dive/writing-guide.md"), "utf8");
  return `${guide.replace("{{GENRES}}", genres.join(", ")).replace("{{FAMILIES}}", FAMILIES.join(", "))}

## For this job
- You write one song at a time. Return {"songs": [one entry]}.
- A song may come from the same family as the one it's linked to. Choose the family that is true of the song.
- If the song isn't linked to another, return "" for link_reason and name the song's three strongest traits as its bridges.
- If there is no source text, state no facts beyond the Apple listing: nothing about people, dates, charts, places or how it was made. Describe only the sound, in 50 to 90 words, and set confidence to "medium" if you know this recording well or "low" if you don't. With "low", keep the description general and don't claim details you can't be sure of.`;
}

export function packet(song: Target, lead: Lead | null) {
  const length = `${Math.floor(song.seconds / 60)}:${String(song.seconds % 60).padStart(2, "0")}`;
  return `### id ${song.id}
Song: ${song.artist}, "${song.title}" (Apple lists: ${song.appleTitle} / ${song.album ?? "no album"} / ${song.released.slice(0, 4)} / ${length})
${lead ? `Linked to: ${lead.artist}, "${lead.title}" through its bridge phrase "${lead.phrase}". Shared: ${lead.shared}` : "Not linked to another song."}
${song.source ? `<source>\n${song.source.text}\n</source>` : "No source text was found."}`;
}

export const writePrompt = (song: Target, lead: Lead | null) =>
  `Write the entry for this song. Return {"songs": [...]}.\n\n${packet(song, lead)}`;

export const repairPrompt = (song: Target, lead: Lead | null, current: unknown, problems: string[]) =>
  `Fix only the listed problems in this entry and return the corrected entry in full, as {"songs": [...]}.\n\n${packet(song, lead)}\nCurrent entry: ${JSON.stringify(current)}\nProblems: ${problems.join("; ")}`;

export const CHECK_SYSTEM = `You are a strict fact-checker for a music magazine. You return only valid JSON.
You get a song write-up and the source text it was written from. Check every factual claim in overview, pitch, listen_for, hook, lineage and link_reason: names, dates, places, chart positions, who played or wrote what, causes, quotes, what the lyrics are about, "first", "only", "most".
- A claim passes if the source supports it. A plain description of the sound passes unless the source contradicts it or you know it is wrong for this recording.
- Well-known general background passes only if you are certain. If unsure, it fails. With no source text, any fact beyond the Apple listing fails.
- Watch for facts moved from one person, song, chart or country to another, and for the source describing a different version.
- Quoted lyrics fail (the title itself is fine). Sentences copied or lightly reworded from the source fail.
Fix each failure by correcting it from the source or cutting it, keeping the voice and the length asked for. No em or en dashes. Return only the fields you changed.
Set "drop": true only if the source is about a different song or the entry can't be saved.
Return {"drop": false, "problems": ["short note"], "fixed": {"overview": "..."}}.`;

export const CHECKED = ["overview", "pitch", "listen_for", "hook", "lineage", "link_reason"] as const;

export const checkPrompt = (song: Target, lead: Lead | null, entry: Entry) =>
  `${packet(song, lead)}\nThe overview must stay between ${lengthFor(song.source?.text ?? null).ask} words.\nWrite-up: ${JSON.stringify(Object.fromEntries(CHECKED.map((k) => [k, entry[k]])))}`;

export const PICK_SYSTEM =
  "You are a record collector with encyclopaedic, honest knowledge across every genre and country, choosing songs for a music discovery app. You return only valid JSON.";

export function pickPrompt(origin: Origin, near: Near[], avoid: string[]) {
  return `Somebody has just heard this song and wants to be led on from it: ${origin.artist}, "${origin.title}" (${origin.family}; ${origin.genres.join(", ")}).
What it is: ${origin.hook} ${origin.listenFor}
Its traits:
${origin.bridges.map((b, i) => `${i}. ${b}`).join("\n")}

PART 1. From these songs we already have, choose the 4 that a fan of this song would most thank you for, best first. The match must be audible. Choose fewer if fewer truly fit.
${near.map((s, i) => `${i}. ${s.artist}, "${s.title}" (${s.scene_family ?? "unknown"}): "${s.their_phrase}"`).join("\n") || "(none)"}

PART 2. Suggest 8 other real, commercially released songs, best first.
- Each shares one of the traits strongly enough that a listener hears why it follows. Skip loose or clever-only matches.
- Make it feel like a dive: the first two close to this song's own world but less obvious than its usual neighbours, the rest further out, in at least three other families.
- Families: ${FAMILIES.join(", ")}.
- Mix eras and countries, and well-known songs with deep cuts. One song per artist, and nothing by ${origin.artist}.
- Studio recordings by the original or best-known performer.
- Each needs an English Wikipedia article about the song, or about its album with real detail on the song.
- Only songs you know well enough to describe how they sound.
${avoid.length ? `- Not these: ${avoid.join("; ")}.` : ""}

Reasons are one plain sentence of 25 words at most, saying what a listener will hear in both songs, without naming either.
Return JSON: {"ours": [{"n": 0, "reason": ""}], "new": [{"trait": 0, "artist": "", "title": "", "family": "", "song_page": "exact Wikipedia page title for the song, or empty", "album_page": "exact Wikipedia page title for the album, or empty", "reason": ""}]}`;
}
