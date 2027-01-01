import { config } from "dotenv";
import pg from "pg";
import { source, page } from "./src/invoices.js";
config({ path: [".env", "../.env", "backend/.env", "../backend/.env"], quiet: true });

const ORG = "test2id";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const count = async () => (await db.query(source, [ORG])).rowCount ?? 0;

// 1. Rule tests: each change should make the invoices ineligible
const inv = (set: string) => `UPDATE "Invoice" SET ${set} WHERE "organizationId"='${ORG}'`;
const cases = {
  paid: inv(`"paidAt"=now()`),
  notOpen: inv(`status='void'`),
  noDueDate: inv(`"dueDate"=NULL`),
  zeroBalance: inv(`"amountPaid"="amountDue"`),
  paused: inv(`"remindersPaused"=true`),
  orgDisabled: `UPDATE "Organization" SET "remindersEnabled"=false WHERE id='${ORG}'`,
  noEmail: `UPDATE "Customer" SET email='' WHERE "organizationId"='${ORG}'`,
};
const base = await count();
if (!base) throw Error("Need at least one eligible invoice");
let passed = 0;
for (const [name, sql] of Object.entries(cases)) {
  await db.query("BEGIN");
  await db.query(sql);
  const ok = (await count()) === 0;
  await db.query("ROLLBACK");
  passed += Number(ok);
  console.log(ok ? "PASS" : "FAIL", name);
}
console.log(`${passed}/${Object.keys(cases).length} rules passed`);

// 2. Speed: add 10,000 copies, page through them all, repeat 20 times
await db.query("BEGIN");
await db.query(`
  INSERT INTO "Invoice"
  SELECT (jsonb_populate_record(i, jsonb_build_object(
    'id','bench-'||g, 'stripeId','bench-'||g, 'number','BENCH-'||g))).*
  FROM "Invoice" i, generate_series(1,10000) g
  WHERE i.id = (SELECT id FROM (${source}) e LIMIT 1)`, [ORG]);
const times: number[] = [];
let total = 0;
for (let run = 0; run < 20; run++) {
  const start = performance.now();
  let cursor: string | null = null;
  total = 0;
  while (true) {
    const { rows }: { rows: any[] } = await db.query(page(true), [ORG, cursor]);
    if (!rows.length) break;
    total += rows.length;
    cursor = rows.at(-1).bill.id;
  }
  times.push(performance.now() - start);
}
await db.query("ROLLBACK");
times.sort((a, b) => a - b);
console.log({ invoices: total, medianMs: Math.round(times[10]), p95Ms: Math.round(times[18]) });
await db.end();