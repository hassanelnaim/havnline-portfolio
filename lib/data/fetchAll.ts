/**
 * The database hands back at most 1,000 rows per request. Lists that
 * can grow past that (all leads, all commissions) are read a page at a
 * time so nothing silently goes missing from the screen.
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, max = 20000): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; from < max; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) {
      console.error("[fetchAll]", error.message);
      break;
    }
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}
