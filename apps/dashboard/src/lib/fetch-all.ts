/** Supabase (PostgREST) returns at most 1,000 rows per request. Reads every page; the query must have a stable order. */
export const PAGE_SIZE = 1000;

type Page<T> = { data: T[] | null; error: { message: string; code?: string } | null };

export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page<T>>, size = PAGE_SIZE): Promise<Page<T>> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const r = await page(from, from + size - 1);
    if (r.error) return { data: null, error: r.error };
    const data = r.data ?? [];
    rows.push(...data);
    if (data.length < size) return { data: rows, error: null };
  }
}
