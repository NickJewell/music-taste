import "server-only";

type Page<T> = { data: T[] | null; error: { message: string } | null; count: number | null };

/** Supabase returns at most this many rows per request. */
const PAGE = 1000;

/**
 * Reads every row of a query, a page at a time. The query must select with
 * `{ count: "exact" }` and order by something unique, or pages could overlap.
 */
export async function allRows<T>(
  what: string,
  query: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const read = async (from: number) => {
    const page = await query(from, from + PAGE - 1);
    if (page.error) throw new Error(`Loading ${what} failed: ${page.error.message}`);
    return { rows: page.data ?? [], count: page.count };
  };
  const first = await read(0);
  if (first.count === null) throw new Error(`Loading ${what} failed: no row count`);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, Math.ceil(first.count / PAGE) - 1) }, (_, i) =>
      read((i + 1) * PAGE),
    ),
  );
  const rows = [first, ...rest].flatMap((p) => p.rows);
  if (rows.length < first.count) {
    throw new Error(`Loading ${what} failed: got ${rows.length} of ${first.count} rows`);
  }
  return rows;
}
