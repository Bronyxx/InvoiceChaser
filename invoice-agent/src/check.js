import { config } from "dotenv";
import pg from "pg";
config({ path: [".env", "../.env", "backend/.env", "../backend/.env"], quiet: true });

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const { rows } = await db.query(`
  SELECT i.number,
    i.status = 'open' AS status_open,
    i."paidAt" IS NULL AS not_paid,
    i."dueDate" IS NOT NULL AS has_due_date,
    i."amountDue" > i."amountPaid" AND i."amountPaid" >= 0 AS has_balance,
    o."remindersEnabled" AS reminders_on,
    NOT i."remindersPaused" AS not_paused,
    c."organizationId" = i."organizationId" AS customer_same_org,
    NULLIF(btrim(c.email), '') IS NOT NULL AS has_email,
    NOT EXISTS (SELECT 1 FROM public."EmailSuppression" s
      WHERE s."organizationId" = o.id AND lower(btrim(s.email)) = lower(btrim(c.email))) AS not_suppressed,
    NOT EXISTS (SELECT 1 FROM public."InboundReply" b
      WHERE b."invoiceId" = i.id AND b."handledAt" IS NULL
      AND b.classification IN ('dispute','already_paid')) AS no_blocking_reply,
    NOT EXISTS (SELECT 1 FROM public."Reminder" r
      WHERE r."invoiceId" = i.id AND (r.status = 'pending' OR (r.status = 'sent' AND r."sentAt" IS NULL))) AS no_pending_reminder
  FROM public."Invoice" i
  LEFT JOIN public."Organization" o ON o.id = i."organizationId"
  LEFT JOIN public."Customer" c ON c.id = i."customerId"
  WHERE i."organizationId" = $1`, ["test2id"]);
console.log(rows);
await db.end();