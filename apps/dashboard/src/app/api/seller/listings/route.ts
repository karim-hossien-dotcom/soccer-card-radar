import { NextResponse } from "next/server";
import { supabase } from "@soccer-card-radar/db";
import { requireAdmin } from "@/lib/admin";
import { sellerReadAuthorized } from "@/lib/seller-read";
import { fetchAll } from "@/lib/fetch-all";
import { collectSellerListings, xmlEscape, type ReadCall, type VaultCert } from "@/lib/seller-listings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Each eBay call gets this long; a timeout fails the request (list call) or that listing's details (GetItem). */
const EBAY_TIMEOUT_MS = 15_000;

/**
 * E1: GET /api/seller/listings — the owner's live eBay listings for the eBay agent. READ-ONLY: the Trading API calls
 * are GetMyeBaySelling and (only with ?details=1 or ?views=1, at most 60) GetItem; the Vault is read for cert -> card
 * id; nothing is written anywhere. Same request pattern as api/snipe/wins (Auth'n'Auth token in RequesterCredentials).
 */
function transport(token: string) {
  return async (name: ReadCall, inner: string): Promise<string> => {
    const body = `<?xml version="1.0" encoding="utf-8"?><${name}Request xmlns="urn:ebay:apis:eBLBaseComponents"><RequesterCredentials><eBayAuthToken>${xmlEscape(token)}</eBayAuthToken></RequesterCredentials>${inner}</${name}Request>`;
    let res: Response, xml: string;
    try {
      res = await fetch("https://api.ebay.com/ws/api.dll", {
        method: "POST", body, cache: "no-store", signal: AbortSignal.timeout(EBAY_TIMEOUT_MS),
        headers: { "Content-Type": "text/xml", "X-EBAY-API-COMPATIBILITY-LEVEL": "1349", "X-EBAY-API-CALL-NAME": name, "X-EBAY-API-SITEID": "0" },
      });
      xml = await res.text();
    } catch (e) {
      const timedOut = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
      throw new Error(timedOut ? `eBay ${name} timed out after ${EBAY_TIMEOUT_MS / 1000} s` : `eBay ${name} could not be reached`);
    }
    if (!res.ok && !/<Ack>/.test(xml)) throw new Error(`eBay ${name} failed: HTTP ${res.status}`);
    return xml;
  };
}

/** Vault certs for the exact match. A failed read is not fatal: listings come back with cardId null and a note. */
async function vaultCerts(): Promise<VaultCert[] | null> {
  try {
    const r = await fetchAll<VaultCert>((a, b) => supabase.from("Card").select("id, cert").not("cert", "is", null).order("id").range(a, b));
    return r.error ? null : r.data;
  } catch {
    return null;
  }
}

/**
 * GET. Allowed: `Authorization: Bearer <SELLER_READ_TOKEN>` (the scheduled agent), or a page of this site in a
 * logged-in browser (same-site Origin/Referer), or x-admin-token with a session. ?details=1 (alias ?views=1) adds
 * GetItem data.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!(await sellerReadAuthorized(req.method, url.pathname, req.headers.get("authorization"), process.env.SELLER_READ_TOKEN))) {
    const denied = requireAdmin(req);
    if (denied) return denied;
  }
  const token = process.env.EBAY_USER_TOKEN;
  if (!token) return NextResponse.json({ status: "failed", error: "EBAY_USER_TOKEN is not set" }, { status: 502 });
  const q = url.searchParams;
  const details = q.get("details") === "1" || q.get("views") === "1";
  try {
    const cards = await vaultCerts();
    const out = await collectSellerListings(transport(token), { details, cards });
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Only eBay's ShortMessage or an HTTP status reaches here; the token can never be in it, but strip it anyway.
    return NextResponse.json({ status: "failed", error: (e as Error).message.split(token).join("[token]") }, { status: 502 });
  }
}
