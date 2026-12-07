type PaginatedResult<T> = { data: T[] | null; error: { message: string } | null };

/** Fetch every server-filtered PostgREST page so totals and reports are not capped at the API page limit. */
export async function fetchAllPages<T>(loadPage: (from: number, to: number) => PromiseLike<PaginatedResult<T>>, pageSize = 1000) {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await loadPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
