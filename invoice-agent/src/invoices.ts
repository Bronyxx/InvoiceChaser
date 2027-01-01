// Prisma's default PostgreSQL names and UTC timestamp(3) columns.
// Use the same eligibility query for preview, scan, review and the pre-save check.
export const organizations =
  'SELECT id,name,timezone,"remindersEnabled" FROM public."Organization" ORDER BY id';
export const source = `
SELECT i."organizationId" AS org, i.id,
       COALESCE(NULLIF(btrim(i.number),''), i."stripeId") AS ref,
       c.name AS contact, btrim(c.email) AS email, upper(i.currency) AS currency,
       (i."amountDue" - i."amountPaid")::text AS balance,
       to_char((i."dueDate" AT TIME ZONE 'UTC') AT TIME ZONE o.timezone, 'YYYY-MM-DD') AS due,
       to_char(current_timestamp AT TIME ZONE o.timezone,'YYYY-MM-DD') AS today,
       to_char((greatest(i."lastRemindedAt", (
          SELECT max(r."sentAt") FROM public."Reminder" r
          WHERE r."invoiceId"=i.id AND r.status='sent'
       )) AT TIME ZONE 'UTC') AT TIME ZONE o.timezone, 'YYYY-MM-DD') AS reminded
FROM public."Invoice" i
JOIN public."Organization" o ON o.id=i."organizationId"
JOIN public."Customer" c ON c.id=i."customerId" AND c."organizationId"=o.id
WHERE i."organizationId"=$1 AND i.status='open' AND i."paidAt" IS NULL
  AND i."dueDate" IS NOT NULL AND i."amountDue">i."amountPaid" AND i."amountPaid">=0
  AND o."remindersEnabled" AND NOT i."remindersPaused"
  AND NULLIF(btrim(c.email),'') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public."EmailSuppression" s
    WHERE s."organizationId"=o.id AND lower(btrim(s.email))=lower(btrim(c.email)))
  AND NOT EXISTS (SELECT 1 FROM public."InboundReply" b
    WHERE b."invoiceId"=i.id AND b."handledAt" IS NULL
      AND b.classification IN ('dispute','already_paid'))
  AND NOT EXISTS (SELECT 1 FROM public."Reminder" r
    WHERE r."invoiceId"=i.id AND (r.status='pending' OR (r.status='sent' AND r."sentAt" IS NULL)))
`;
export function page(preview: boolean) {
  return `SELECT to_jsonb(i) AS bill, ${preview ? "NULL" : "to_jsonb(d)"} AS saved
    FROM (${source}) i
    ${preview ? "" : "LEFT JOIN chaser.drafts d ON d.org=i.org AND d.invoice_id=i.id"}
    WHERE ($2::text IS NULL OR i.id > $2)
    ORDER BY i.id LIMIT 100`;
}
export const save = `INSERT INTO chaser.drafts
 (org,invoice_id,revision,tone,age_at_creation,writer,recipient,subject,body)
 SELECT i.org,i.id,$4,$5,$6,$7,$8,$9,$10 FROM (${source}) i
 WHERE i.org=$1 AND i.id=$2 AND to_jsonb(i)=$3::jsonb
 ON CONFLICT(org,invoice_id) DO UPDATE SET
 (revision,tone,age_at_creation,writer,recipient,subject,body,created_at)=
 (excluded.revision,excluded.tone,excluded.age_at_creation,excluded.writer,
 excluded.recipient,excluded.subject,excluded.body,now())
 WHERE chaser.drafts.revision<>excluded.revision RETURNING invoice_id`;
