import "server-only";
import { allRows } from "@/lib/all-rows";
import type { getViewer } from "@/lib/viewer";

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];
export type Genre = { id: number; name: string; parent_id: number | null };

/** Every genre, with ways to walk up and down the tree. */
export async function getGenreTree(supabase: Supabase) {
  const genres = await allRows<Genre>("genres", (from, to) =>
    supabase
      .from("genres")
      .select("id, name, parent_id", { count: "exact" })
      .order("id")
      .range(from, to),
  );
  const byId = new Map(genres.map((g) => [g.id, g]));
  const children = Map.groupBy(genres, (g) => g.parent_id);

  /** The genre's parents, from the top of the tree down. */
  const parents = (id: number): Genre[] => {
    const path: Genre[] = [];
    let next = byId.get(id)?.parent_id;
    while (next != null) {
      const parent = byId.get(next);
      if (!parent || path.includes(parent)) break;
      path.unshift(parent);
      next = parent.parent_id;
    }
    return path;
  };
  /** The genre itself and everything beneath it. */
  const family = (id: number): Set<number> => {
    const ids = new Set([id]);
    // A set visits members added while looping, so this reaches every level.
    for (const member of ids) for (const child of children.get(member) ?? []) ids.add(child.id);
    return ids;
  };
  return { genres, byId, childrenOf: (id: number | null) => children.get(id) ?? [], parents, family };
}
