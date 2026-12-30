// The repo is public. Fails when a tracked file holds what Karim paid: ledger rows, or a cost with an amount in a document.
// Test data must be made up, and says so: every cost in it is a whole multiple of $5 with source "synthetic".
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = process.argv.slice(2).length ? process.argv.slice(2)
  : execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\0").filter(Boolean);
const LEDGER = new Set(["purchase", "grading_fee", "upcharge"]);
const found = [];

const ledgerRows = (v, hit) => {
  if (Array.isArray(v)) v.forEach((x) => ledgerRows(x, hit));
  else if (v && typeof v === "object") {
    if (LEDGER.has(v.kind) && "amount" in v && !(v.source === "synthetic" && Number(v.amount) % 5 === 0)) hit();
    Object.values(v).forEach((x) => ledgerRows(x, hit));
  }
};

for (const f of files) {
  if (!/\.(sql|json|csv|md|txt)$/.test(f)) continue;
  let text;
  try { text = readFileSync(f, "utf8"); } catch { continue; } // deleted in the working tree
  if (/\.json$/.test(f)) {
    let rows = 0;
    try { ledgerRows(JSON.parse(text), () => rows++); } catch { /* not JSON data */ }
    if (rows) found.push(`${f}: ${rows} purchase or fee rows`);
  } else if (/(insert\s+into|copy)\s+"?LedgerEntry/i.test(text) && /\d\.\d{2}\b/.test(text)) found.push(`${f}: writes ledger rows with amounts`);
  let cols = [];
  text.split("\n").forEach((line, i) => {
    if (/\.(md|txt)$/.test(f) && /(cost basis|\b(i|he|karim) paid)[^.|]{0,20}\$\d/i.test(line)) found.push(`${f}:${i + 1}: what was paid, with an amount`);
    const cells = line.includes("|") ? line.split("|") : f.endsWith(".csv") ? line.split(",") : null;
    if (!cells) { cols = []; return; }
    const head = cells.flatMap((c, k) => (/^\W*(my |his |total |real )?(cost|paid|purchase|purchase price|price paid|cost basis|max bid)( now)?([ _(]*usd\)?)?\W*$/i.test(c) ? [k] : []));
    if (head.length) cols = head;
    else if (cols.some((k) => /^\W*(usd )?\$?\d[\d,]*(\.\d+)?(\s*(\(.*\)|\+.*))?[\s*?_]*$/i.test(cells[k] ?? ""))) found.push(`${f}:${i + 1}: an amount in a cost column`);
  });
}

if (found.length) {
  console.error(`Private costs in a public repo:\n  ${found.join("\n  ")}\nKeep costs in Supabase or the card-mcp project. Test data uses made-up costs: multiples of $5 with source "synthetic".`);
  process.exit(1);
}
