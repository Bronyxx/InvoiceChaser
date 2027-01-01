import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { run, type Query } from "../src/store.js";
import { organizations } from "../src/invoices.js";
import type { Draft } from "../src/agent.js";

test("Prisma-style PostgreSQL billing data", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("test/fixture.sql", "utf8"));
  const query: Query = async (sql, params) =>
    (await db.query<Record<string, unknown>>(sql, params)).rows;
  const org = "org";
  const scan = () => run(query, { org, mode: "scan" });
  const review = () => run(query, { org, mode: "review" });
  await t.test(
    "Preview works before setup, with read-only access. Check time zone, balance, holds, tones and tenant boundaries.",
    async () => {
      assert.equal((await query(organizations, [])).length, 2);
      const drafts: Draft[] = [];
      await db.exec("BEGIN READ ONLY");
      const result = await run(query, { org, mode: "preview" }, (d) =>
        drafts.push(d),
      );
      await db.exec("ROLLBACK");
      assert.deepEqual(result, {
        "preview polite": 2,
        "preview firm": 2,
        "preview final": 1,
        "not due": 1,
        "five-day cooldown": 2,
      });
      assert.deepEqual(
        drafts.map((d) => [d.subject.split(" | ")[1], d.age, d.tone]),
        [
          ["Invoice INV-eight", 8, "firm"],
          ["Invoice in_late", 31, "final"],
          ["Invoice INV-seven", 7, "polite"],
          ["Invoice INV-thirty", 30, "firm"],
          ["Invoice INV-today", 0, "polite"],
        ],
      );
      for (const d of drafts) {
        assert.match(d.body, /INR 400\./);
        assert.equal(d.recipient, "sam@example.com");
      }
      assert.match(drafts[4].body, /is due today/);
    },
  );
  await t.test("Setup, two scans, review and no new mail jobs", async () => {
    const setup = await readFile("sql/setup.sql", "utf8");
    await db.exec(setup);
    await db.exec(setup);
    assert.equal((await scan())["drafted template"], 5);
    assert.equal((await scan())["already drafted"], 5);
    assert.equal((await review()).reviewable, 5);
    assert.equal((await query('SELECT * FROM "Reminder"', [])).length, 2);
  });
  await t.test(
    "Hide stale balances. Recheck payment during composition.",
    async () => {
      await db.exec(`UPDATE "Invoice" SET "amountPaid"=200 WHERE id='eight'`);
      assert.equal((await review()).reviewable, 4);
      const counts = await run(query, {
        org,
        mode: "scan",
        write: async () => {
          await db.exec(`UPDATE "Invoice" SET status='paid' WHERE id='eight'`);
          return "Could you please confirm the expected payment date?";
        },
      });
      assert.equal(counts["changed or duplicate"], 1);
      assert.equal((await review()).reviewable, 4);
    },
  );
  await t.test("Organization switch disables drafts", async () => {
    await db.exec(
      `UPDATE "Organization" SET "remindersEnabled"=false WHERE id='org'`,
    );
    assert.deepEqual(await review(), {});
    await db.exec(
      `UPDATE "Organization" SET "remindersEnabled"=true WHERE id='org'`,
    );
  });
  await t.test("Pagination past 100 invoices and invalid emails", async () => {
    await db.exec(`INSERT INTO "Invoice"(id,number,"dueDate") SELECT 'row'||n,'I'||n,now()-interval '2 days' FROM generate_series(1,101) n;
    UPDATE "Customer" SET email='invalid' WHERE id='bad';`);
    const counts = await run(query, { org, mode: "preview" });
    assert.equal(counts["preview polite"], 103);
    assert.equal(counts["invalid invoice"], 1);
  });
});
