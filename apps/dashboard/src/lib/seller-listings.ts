/**
 * E1: the owner's own eBay listings, read through the Trading API. Pure functions; the HTTP call and the token live
 * in the route (api/seller/listings), which hands this file a `call(name, innerXml)` transport.
 *
 * READ-ONLY. The only Trading calls are the two in READ_CALLS. seller-listings.test.ts fails if this file or the
 * route names any other Trading call.
 *
 * Field names follow eBay's Trading API reference (GetMyeBaySelling, GetItem; read 2026-12-22):
 *  - ActiveList.ItemArray.Item: ItemID, Title, ListingType, StartPrice, BuyItNowPrice, Quantity, QuantityAvailable,
 *    TimeLeft, WatchCount, BestOfferDetails.BestOfferCount, SellingStatus.{BidCount,CurrentPrice},
 *    ListingDetails.StartTime, PictureDetails.GalleryURL. eBay leaves out WatchCount and BestOfferCount when they
 *    are zero and StartPrice for fixed-price items. BestOfferEnabled, EndTime and ViewItemURL are not in this list
 *    call's documented response; GetItem has them.
 *  - Item.HitCount (page views) was retired by eBay in Feb 2022 (schema 1247). It is read if it is ever present.
 * Buyer and bidder data (Buyer, HighBidder, Email, UserID, ShippingAddress) is never read into a row.
 */
export const READ_CALLS = ["GetMyeBaySelling", "GetItem"] as const;
export type ReadCall = (typeof READ_CALLS)[number];

export const ENTRIES_PER_PAGE = 200; // Trading API maximum
export const MAX_PAGES = 10;         // 2,000 active listings
export const MAX_DETAIL_CALLS = 60;  // GetItem calls per request
export const DETAIL_BUDGET_MS = 25_000; // stop starting GetItem batches after this long (the function has 60 s)
export const HISTORY_DAYS = 60;      // eBay's maximum for SoldList / UnsoldList

export type ListingType = "auction" | "fixedPrice" | "other";

export type Listing = {
  itemId: string;
  title: string | null;
  url: string;
  type: ListingType | null;
  price: number | null;
  startPrice: number | null;
  currency: string | null;
  bids: number | null;
  watchers: number | null;
  bestOfferEnabled: boolean | null;
  offers: number | null;
  endsAt: string | null;
  timeLeft: string | null;
  quantity: number | null;
  pictureUrl: string | null;
  views: number | null;
  cardId: string | null;
};

export type EndedRow = { itemId: string; title: string | null; type: ListingType | null; price: number | null; quantity: number | null; at: string | null };
export type EndedList = { days: number; count: number | null; items: EndedRow[] };

export type ItemDetails = {
  itemId: string | null;
  url: string | null;
  endsAt: string | null;
  bestOfferEnabled: boolean | null;
  offers: number | null;
  watchers: number | null;
  views: number | null;
  certs: string[];
};

export type SellerListings = {
  fetchedAt: string;
  counts: { active: number; auctions: number; fixedPrice: number };
  listings: Listing[];
  sold: EndedList | null;
  unsold: EndedList | null;
  truncated: boolean;
  notes: string[];
};

// ---------- XML helpers (the Trading API returns plain element trees, no attributes we need but currencyID) ----------

