import { config } from "dotenv";
import pg from "pg";
import { run, type Query } from "./src/store.ts";
import { source, save } from "./src/invoices.ts";
config({ path: [".env", "../.env", "backend/.env", "../backend/.env"], quiet: true });

const ORG = "test2id", N = 500, BENCH = "chaser_bench";
const url = new URL(process.env.DATABASE_URL!);
const original = url.pathname.slice(1);
if (original === BENCH) throw Error("DATABASE_URL already points to the bench DB");
const connect = async (name: string) => {
  const u = new URL(url); u.pathname = "/" + name;
  const c = new pg.Client({ connectionString: u.toString() });
  await c.connect();
  return c;
};

// Fresh copy of your database. Your original is not modified.
const admin = await connect("postgres");
await admin.query(`DROP DATABASE IF EXISTS ${BENCH}`);
await admin.query(`CREATE DATABASE ${BENCH} TEMPLATE "${original}"`);
await admin.end();

const db = await connect(BENCH);
await db.query(`
  INSERT INTO "Invoice"
  SELECT (jsonb_populate_record(i, jsonb_build_object(
    'id','bench-'||g, 'stripeId','bench-'||g, 'number','BENCH-'||g))).*
  FROM "Invoice" i, generate_series(1,${N}) g
  WHERE i.id = (SELECT id FROM (${source}) e LIMIT 1)`, [ORG]);

for (const workers of [1, 5, 10, 25, 50]) {
  await db.query(`TRUNCATE chaser.drafts`);
  await db.query(`UPDATE "Invoice" SET "paidAt"=NULL WHERE id LIKE 'bench-%'`);
  const eligible = (await db.query(source, [ORG])).rowCount!;
  const paid = new Set<string>();
  let generated = 0;
  const clients = await Promise.all(Array.from({ length: workers }, () => connect(BENCH)));
  const start = performance.now();
  await Promise.all(clients.map((c) => {
    const query: Query = async (sql, params) => {
      if (sql === save) {
        generated++;
        await new Promise((r) => setTimeout(r, 100 + Math.random() * 400));
        const id = params[1] as string;
        if (id.startsWith("bench-") && id.endsWith("0")) {
          await c.query(`UPDATE "Invoice" SET "paidAt"=now() WHERE id=$1`, [id]);
          paid.add(id);
        }
      }
      return (await c.query(sql, params)).rows;
    };
    return run(query, { org: ORG, mode: "scan" });
  }));
  const seconds = (performance.now() - start) / 1000;
  await Promise.all(clients.map((c) => c.end()));

  const r = (await db.query(`
    SELECT count(*)::int AS drafts,
      (count(*) - count(DISTINCT (d.org, d.invoice_id)))::int AS duplicates,
      count(*) FILTER (WHERE i."paidAt" IS NOT NULL)::int AS stale
    FROM chaser.drafts d JOIN "Invoice" i ON i.id=d.invoice_id`)).rows[0];
  console.log({ workers, ...r, missed: eligible - paid.size - r.drafts,
    generated, wasted: generated - r.drafts - paid.size, seconds: Math.round(seconds) });
}
await db.end();