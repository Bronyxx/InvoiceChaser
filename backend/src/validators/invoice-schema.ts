import { z } from "zod";

export const listInvoicesQuery = z.object({
  status: z.enum(["draft", "open", "paid", "void", "uncollectible"]).optional(),
  overdue: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  customerId: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["dueDate", "createdAt", "amountDue"]).default("dueDate"),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export const invoiceIdParam = z.object({
  id: z.string().min(1),
});

export type ListInvoicesQuery = z.infer<typeof listInvoicesQuery>;