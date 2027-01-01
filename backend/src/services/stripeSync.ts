import stripe from "../config/stripe.js";
import { prisma } from "../lib/db.js";
import { NotFoundError } from "../utils/errors.js";
import type { InvoiceStatus } from "../generated/prisma/enums.js";

let platformAccountId: string | undefined;

export async function getPlatformAccountId() {
  platformAccountId ??= (await stripe.accounts.retrieve(null)).id;
  console.log(platformAccountId);
  return platformAccountId;

  }
  


// Your own account needs no Stripe-Account header, a connected account does.
async function requestOptions(stripeAccountId: string) {
  return stripeAccountId === (await getPlatformAccountId())
    ? undefined
    : { stripeAccount: stripeAccountId };
}

const toDate = (unix?: number | null) => (unix ? new Date(unix * 1000) : null);



const KNOWN_STATUSES: readonly string[] = ["draft", "open", "paid", "uncollectible", "void"];

function toStatus(s: string | null): InvoiceStatus {
  const v = s ?? "draft";
  if (!KNOWN_STATUSES.includes(v)) throw new Error(`Unknown Stripe invoice status: ${v}`);
  return v as InvoiceStatus;
}

// Fetches the invoice from Stripe and saves it to Postgres.
// Webhook order does not matter, because we always read the current state from Stripe.
export async function syncInvoice(stripeInvoiceId: string, stripeAccountId: string) {
  const connection = await prisma.stripeConnection.findUnique({
    where: { stripeAccountId },
    select: { organizationId: true },
  });
  if (!connection) throw new NotFoundError("Unknown Stripe account");
  const { organizationId } = connection;

 const si = await stripe.invoices.retrieve(
    stripeInvoiceId,
    { expand: ["customer"] },
    await requestOptions(stripeAccountId),
  );

  const cust = si.customer;
  if (!cust || typeof cust === "string" || ("deleted" in cust && cust.deleted)) {
    throw new Error(`Invoice ${si.id} has no usable customer`);
  }

  const status = toStatus(si.status);

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { organizationId_stripeId: { organizationId, stripeId: cust.id } },
      create: {
        organizationId,
        stripeId: cust.id,
        name: cust.name ?? cust.email ?? "Unknown",
        email: cust.email,
      },
      update: { name: cust.name ?? cust.email ?? "Unknown", email: cust.email },
    });

    const existing = await tx.invoice.findUnique({
      where: { stripeId: si.id },
      select: { status: true },
    });

    const data = {
      organizationId,
      customerId: customer.id,
      number: si.number,
      status,
      currency: si.currency,
      amountDue: si.amount_due,
      amountPaid: si.amount_paid,
      dueDate: toDate(si.due_date),
      paidAt: toDate(si.status_transitions?.paid_at),
      hostedInvoiceUrl: si.hosted_invoice_url,
      lastSyncedAt: new Date(),
    };

    const invoice = await tx.invoice.upsert({
      where: { stripeId: si.id },
      create: { stripeId: si.id, ...data },
      update: data,
    });

    await tx.invoiceLineItem.deleteMany({ where: { invoiceId: invoice.id } });
    await tx.invoiceLineItem.createMany({
      data: si.lines.data.map((l) => ({
        invoiceId: invoice.id,
        stripeId: l.id,
        description: l.description,
        quantity: l.quantity ?? 1,
        amount: l.amount,
      })),
    });

    if (!existing) {
      await tx.invoiceEvent.create({
        data: { invoiceId: invoice.id, type: "created", data: { source: "stripe_sync" } },
      });
    } else if (existing.status !== status) {
      await tx.invoiceEvent.create({
        data: { invoiceId: invoice.id, type: "status_changed", data: { from: existing.status, to: status } },
      });
    }

    // Once an invoice is no longer open, any reminder still waiting is pointless.
    if (status !== "open") {
      await tx.reminder.updateMany({
        where: { invoiceId: invoice.id, status: "pending" },
        data: { status: "skipped" },
      });
    }

    return invoice;
  });
}