/** The real Supabase client against an in-memory answer: tables by name, every write recorded, no network. */
export type Write = { table: string; method: string; body: unknown };
export type FakeDb = { writes: Write[]; other: (url: string, init: RequestInit) => Response | Promise<Response> };

export function fakeDb(tables: Record<string, unknown[] | { error: string }>, o: { failWrite?: string; other?: FakeDb["other"] } = {}): FakeDb {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://db.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
  const db: FakeDb = { writes: [], other: o.other ?? ((url) => { throw new Error(`unexpected request to ${url}`); }) };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.host !== "db.test") return db.other(url.href, init);
    const table = decodeURIComponent(url.pathname.split("/").pop()!), method = init.method ?? "GET";
    const fail = (message: string) => Response.json({ message, code: "XX000" }, { status: 500 });
    if (method !== "GET") {
      if (o.failWrite === table) return fail(`${table} is down`);
      db.writes.push({ table, method, body: init.body ? JSON.parse(String(init.body)) : url.search });
      return Response.json(new Headers(init.headers).get("accept")?.includes("vnd.pgrst.object") ? { id: `new-${db.writes.length}` } : [], { status: 201 });
    }
    const rows = tables[table] ?? [];
    if (!Array.isArray(rows)) return fail(rows.error);
    const from = Number(url.searchParams.get("offset") ?? "0"), size = Number(url.searchParams.get("limit") ?? "1000");
    return Response.json(rows.slice(from, from + size));
  };
  return db;
}
