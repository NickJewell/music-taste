import "server-only";
import { z } from "zod";
import { allRows } from "@/lib/all-rows";
import { createServiceClient } from "@/lib/supabase/service";
import { findOnApple, type AppleSong } from "./apple";
import { checkEntry, FAMILIES, vectorOf, type Entry, type Rules } from "./entry";
import { askModel, embed, EMBED_MODEL, type Spend } from "./model";
import { lead as leadArtist, songKey } from "./names";
import {
  CHECK_SYSTEM, CHECKED, checkPrompt, PICK_SYSTEM, pickPrompt, repairPrompt, writePrompt, writeSystem,
  type Lead, type Near, type Origin, type Target,
} from "./prompts";
import { getPages, searchPages, songPageNames, sourceFor, type Source } from "./wikipedia";

const MOST = 5;
const LEAST = 3;
/** How many of the five come from songs we already have. Those are free, and ready at once. */
const OURS = 2;

type Db = ReturnType<typeof createServiceClient>;
type Tools = { db: Db; system: string; genres: Map<string, number>; spend: Spend };

const Picks = z.object({
  ours: z.array(z.object({ n: z.number().int(), reason: z.string().min(1) })).catch([]),
  new: z
    .array(
      z.object({
        trait: z.number().int().min(0).max(2).catch(0),
        artist: z.string().trim().min(1),
        title: z.string().trim().min(1),
        family: z.enum(FAMILIES).optional().catch(undefined),
        song_page: z.string().catch(""),
        album_page: z.string().catch(""),
        reason: z.string().trim().min(1),
      }),
    )
    .catch([]),
});
type Pick = z.infer<typeof Picks>["new"][number];
const Check = z.object({
  drop: z.boolean().catch(false),
  fixed: z.partialRecord(z.enum(CHECKED), z.string()).catch({}),
});

async function must<T>(what: string, query: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await query;
  if (error) throw new Error(`${what} failed: ${error.message}`);
  return data as T;
}

