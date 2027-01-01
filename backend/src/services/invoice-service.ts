import stripe from "../config/stripe.js"
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { NotFoundError } from "../utils/errors.js";
import { ListInvoicesQuery } from "../validators/invoice-schema.js";
import { syncInvoice } from "./stripeSync.js";

export async function listInvoices(q: ListInvoicesQuery) {
  const where: Prisma.InvoiceWhereInput = {
    status: q.overdue ? "open" : q.status,
    ...(q.overdue && { dueDate: { lt: new Date() } }),
    customerId: q.customerId,
    createdAt: { gte: q.from, lte: q.to },
    ...(q.search && {
      OR: [
        { number: { contains: q.search, mode: "insensitive" } },
        { customer: { name: { contains: q.search, mode: "insensitive" } } },
      ],
    }),
  };

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      include: { customer: { select: { id: true, name: true, email: true } } },
      orderBy: { [q.sort]: q.order },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.invoice.count({ where }),
  ]);

  return { items, total, page: q.page, limit: q.limit };
}

export async function getInvoiceSummary() {
  const [byStatus, overdue] = await Promise.all([
    prisma.invoice.groupBy({
      by: ["status", "currency"],
      _count: true,
      _sum: { amountDue: true, amountPaid: true },
    }),
    prisma.invoice.groupBy({
      by: ["currency"],
      where: { status: "open", dueDate: { lt: new Date() } },
      _count: true,
      _sum: { amountDue: true },
    }),
  ]);
  return { byStatus, overdue };
}

export async function getInvoiceById(id: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { customer: true, lineItems: true },
  });
  if (!invoice) throw new NotFoundError("Invoice not found");
  return invoice;
}

export async function getInvoiceEvents(id: string) {
  await getInvoiceById(id); // 404 if the invoice does not exist
  return prisma.invoiceEvent.findMany({
    where: { invoiceId: id },
    orderBy: { createdAt: "desc" },
  });
}

export async function syncInvoiceById(id: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    select: {
      stripeId: true,
      organization: { select: { stripeConnection: { select: { stripeAccountId: true } } } },
    },
  });
  const accountId = invoice?.organization.stripeConnection?.stripeAccountId;
  if (!invoice || !accountId) throw new NotFoundError("Invoice not found");
  return syncInvoice(invoice.stripeId, accountId);
}