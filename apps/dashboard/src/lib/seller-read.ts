/**
 * E1: the read-only secret for the seller listings endpoint. SELLER_READ_TOKEN (set in Vercel, never in git) opens
 * exactly one thing: GET /api/seller/listings. It is not the cron secret and not the admin token, so a scheduled
 * agent that holds it can read the owner's listings and do nothing else. Web Crypto only: runs in the edge
 * middleware and in the node route handler.
 */
export const SELLER_READ_PATH = "/api/seller/listings";

const enc = new TextEncoder();

/**
 * True only for GET on the exact path with `Authorization: Bearer <SELLER_READ_TOKEN>`. An unset or empty token
 * never authorises. Constant-time: compares SHA-256 digests, so neither length nor a matching prefix leaks.
 */
export async function sellerReadAuthorized(method: string, pathname: string, authorization: string | null | undefined, token: string | undefined): Promise<boolean> {
  if (method !== "GET" || pathname !== SELLER_READ_PATH) return false;
  if (!token || !token.trim() || !authorization) return false;
  const [a, b] = await Promise.all([authorization, `Bearer ${token}`].map((x) => crypto.subtle.digest("SHA-256", enc.encode(x))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