/** Wikipedia pages about the song a dive starts from, looking a little harder if the obvious names miss. */
async function findSource(song: AppleSong): Promise<Source | null> {
  try {
    const names = songPageNames(song.artist, song.title);
    const album = (song.album ?? "").replace(/\s*[([].*$|\s+-\s+(Single|EP)$/g, "").trim();
    const albums = album ? [`${album} (${song.artist} album)`, `${album} (album)`, album] : [];
    const source = sourceFor(song, await getPages([...names, ...albums]), names, albums);
    if (source) return source;
    const more = await searchPages(`"${song.title}" ${song.artist} song`);
    return sourceFor(song, await getPages(more), more, more);
  } catch (error) {
    // Better a short, honest entry than none.
    console.error("Looking for a source failed:", error);
    return null;
  }
}

/** Writes a song up, checks it, checks its facts, and saves it. Returns its id, or null if it isn't good enough. */
async function addSong(song: Target, lead: Lead | null, { db, system, genres, spend }: Tools): Promise<{ id: string; entry: Entry } | null> {
  const rules: Rules = { song, source: song.source?.text ?? null, genres, linked: lead !== null, leadPhrase: lead?.phrase };
  const first = (reply: unknown) => (reply as { songs?: unknown[] } | null)?.songs?.[0];

  let draft = first(await askModel(system, writePrompt(song, lead), spend));
  let result = checkEntry(draft, rules);
  const repair = async (rounds: number) => {
    for (let i = 0; i < rounds && result.problems.length && !result.problems.includes("confidence is low"); i++) {
      const fixed = first(await askModel(system, repairPrompt(song, lead, draft, result.problems), spend));
      draft = { ...(draft as object), ...(fixed as object) };
      result = checkEntry(draft, rules);
    }
  };
  await repair(2);
  if (!result.entry || result.problems.length) {
    console.warn(`Dive: dropped ${song.artist}, ${song.title}: ${result.problems.join("; ")}`);
    return null;
  }

  const check = Check.parse(await askModel(CHECK_SYSTEM, checkPrompt(song, lead, result.entry), spend));
  if (check.drop) {
    console.warn(`Dive: fact-check dropped ${song.artist}, ${song.title}`);
    return null;
  }
  draft = { ...result.entry, ...check.fixed };
  result = checkEntry(draft, rules);
  await repair(1);
  const { entry } = result;
  if (!entry || result.problems.length) {
    console.warn(`Dive: dropped ${song.artist}, ${song.title} after fact-check: ${result.problems.join("; ")}`);
    return null;
  }

  const vectors = await embed(entry.bridges, spend);
  const id = await must<string>(
    "Saving a song",
    db.rpc("add_song", {
      p_song: {
        itunes_track_id: song.id, artist: song.artist, title: song.title, album: song.album,
        artwork_url: song.artwork_url, preview_url: song.preview_url,
        scene_family: entry.family, scene_lineage: entry.lineage, knowledge_confidence: entry.confidence,
        axes: entry.axes, axes_vector: vectorOf(entry.axes), sonic_textures: entry.textures,
        structural_hook: entry.hook, cross_genre_bridges: entry.bridges, listening_context: entry.context,
        tasting_notes: { pitch: entry.pitch, listen_for: entry.listen_for, palette: entry.palette },
        overview: entry.overview, overview_sources: song.source?.urls ?? [],
      },
      p_genres: [...entry.core, ...entry.related].map((g, i) => ({
        genre_id: genres.get(g), is_primary: i === 0, strength: i < entry.core.length ? "core" : "related",
      })),
      p_bridges: entry.bridges.map((phrase, i) => ({
        phrase, embedding: JSON.stringify(vectors[i].map((v) => Number(v.toFixed(6)))), embedding_model: EMBED_MODEL,
      })),
    }),
  );
  return { id, entry };
}

async function loadOrigin(db: Db, id: string): Promise<Origin> {
  const t = await must<{
    artist: string; title: string; scene_family: string | null; structural_hook: string | null;
    cross_genre_bridges: string[]; tasting_notes: { listen_for?: string } | null;
    track_genres: { is_primary: boolean; strength: string; genres: { id: number; name: string } }[];
  }>(
    "Loading the song",
    db
      .from("tracks")
      .select("artist, title, scene_family, structural_hook, cross_genre_bridges, tasting_notes, track_genres(is_primary, strength, genres(id, name))")
      .eq("id", id)
      .single(),
  );
  return {
    artist: t.artist, title: t.title, family: t.scene_family ?? "unknown", hook: t.structural_hook ?? "",
    listenFor: t.tasting_notes?.listen_for ?? "", bridges: t.cross_genre_bridges ?? [],
    genres: t.track_genres.filter((g) => g.strength === "core").map((g) => g.genres.name),
  };
}

/**
 * Does a dive from start to finish. Runs after the page has been answered, and saves each part as
 * it's ready, so songs turn up one by one and closing the page doesn't lose anything.
 */
export async function runDive(dive: { id: string; userId: string; trackId: string | null; song: AppleSong | null }) {
  const db = createServiceClient();
  const spend: Spend = { dollars: 0, calls: 0 };
  const began = Date.now();
  const update = (values: object) => must("Updating a dive", db.from("dives").update(values).eq("id", dive.id));
  let shown = 0;
  try {
    const genreRows = await allRows<{ id: number; name: string }>("genres", (from, to) =>
      db.from("genres").select("id, name", { count: "exact" }).order("id").range(from, to),
    );
    const genres = new Map(genreRows.map((g) => [g.name, g.id]));
    const tools: Tools = { db, genres, spend, system: await writeSystem([...genres.keys()]) };

    // 1. The song itself, unless we already have it.
    let originId = dive.trackId;
    if (!originId) {
      const source = await findSource(dive.song!);
      await update({ step: "writing" });
      const added = await addSong({ ...dive.song!, source }, null, tools);
      if (!added) throw new Error("The starting song couldn't be written up");
      originId = added.id;
    }
    await update({ step: "choosing", track_id: originId });

    // 2. Where to go next.
    const [origin, near, catalogue, mine, before] = await Promise.all([
      loadOrigin(db, originId),
      must<Near[]>("Finding close songs", db.rpc("near_songs", { p_track_id: originId, p_user_id: dive.userId })),
      allRows<{ id: string; artist: string; title: string; itunes_track_id: string }>("the catalogue", (from, to) =>
        db.from("tracks").select("id, artist, title, itunes_track_id", { count: "exact" }).order("id").range(from, to),
      ),
      allRows<{ track_id: string }>("the user's songs", (from, to) =>
        db.from("personal_rankings").select("track_id", { count: "exact" }).eq("user_id", dive.userId).order("track_id").range(from, to),
      ),
      must<{ dive_songs: { track_id: string }[] }[]>(
        "Loading earlier dives",
        db.from("dives").select("dive_songs(track_id)").eq("user_id", dive.userId).eq("track_id", originId),
      ),
    ]);
    const known = new Set([originId, ...mine.map((m) => m.track_id), ...before.flatMap((d) => d.dive_songs.map((s) => s.track_id))]);
    const have = new Map(catalogue.map((t) => [songKey(t.artist, t.title), t.id]));
    const haveApple = new Map(catalogue.map((t) => [t.itunes_track_id, t.id]));
    const earlier = catalogue.filter((t) => known.has(t.id) && t.id !== originId);
    const picks = Picks.parse(
      await askModel(PICK_SYSTEM, pickPrompt(origin, near, earlier.slice(0, 120).map((t) => `${t.artist}: ${t.title}`)), spend),
    );
    await update({ step: "finding" });

    const used = new Set<string>();
    const show = async (trackId: string, reason: string, isNew: boolean) => {
      if (used.has(trackId) || known.has(trackId) || shown >= MOST) return false;
      used.add(trackId);
      const position = ++shown;
      await must("Saving a dive song", db.rpc("add_dive_song", {
        p_dive_id: dive.id, p_position: position, p_track_id: trackId, p_reason: reason, p_is_new: isNew,
      }));
      return true;
    };
    const ours = picks.ours.filter((o) => near[o.n]).map((o) => ({ id: near[o.n].track_id, artist: leadArtist(near[o.n].artist), reason: o.reason }));
    for (const o of ours.slice(0, OURS)) await show(o.id, o.reason, false);

    // 3. The new songs. One we turn out to have already needs no writing.
    const artists = new Set([leadArtist(origin.artist), ...ours.slice(0, OURS).map((o) => o.artist)]);
    const fresh: Pick[] = [];
    for (const p of picks.new) {
      if (artists.has(leadArtist(p.artist))) continue;
      artists.add(leadArtist(p.artist));
      const already = have.get(songKey(p.artist, p.title));
      if (!already) fresh.push(p);
      else if (shown < OURS + 1) await show(already, p.reason, false);
    }
    const pages = await getPages(fresh.flatMap((p) => [...songPageNames(p.artist, p.title, p.song_page), p.album_page])).catch((error) => {
      console.error("Looking for sources failed:", error);
      return new Map<string, never>();
    });
    const sourced = fresh.flatMap((p) => {
      const source = sourceFor(p, pages, songPageNames(p.artist, p.title, p.song_page), [p.album_page.replaceAll("_", " ").trim()]);
      return source ? [{ ...p, source }] : [];
    });
    const queue = sourced.values();
    // Three at a time. Each worker takes the next suggestion until there are enough good ones.
    let coming = 0;
    await Promise.all(
      Array.from({ length: MOST - OURS }, async () => {
        for (;;) {
          if (shown + coming >= MOST || Date.now() - began > 200_000) return;
          const next = queue.next();
          if (next.done) return;
          const p = next.value;
          coming++;
          try {
            const song = await findOnApple(p.artist, p.title);
            if (!song) continue;
            const already = haveApple.get(song.id);
            if (already) {
              await show(already, p.reason, false);
              continue;
            }
            const lead = { artist: origin.artist, title: origin.title, phrase: origin.bridges[p.trait] ?? origin.hook, shared: p.reason };
            const added = await addSong({ ...song, source: p.source }, lead, tools);
            if (added) await show(added.id, added.entry.link_reason, true);
          } catch (error) {
            console.error(`Dive: ${p.artist}, ${p.title} failed:`, error);
          } finally {
            coming--;
          }
        }
      }),
    );
    for (const o of ours.slice(OURS)) if (shown < LEAST) await show(o.id, o.reason, false);
    if (!shown) throw new Error("No songs to lead on to");
    await update({ status: "done" });
  } catch (error) {
    console.error("A dive failed:", error);
    // Keep whatever was found before things went wrong.
    await update({ status: shown ? "done" : "failed" }).catch(console.error);
  } finally {
    console.info(`Dive ${dive.id}: ${shown} songs, ${spend.calls} model calls, $${spend.dollars.toFixed(3)}, ${Math.round((Date.now() - began) / 1000)} seconds`);
  }
}
