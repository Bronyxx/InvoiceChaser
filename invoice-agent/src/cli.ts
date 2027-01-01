import { config } from "dotenv";
import pg from "pg";
import { readFile } from "node:fs/promises";
import { openAIWriter } from "./agent.js";
import { organizations } from "./invoices.js";
import { run, type Query } from "./store.js";

// npm runs commands in this package's directory. Reuse the parent app's .env.
config({ path: [".env", "../.env","backend/.env", "../backend/.env"], quiet: true });
async function main() {
  const cmd = process.argv[2];
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString)
    throw Error("Missing DATABASE_URL in InvoiceChaser/.env");
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 8000,
    statement_timeout: 30000,
  });
  try {
    await client.connect();
    if (cmd === "setup") {
      const sql = await readFile("sql/setup.sql", "utf8");
      await client.query("BEGIN;\n" + sql + "\nCOMMIT;");
      console.log("chaser.drafts is ready. No billing tables changed.");
      return;
    }
    if (cmd === "orgs" || cmd === "preview" || cmd === "review")
      await client.query("SET default_transaction_read_only=on");
    const orgs = (await client.query(organizations)).rows;
    if (cmd === "orgs") {
      console.table(orgs);
      return;
    }
    if (cmd !== "scan" && cmd !== "preview" && cmd !== "review")
      throw Error("Unknown command");
    const org =
      process.argv[3] ||
      process.env.CHASER_ORG_ID ||
      process.env.ORG_ID ||
      (orgs.length === 1 ? orgs[0].id : undefined);
    if (!orgs.length)
      throw Error("No organizations found. Check DATABASE_URL.");
    if (!org)
      throw Error("Run npm run orgs, then add -- YOUR_ORG_ID to the command.");
    const selected = orgs.find((o) => o.id === org);
    if (!selected) throw Error("Organization not found. Run npm run orgs.");
    if (!selected.remindersEnabled)
      throw Error("Reminders are disabled for this organization.");
    console.log(cmd, selected.name, selected.timezone);
    const writer = process.env.CHASER_WRITER || "template";
    if (!["template", "openai"].includes(writer))
      throw Error("CHASER_WRITER must be template or openai");
    const query: Query = async (sql, params) =>
      (await client.query(sql, params)).rows;
    const counts = await run(
      query,
      {
        org,
        mode: cmd,
        write:
          cmd !== "review" && writer === "openai" ? openAIWriter() : undefined,
      },
      (d) =>
        console.log(
          "\n" +
            d.tone +
            " | " +
            d.age +
            " days overdue | " +
            d.writer +
            "\nTo: " +
            d.recipient +
            "\nSubject: " +
            d.subject +
            "\n\n" +
            d.body,
        ),
    );
    if (!Object.keys(counts).length)
      console.log(
        cmd === "review"
          ? "No current drafts."
          : "No eligible open invoices found.",
      );
    else console.table(counts);
    if (counts["invalid invoice"] || counts["drafted fallback"])
      process.exitCode = 2;
  } finally {
    await client.end().catch(() => {});
  }
}
main().catch((e) => {
  let msg =
    e.code === "42P01"
      ? "Missing table. Check the Prisma migrations and database. For scan/review, run npm run setup first."
      : e.message;
  console.error(
    "Command failed",
    e.code || "",
    String(msg).replace(/postgres(ql)?:\/\/\S+/gi, "[redacted]"),
  );
  process.exitCode = 1;
});
