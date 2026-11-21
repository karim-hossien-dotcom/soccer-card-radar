// comp-guard CLI: `pnpm -s --filter @soccer-card-radar/shared comp-guard <input.json>`
// or `node packages/shared/bin/comp-guard.ts <input.json>`. Prints { ok, errors, warnings } as JSON.
// Exit 0 when ok, 1 when not ok (the CardComp is not written), 2 on usage, read or parse errors.
// R3: `comp-guard --proposal <input.json>` prints { guardOk, guardErrors } instead (warnings included, code "warn:<code>"):
// the ProposedComp columns, ready to paste
// into the row (pricing queue, migration 20261120_price_queue.sql). Same input and exit codes.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compGuardPolicy } from "../src/comp-guard.ts";

const fail = (error: string) => {
  process.stdout.write(JSON.stringify({ error }) + "\n");
  process.exit(2);
};

const args = process.argv.slice(2);
const proposal = args[0] === "--proposal";
const arg = proposal ? args[1] : args[0];
if (!arg) fail("usage: comp-guard [--proposal] <input.json>");
// pnpm runs scripts in the package dir; resolve against the caller's cwd.
const file = resolve(process.env.INIT_CWD ?? process.cwd(), arg!);
let json: unknown;
try {
  json = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  fail(`cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`);
}
const result = compGuardPolicy(json);
// --proposal (Karim, Nov 20 2026): warnings (photo-checked, outlier overrides ...) go into guardErrors too, their code
// prefixed "warn:"; only errors make guardOk false.
const out = proposal
  ? { guardOk: result.ok, guardErrors: [...result.errors, ...result.warnings.map((w) => ({ ...w, code: `warn:${w.code}` }))] }
  : result;
process.stdout.write(JSON.stringify(out, null, 2) + "\n");
process.exit(result.ok ? 0 : 1);
