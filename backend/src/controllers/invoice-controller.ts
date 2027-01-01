// Method	Endpoint	Purpose
// GET	/api/invoices	List invoices with filters
// GET	/api/invoices/pending	List open invoices
// GET	/api/invoices/:id	Retrieve invoice details
// GET	/api/invoices/:id/reminders	View reminder history
// POST	/api/invoices/:id/reminders/preview	Generate a reminder draft
// POST	/api/invoices/:id/reminders	Queue a reminder, subject to validation and authorization
// POST	/api/reminders/:id/approve	Approve a draft if manual approval is enabled
// GET	/api/reminders	List reminders and their statuses
// POST	/api/webhooks/stripe	Receive Stripe webhook events


import { Request, Response } from "express";
import * as invoiceService from "../services/invoice-service.js";
import { invoiceIdParam, listInvoicesQuery } from "../validators/invoice-schema.js";

export async function list(req: Request, res: Response) {
  const query = listInvoicesQuery.parse(req.query);
  res.json(await invoiceService.listInvoices(query));
}

export async function summary(_req: Request, res: Response) {
  res.json(await invoiceService.getInvoiceSummary());
}

export async function getOne(req: Request, res: Response) {
  const { id } = invoiceIdParam.parse(req.params);
  res.json(await invoiceService.getInvoiceById(id));
}

export async function getEvents(req: Request, res: Response) {
  const { id } = invoiceIdParam.parse(req.params);
  res.json(await invoiceService.getInvoiceEvents(id));
}

export async function sync(req: Request, res: Response) {
  const { id } = invoiceIdParam.parse(req.params);
  res.json(await invoiceService.syncInvoiceById(id));
}