const esc = (name: string) => name.replace(/[^\w]/g, "");
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}>`))?.[1] ?? null;
const blocks = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}>`, "g"))].map((m) => m[1]);
const drop = (xml: string, name: string) => xml.replace(new RegExp(`<${esc(name)}(?:\\s[^>]*)?>[\\s\\S]*?</${esc(name)}>`, "g"), "");
const path = (xml: string | null, ...names: string[]) => names.reduce<string | null>((x, n) => (x == null ? null : tag(x, n)), xml);
const unescapeXml = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const text = (s: string | null) => { const t = s == null ? "" : unescapeXml(s).trim(); return t ? t : null; };
const number = (s: string | null) => { const t = text(s); if (t == null) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
const int = (s: string | null) => { const n = number(s); return n != null && Number.isInteger(n) ? n : null; };
const bool = (s: string | null) => { const t = text(s); return t === "true" ? true : t === "false" ? false : null; };
const iso = (s: string | null) => { const t = text(s); if (!t) return null; const d = new Date(t); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
const itemIdOf = (s: string | null) => { const t = text(s); return t && /^\d{6,}$/.test(t) ? t : null; };
const currencyOf = (xml: string, name: string) => xml.match(new RegExp(`<${esc(name)}\\s[^>]*currencyID="([A-Z]{3})"`))?.[1] ?? null;

export const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** eBay's ListingTypeCodeType: Chinese = auction; FixedPriceItem (and the old StoresFixedPrice) = fixed price. */
export function listingType(code: string | null): ListingType | null {
  if (!code) return null;
  if (code === "Chinese") return "auction";
  if (code === "FixedPriceItem" || code === "StoresFixedPrice") return "fixedPrice";
  return "other";
}

/** ISO 8601 duration (P5DT3H12M4S) to seconds. Null for anything else, and for years/months (no fixed length). */
export function durationSeconds(s: string | null): number | null {
  const m = s?.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m || m.slice(1).every((x) => x == null)) return null;
  return Number(m[1] ?? 0) * 86_400 + Number(m[2] ?? 0) * 3_600 + Number(m[3] ?? 0) * 60 + Math.floor(Number(m[4] ?? 0));
}

/** The listing's page. eBay's own ViewItemURL when it sent one (ebay.com only), else the standard item link. */
export function itemUrl(itemId: string, viewItemUrl: string | null = null): string {
  if (viewItemUrl) {
    try {
      const u = new URL(viewItemUrl);
      if (/(^|\.)ebay\.com$/i.test(u.hostname) && (u.protocol === "https:" || u.protocol === "http:")) { u.protocol = "https:"; return u.toString(); }
    } catch { /* fall through */ }
  }
  return `https://www.ebay.com/itm/${itemId}`;
}

// ---------- Request bodies (inner XML; the route adds the envelope and the credentials) ----------

/** Page 1 also asks for the sold and unsold lists of the last 60 days (one page each); later pages only ActiveList. */
export function sellingRequest(page: number): string {
  const paging = (n: number) => `<Pagination><EntriesPerPage>${ENTRIES_PER_PAGE}</EntriesPerPage><PageNumber>${n}</PageNumber></Pagination>`;
  const ended = (name: string) => `<${name}><Include>true</Include><DurationInDays>${HISTORY_DAYS}</DurationInDays>${paging(1)}</${name}>`;
  return `<ActiveList><Include>true</Include><Sort>TimeLeft</Sort>${paging(page)}</ActiveList>` + (page === 1 ? ended("SoldList") + ended("UnsoldList") : "");
}

export function itemRequest(itemId: string): string {
  if (!/^\d+$/.test(itemId)) throw new Error("item id must be digits");
  return `<ItemID>${itemId}</ItemID><IncludeItemSpecifics>true</IncludeItemSpecifics><IncludeWatchCount>true</IncludeWatchCount>`;
}

// ---------- Parsers ----------

export type CallStatus = { ok: boolean; ack: string | null; error: string | null };

/** Ack is Success or Warning when the call worked. The error text is eBay's ShortMessage, never the request. */
export function callStatus(xml: string): CallStatus {
  const ack = text(tag(xml, "Ack"));
  const ok = ack === "Success" || ack === "Warning";
  return { ok, ack, error: ok ? null : text(path(xml, "Errors", "ShortMessage")) };
}

const pagination = (list: string | null) => ({
  pages: int(path(list, "PaginationResult", "TotalNumberOfPages")),
  entries: int(path(list, "PaginationResult", "TotalNumberOfEntries")),
});

/** One <Item> of ActiveList. `now` is when the response was fetched: eBay sends TimeLeft, so end = now + TimeLeft. */
function activeItem(raw: string, now: Date): Listing | null {
  const x = drop(drop(raw, "Variations"), "HighBidder");
  const itemId = itemIdOf(tag(x, "ItemID"));
  if (!itemId) return null;
  const selling = tag(x, "SellingStatus") ?? "";
  const timeLeft = text(tag(x, "TimeLeft"));
  const left = durationSeconds(timeLeft);
  const offers = int(path(x, "BestOfferDetails", "BestOfferCount"));
  const enabled = bool(path(x, "BestOfferDetails", "BestOfferEnabled"));
  return {
    itemId,
    title: text(tag(x, "Title")),
    url: itemUrl(itemId, text(path(x, "ListingDetails", "ViewItemURL"))),
    type: listingType(text(tag(x, "ListingType"))),
    price: number(tag(selling, "CurrentPrice")),
    startPrice: number(tag(x, "StartPrice")),
    currency: currencyOf(selling, "CurrentPrice") ?? currencyOf(x, "StartPrice"),
    bids: int(tag(selling, "BidCount")),
    watchers: int(tag(x, "WatchCount")),
    // An offer can only exist on a listing that takes offers; otherwise unknown until GetItem says.
    bestOfferEnabled: enabled ?? (offers != null && offers > 0 ? true : null),
    offers,
    endsAt: iso(path(x, "ListingDetails", "EndTime")) ?? (left == null ? null : new Date(now.getTime() + left * 1000).toISOString()),
    timeLeft,
    quantity: int(tag(x, "QuantityAvailable")) ?? int(tag(x, "Quantity")),
    pictureUrl: text(path(x, "PictureDetails", "GalleryURL")),
    views: null,
    cardId: null,
  };
}

export function parseActiveList(xml: string, now: Date): { listings: Listing[]; pages: number | null; entries: number | null } {
  const list = tag(xml, "ActiveList");
  if (list == null) return { listings: [], pages: null, entries: null };
  const listings = blocks(tag(list, "ItemArray") ?? "", "Item").flatMap((i) => activeItem(i, now) ?? []);
  return { listings, ...pagination(list) };
}

const endedItem = (item: string) => drop(item, "Variations");

/** UnsoldList: listings that ended without a sale. `at` = ListingDetails.EndTime. */
export function parseUnsoldList(xml: string): (EndedList & { pages: number | null }) | null {
  const list = tag(xml, "UnsoldList");
  if (list == null) return null;
  const items = blocks(tag(list, "ItemArray") ?? "", "Item").flatMap((raw): EndedRow[] => {
    const x = endedItem(raw), itemId = itemIdOf(tag(x, "ItemID"));
    if (!itemId) return [];
    return [{
      itemId, title: text(tag(x, "Title")), type: listingType(text(tag(x, "ListingType"))),
      price: number(path(x, "SellingStatus", "CurrentPrice")) ?? number(tag(x, "StartPrice")),
      quantity: int(tag(x, "Quantity")), at: iso(path(x, "ListingDetails", "EndTime")),
    }];
  });
  const p = pagination(list);
  return { days: HISTORY_DAYS, count: p.entries, items, pages: p.pages };
}

/**
 * SoldList: one row per order line. Only the <Item> block and three plain fields of the transaction are read; the
 * <Buyer> block (user id, email, postal code) is cut out before anything is parsed. `at` = Transaction.CreatedDate.
 */
export function parseSoldList(xml: string): (EndedList & { pages: number | null }) | null {
  const list = tag(xml, "SoldList");
  if (list == null) return null;
  const seen = new Set<string>();
  const items = blocks(drop(list, "Buyer"), "Transaction").flatMap((t): EndedRow[] => {
    const item = endedItem(tag(t, "Item") ?? ""), itemId = itemIdOf(tag(item, "ItemID"));
    if (!itemId) return [];
    const rest = drop(t, "Item");
    const key = text(tag(rest, "OrderLineItemID")) ?? `${itemId}-${text(tag(rest, "TransactionID")) ?? ""}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{
      itemId, title: text(tag(item, "Title")), type: listingType(text(tag(item, "ListingType"))),
      price: number(path(item, "SellingStatus", "CurrentPrice")),
      quantity: int(tag(rest, "QuantityPurchased")), at: iso(tag(rest, "CreatedDate")),
    }];
  });
  const p = pagination(list);
  return { days: HISTORY_DAYS, count: p.entries, items, pages: p.pages };
}

/** Digit runs that could be a grader's cert number (PSA certs are 7 to 9 digits; eBay item ids are 12). */
export function certCandidates(s: string | null): string[] {
  return [...new Set([...(s ?? "").matchAll(/(?<![\d.,$])\d{7,10}(?![\d.,]\d|\d)/g)].map((m) => m[0]))];
}

/** GetItem response: the few fields the list call lacks. Nothing about the seller, buyers or bidders is read. */
export function parseItemDetails(xml: string): ItemDetails {
  const x = drop(drop(drop(tag(xml, "Item") ?? "", "Variations"), "HighBidder"), "Seller");
  const specifics = blocks(tag(x, "ItemSpecifics") ?? "", "NameValueList");
  const certs = specifics.filter((s) => /cert/i.test(text(tag(s, "Name")) ?? "")).flatMap((s) => blocks(s, "Value").flatMap((v) => certCandidates(text(v))));
  const itemId = itemIdOf(tag(drop(x, "ItemSpecifics"), "ItemID"));
  const view = text(path(x, "ListingDetails", "ViewItemURL"));
  return {
    itemId,
    url: itemId && view ? itemUrl(itemId, view) : null,
    endsAt: iso(path(x, "ListingDetails", "EndTime")),
    bestOfferEnabled: bool(path(x, "BestOfferDetails", "BestOfferEnabled")),
    offers: int(path(x, "BestOfferDetails", "BestOfferCount")),
    watchers: int(tag(drop(x, "ItemSpecifics"), "WatchCount")),
    views: int(tag(drop(x, "ItemSpecifics"), "HitCount")),
    certs: [...new Set(certs)],
  };
}

// ---------- Vault match ----------

export type VaultCert = { id: string; cert: string | null };

/**
 * Exact match only: a 7-10 digit number in the title (or in a "cert" item specific) equal to a Vault card's cert.
 * No number, no card with that cert, or two different cards hit = null.
 */
export function matchCard(title: string | null, specificCerts: string[], vault: Map<string, string | null>): string | null {
  const hits = new Set<string>();
  for (const c of [...certCandidates(title), ...specificCerts]) {
    if (!vault.has(c)) continue;
    const id = vault.get(c);
    if (id == null) return null; // that cert is on two Vault rows
    hits.add(id);
  }
  return hits.size === 1 ? [...hits][0] : null;
}

/** cert -> card id; a cert carried by two cards maps to null so it never matches. */
export function certIndex(cards: VaultCert[]): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const c of cards) {
    const cert = (c.cert ?? "").replace(/\D/g, "");
    if (cert.length < 7) continue;
    m.set(cert, m.has(cert) && m.get(cert) !== c.id ? null : c.id);
  }
  return m;
}

// ---------- Orchestration (transport injected; see the route) ----------

export type Transport = (call: ReadCall, innerXml: string) => Promise<string>;
export type CollectOptions = { details?: boolean; cards?: VaultCert[] | null; now?: () => Date; concurrency?: number; detailBudgetMs?: number };

async function checked(call: Transport, name: ReadCall, inner: string): Promise<string> {
  const xml = await call(name, inner);
  const s = callStatus(xml);
  if (!s.ok) throw new Error(`eBay ${name} failed: ${s.error ?? s.ack ?? "no Ack in the response"}`);
  return xml;
}

export async function collectSellerListings(call: Transport, opts: CollectOptions = {}): Promise<SellerListings> {
  const now = opts.now ?? (() => new Date());
  const notes: string[] = [];
  let truncated = false;

  const byId = new Map<string, Listing>();
  let sold: EndedList | null = null, unsold: EndedList | null = null;
  let fetchedAt = now();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const xml = await checked(call, "GetMyeBaySelling", sellingRequest(page));
    const at = now();
    if (page === 1) {
      fetchedAt = at;
      for (const [name, parsed] of [["sold", parseSoldList(xml)], ["unsold", parseUnsoldList(xml)]] as const) {
        if (!parsed) { notes.push(`eBay returned no ${name} list for the last ${HISTORY_DAYS} days.`); continue; }
        const { pages, ...list } = parsed;
        if (name === "sold") sold = list; else unsold = list;
        if ((pages ?? 1) > 1) notes.push(`${name}: only the first ${ENTRIES_PER_PAGE} rows of ${list.count ?? "more"} are listed (count is the full number).`);
      }
    }
    const active = parseActiveList(xml, at);
    for (const l of active.listings) if (!byId.has(l.itemId)) byId.set(l.itemId, l);
    const pages = active.pages ?? 1;
    // A page that should hold listings but has none means the read is broken: fail, never return a short list as whole.
    if (active.listings.length === 0 && (page < pages || (page === 1 && (active.entries ?? 0) > 0))) {
      throw new Error(`eBay GetMyeBaySelling returned no listings on page ${page} of ${pages} (${active.entries ?? "?"} expected)`);
    }
    if (page >= pages) break;
    if (page === MAX_PAGES) {
      truncated = true;
      notes.push(`Active listings: read ${MAX_PAGES} of ${pages} pages (${byId.size} of ${active.entries ?? "?"} listings).`);
    }
  }
  const listings = [...byId.values()];

  const specificCerts = new Map<string, string[]>();
  if (opts.details) {
    const picked = listings.slice(0, MAX_DETAIL_CALLS);
    if (listings.length > picked.length) {
      truncated = true;
      notes.push(`Details (GetItem) read for the ${picked.length} listings ending soonest of ${listings.length}; the rest carry list data only.`);
    }
    let failed = 0, skipped = 0;
    const size = Math.max(1, Math.min(opts.concurrency ?? 6, 10));
    const started = now().getTime(), budget = opts.detailBudgetMs ?? DETAIL_BUDGET_MS;
    for (let i = 0; i < picked.length; i += size) {
      if (now().getTime() - started > budget) { skipped = picked.length - i; break; }
      await Promise.all(picked.slice(i, i + size).map(async (l) => {
        let d: ItemDetails;
        try { d = parseItemDetails(await checked(call, "GetItem", itemRequest(l.itemId))); } catch { failed++; return; }
        if (d.itemId !== l.itemId) { failed++; return; }
        if (d.url) l.url = d.url;
        l.endsAt = d.endsAt ?? l.endsAt;
        l.bestOfferEnabled = d.bestOfferEnabled ?? l.bestOfferEnabled;
        l.offers = d.offers ?? l.offers;
        l.watchers = d.watchers ?? l.watchers;
        l.views = d.views;
        specificCerts.set(l.itemId, d.certs);
      }));
    }
    if (failed) { truncated = true; notes.push(`Details failed for ${failed} listing(s); they carry list data only.`); }
    if (skipped) { truncated = true; notes.push(`Details not read for ${skipped} listing(s): eBay was too slow (time budget ${budget / 1000} s); they carry list data only.`); }
    notes.push("views: eBay retired the Trading API page-view counter (Item.HitCount) in Feb 2022, so views is null unless eBay sends it. Impressions and click-through need the REST Analytics API.");
  } else {
    notes.push("views is null and bestOfferEnabled is only known where offers exist: add ?details=1 (up to 60 GetItem calls) for bestOfferEnabled, exact end time and item specifics.");
  }

  if (opts.cards) {
    const index = certIndex(opts.cards);
    for (const l of listings) l.cardId = matchCard(l.title, specificCerts.get(l.itemId) ?? [], index);
  } else {
    notes.push("Vault match not available (the Vault could not be read): cardId is null for every listing.");
  }
  notes.push("null means eBay did not send the field. eBay leaves out watchers and offers when they are zero, bids on fixed-price listings, and startPrice on fixed-price listings.");
  notes.push("endsAt is eBay's EndTime where sent (details), else fetch time + eBay's TimeLeft.");

  return {
    fetchedAt: fetchedAt.toISOString(),
    counts: {
      active: listings.length,
      auctions: listings.filter((l) => l.type === "auction").length,
      fixedPrice: listings.filter((l) => l.type === "fixedPrice").length,
    },
    listings, sold, unsold, truncated, notes,
  };
}
