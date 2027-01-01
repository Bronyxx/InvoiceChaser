-- Only the columns the query touches. Used in temporary PGlite tests.
CREATE TYPE "InvoiceStatus" AS ENUM ('draft','open','paid','uncollectible','void');
CREATE TYPE "ReminderStatus" AS ENUM ('pending','sent','failed','skipped');
CREATE TYPE "ReplyClass" AS ENUM ('dispute','already_paid','other');
CREATE TABLE "Organization"(id text primary key, name text,timezone text,"remindersEnabled" boolean);
CREATE TABLE "Customer"(id text primary key,"organizationId" text,name text,email text);
CREATE TABLE "Invoice"(id text primary key,"organizationId" text DEFAULT 'org',"customerId" text DEFAULT 'c',
"stripeId" text, number text,status "InvoiceStatus" DEFAULT 'open',currency text DEFAULT 'inr',"amountDue" int DEFAULT 500,
"amountPaid" int DEFAULT 100,"dueDate" timestamp(3),"paidAt" timestamp(3),"lastRemindedAt" timestamp(3),"remindersPaused" boolean DEFAULT false);
CREATE TABLE "Reminder"("invoiceId" text,status "ReminderStatus","sentAt" timestamp(3));
CREATE TABLE "InboundReply"("invoiceId" text,classification "ReplyClass","handledAt" timestamp(3));
CREATE TABLE "EmailSuppression"("organizationId" text, email text);
INSERT INTO "Organization" VALUES ('org','Studio','Asia/Kolkata',true),('other','Other','UTC',true);
INSERT INTO "Customer" VALUES ('c','org','Sam','sam@example.com'),('bad','org','T',null),('deny','org','Test','BLOCK@example.com'),('other','other','Sam','sam@example.com');
INSERT INTO "EmailSuppression" VALUES ('org','block@example.com'),('other','sam@example.com');
-- 18:45 UTC on the previous date is 00:15 in India on the due date.
INSERT INTO "Invoice"(id,number,"stripeId","dueDate")
SELECT id, 'INV-'||id, 'in_'||id, (now() AT TIME ZONE 'Asia/Kolkata')::date - age - interval '5 hours 15 minutes'
FROM (values ('today',0),('seven',7),('eight',8),('thirty',30),('late',31),('future',-1),
('pause',3),('noemail',3),('deny',3),('cool',3),('sent',3),('queue',3),('dispute',3),('claimed',3),
('paid',3),('zero',3),('nodue',3),('void',3),('draft',3),('uncollectible',3),('paidAt',3),('foreign',3),('mismatch',3)) AS cases(id,age);
UPDATE "Invoice" SET number=NULL WHERE id='late';
UPDATE "Invoice" SET status=id::"InvoiceStatus" WHERE id IN ('paid','void','draft','uncollectible');
UPDATE "Invoice" SET "paidAt"=now() WHERE id='paidAt';
UPDATE "Invoice" SET "customerId"='other' WHERE id IN ('foreign','mismatch');
UPDATE "Invoice" SET "organizationId"='other' WHERE id='foreign';
UPDATE "Invoice" SET "customerId"='deny' WHERE id='deny';
UPDATE "Invoice" SET "customerId"='bad' WHERE id='noemail';
UPDATE "Invoice" SET "remindersPaused"=true WHERE id='pause';
UPDATE "Invoice" SET "amountPaid"=500 WHERE id='zero';
UPDATE "Invoice" SET "lastRemindedAt"=now() AT TIME ZONE 'UTC' WHERE id='cool';
UPDATE "Invoice" SET "dueDate"=NULL WHERE id='nodue';
INSERT INTO "Reminder" VALUES ('queue','pending',NULL),('sent','sent',now() AT TIME ZONE 'UTC');
INSERT INTO "InboundReply" VALUES ('dispute','dispute',NULL),('claimed','already_paid',NULL),('seven','dispute',now());
