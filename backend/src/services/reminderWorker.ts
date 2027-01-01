import { prisma } from "../lib/db.js";
import { sendEmail } from "./emailSender.js";
import { renderReminder, type Tone } from "./reminderTemplate.js";

// Step N becomes due once the invoice is this many days overdue.
const STEPS: readonly { sequence: number; minDaysOverdue: number; tone: Tone }[] = [
  { sequence: 1, minDaysOverdue: 1, tone: "polite" },
  { sequence: 2, minDaysOverdue: 7, tone: "firm" },
  { sequence: 3, minDaysOverdue: 15, tone: "final" },
];

const MIN_GAP_DAYS = 3;          // never send two reminders closer than this
const STALE_CLAIM_MINUTES = 15;  // a pending claim older than this is considered crashed
const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "P2002";

function formatMoney(minorUnits: number, currency: string) {
  const code = currency.toUpperCase();
  const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: code });
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
  return fmt.format(minorUnits / 10 ** digits);
}

// Creates the pending row. Returns null if another run already owns this step.
async function claim(invoiceId: string, step: (typeof STEPS)[number], daysOverdue: number, now: Date) {
  try {
    return await prisma.reminder.create({
      data: {
        invoiceId,
        sequence: step.sequence,
        tone: step.tone,
        status: "pending",
        daysOverdue,
        scheduledFor: now,
        claimedAt: now,
        attempts: 1,
      },
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
  }

  // A row for this step exists. Take it over only if it is stuck or failed with attempts left.
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MINUTES * 60_000);
  const taken = await prisma.reminder.updateMany({
    where: {
      invoiceId,
      sequence: step.sequence,
      OR: [
        { status: "pending", claimedAt: { lt: staleBefore } },
        { status: "failed", attempts: { lt: MAX_ATTEMPTS } },
      ],
    },
    data: { status: "pending", claimedAt: now, attempts: { increment: 1 }, error: null },
  });
  if (taken.count === 0) return null;
  return prisma.reminder.findUnique({
    where: { invoiceId_sequence: { invoiceId, sequence: step.sequence } },
  });
}

export async function runReminderCycle(now = new Date()) {
  const summary = { checked: 0, sent: 0, skipped: 0, failed: 0 };

  const invoices = await prisma.invoice.findMany({
    where: {
      status: "open",
      remindersPaused: false,
      dueDate: { lt: now },
      reminderCount: { lt: STEPS.length },
      organization: { remindersEnabled: true },
    },
    include: {
      customer: true,
      organization: { select: { name: true, senderEmail: true } },
    },
    orderBy: { dueDate: "asc" },
    take: BATCH_SIZE,
  });

  for (const inv of invoices) {
    summary.checked++;

    const step = STEPS[inv.reminderCount];
    if (!step || !inv.dueDate) continue;

    const daysOverdue = Math.floor((now.getTime() - inv.dueDate.getTime()) / DAY_MS);
    if (daysOverdue < step.minDaysOverdue) { summary.skipped++; continue; }

    if (inv.lastRemindedAt && now.getTime() - inv.lastRemindedAt.getTime() < MIN_GAP_DAYS * DAY_MS) {
      summary.skipped++;
      continue;
    }

    const email = inv.customer.email?.toLowerCase();
    if (!email) {
      console.log(`[worker] ${inv.number ?? inv.id}: customer has no email, skipping`);
      summary.skipped++;
      continue;
    }

    const suppressed = await prisma.emailSuppression.findUnique({
      where: { organizationId_email: { organizationId: inv.organizationId, email } },
    });
    if (suppressed) {
      console.log(`[worker] ${inv.number ?? inv.id}: ${email} is suppressed (${suppressed.reason}), skipping`);
      summary.skipped++;
      continue;
    }

    const reminder = await claim(inv.id, step, daysOverdue, now);
    if (!reminder) { summary.skipped++; continue; }

    try {
      const { subject, body } = renderReminder(step.tone, {
        customerName: inv.customer.name,
        orgName: inv.organization.name,
        invoiceNumber: inv.number,
        amount: formatMoney(inv.amountDue - inv.amountPaid, inv.currency),
        dueDate: inv.dueDate.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
        daysOverdue,
        payUrl: inv.hostedInvoiceUrl,
      });

      const result = await sendEmail({ to: email, from: inv.organization.senderEmail, subject, body });
      const sentAt = new Date();

      await prisma.$transaction([
        prisma.reminder.update({
          where: { id: reminder.id },
          data: { status: "sent", subject, body, sentAt, providerMessageId: result.messageId },
        }),
        prisma.invoice.update({
          where: { id: inv.id },
          data: { reminderCount: { increment: 1 }, lastRemindedAt: sentAt },
        }),
        prisma.invoiceEvent.create({
          data: {
            invoiceId: inv.id,
            type: "reminder_sent",
            data: { sequence: step.sequence, tone: step.tone, dryRun: result.dryRun },
          },
        }),
      ]);
      summary.sent++;
    } catch (e) {
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: "failed", error: String(e).slice(0, 500) },
      });
      console.error(`[worker] ${inv.number ?? inv.id} failed`, e);
      summary.failed++;
    }
  }

  return summary;
}