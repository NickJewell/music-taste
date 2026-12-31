"use server";

import { z } from "zod";
import { getAdminClient } from "@/lib/admin";
import { matchSong, type Match } from "@/lib/import/match";

const Songs = z
  .array(
    z.object({
      artist: z.string().trim().min(1).max(300),
      title: z.string().trim().min(1).max(300),
    }),
  )
  .min(1)
  .max(4);

const Picks = z
  .array(
    z.object({
      itunes_track_id: z.string().regex(/^\d+$/),
      artist: z.string().min(1).max(300),
      title: z.string().min(1).max(300),
      album: z.string().max(300).nullable(),
      artwork_url: z.url().nullable(),
      preview_url: z.url(),
    }),
  )
  .min(1)
  .max(500);

export type MatchResult = (Match & { failed?: boolean })[] | { error: string };

export async function matchSongs(input: unknown): Promise<MatchResult> {
  if (!(await getAdminClient())) return { error: "Admins only." };
  const songs = Songs.safeParse(input);
  if (!songs.success) return { error: "That list couldn't be read." };

  return Promise.all(
    songs.data.map((song) =>
      matchSong(song).catch(() => ({
        input: song,
        candidates: [],
        confident: false,
        failed: true,
      })),
    ),
  );
}

export async function saveImports(
  input: unknown,
  listName: unknown,
): Promise<{ added: number; skipped: number } | { error: string }> {
  const supabase = await getAdminClient();
  if (!supabase) return { error: "Admins only." };
  const picks = Picks.safeParse(input);
  const name = z.string().max(200).safeParse(listName);
  if (!picks.success || !name.success) return { error: "Those songs couldn't be saved." };

  const unique = [...new Map(picks.data.map((p) => [p.itunes_track_id, p])).values()];
  const ids = unique.map((p) => p.itunes_track_id);
  const existing = await supabase
    .from("tracks")
    .select("itunes_track_id")
    .in("itunes_track_id", ids);
  if (existing.error) {
    console.error("Checking existing tracks failed:", existing.error);
    return { error: "Couldn't check for duplicates. Nothing was saved." };
  }
  const have = new Set(existing.data.map((t) => t.itunes_track_id));

  const { data, error } = await supabase
    .from("track_imports")
    .upsert(
      unique
        .filter((p) => !have.has(p.itunes_track_id))
        .map((p) => ({ ...p, list_name: name.data || null })),
      { onConflict: "itunes_track_id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) {
    console.error("Saving imports failed:", error);
    return { error: "Couldn't save the songs. Please try again." };
  }
  return { added: data.length, skipped: picks.data.length - data.length };
}
