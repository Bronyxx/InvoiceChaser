import { createAgent, type Writer, type Draft } from "./agent.js";
import { page, save } from "./invoices.js";
import { Invoice, decide } from "./policy.js";
import {source} from "./invoices.js"
import { randomUUID } from "node:crypto";

const claim = `INSERT INTO chaser.claims VALUES ($1,$2,$3, now()+interval '60 seconds')
  ON CONFLICT (org,invoice_id) DO UPDATE SET owner=excluded.owner, expires_at=excluded.expires_at
  WHERE chaser.claims.expires_at < now() RETURNING invoice_id`;
const release = `DELETE FROM chaser.claims WHERE org=$1 AND invoice_id=$2 AND owner=$3`;
const recheck = `SELECT to_jsonb(i) AS bill, d.revision FROM (${source}) i
  LEFT JOIN chaser.drafts d ON d.org=i.org AND d.invoice_id=i.id
  WHERE i.org=$1 AND i.id=$2`;

export type Query = (
  sql: string,
  values: unknown[],
) => Promise<Record<string, unknown>[]>;
export type Options = {
  org: string;
  mode: "preview" | "scan" | "review";
  write?: Writer;
};

export async function run(
  query: Query,
  options: Options,
  show?: (d: Draft) => void,
) {
  const owner = randomUUID();
  const { org, mode, write } = options;
  const agent = createAgent(write);
  const counts: Record<string, number> = {};
  function count(reason: string) {
    counts[reason] = (counts[reason] || 0) + 1;
  }
  let cursor: string | null = null;
  for (;;) {
    const rows = await query(page(mode === "preview"), [org, cursor]);
    if (!rows.length) break;
    for (const row of rows) {
      const raw = row.bill as Record<string, unknown>;
      if (typeof raw.id !== "string" || raw.id === cursor)
        throw Error("Invoice query requires a unique text id per organization");
      cursor = raw.id;
      const parsed = Invoice.safeParse(raw);
      if (!parsed.success) {
        count("invalid invoice");
        continue;
      }
      const bill = parsed.data;
      const today = raw.today as string;
      const saved = row.saved as Record<string, string> | null;
      if (mode === "review") {
        const plan = decide(bill, today);
        if (
          saved &&
          typeof plan !== "string" &&
          plan.revision === saved.revision
        ) {
          show?.({
            ...plan,
            subject: saved.subject,
            recipient: saved.recipient,
            body: saved.body,
            writer: saved.writer,
          });
          count("reviewable");
        }
        continue;
      }
            const claiming = mode === "scan";
      if (claiming && !(await query(claim, [org, bill.id, owner])).length) {
        count("claimed elsewhere");
        continue;
      }
      try {
        let fresh = raw, current = bill, existing = saved?.revision ?? null;
        if (claiming) {
          // The page may be old, so check again now that we own the invoice.
          const [r] = await query(recheck, [org, bill.id]);
          if (!r) { count("no longer eligible"); continue; }
          fresh = r.bill as Record<string, unknown>;
          current = Invoice.parse(fresh);
          existing = (r.revision as string | null) ?? null;
        }
        const state = await agent.invoke({
          bill: current, today: fresh.today as string, existing,
        });
        if (state.skip) { count(state.skip); continue; }
        const d = state.draft;
        if (mode === "preview") {
          show?.(d);
          count("preview " + d.tone);
          continue;
        }
        const result = await query(save, [
          org, current.id, JSON.stringify(fresh), d.revision, d.tone,
          d.age, d.writer, d.recipient, d.subject, d.body,
        ]);
        count(result.length ? "drafted " + d.writer : "changed or duplicate");
      } finally {
        if (claiming) await query(release, [org, bill.id, owner]);
      }
    }
    if (rows.length < 100) break;
  }
  return counts;
}
