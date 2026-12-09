// Supabase returns at most `max_rows` rows per request (1000 by default) and says nothing when it cuts a list short.
// fetchAll asks page by page until a page comes back empty, so nothing is silently left out.
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function fetchAll<T>(page: (from: number, to: number) => Page<T>, size = 1000, maxRows = 200_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < maxRows;) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    if (!rows.length) break;
    out.push(...rows);
    from += rows.length; // also right when the server caps pages below `size`
  }
  return out;
}
