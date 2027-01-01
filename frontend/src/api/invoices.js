// API layer for the invoices router.
//
// Assumed mount point: app.use("/api/invoices", invoicesRouter)
// Override with VITE_API_URL (for example http://localhost:3000/api).
const BASE = import.meta.env.VITE_API_URL ?? "/api";

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* response had no JSON body */
    }
    throw new Error(message);
  }
  return res.json();
}

const pick = (obj, ...keys) => {
  for (const k of keys) if (obj[k] != null) return obj[k];
  return undefined;
};

// Accepts ISO strings, Date strings or Stripe unix seconds.
const toISODate = (v) => {
  if (v == null) return null;
  const d = typeof v === "number" ? new Date(v * 1000) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/**
 * THE ONE PLACE TO ADJUST FIELD NAMES.
 * Maps whatever the backend returns to the shape the UI uses:
 * { id, number, client, amount, currency, issueDate, dueDate, status }
 *
 * Assumptions (Stripe style, camelCase or snake_case both accepted):
 * - amounts are in minor units (paise/cents), so they are divided by 100
 * - status is a Stripe status: draft | open | paid | uncollectible | void
 */
export function normalizeInvoice(raw) {
  const stripeStatus = String(pick(raw, "status") ?? "open").toLowerCase();
  const minor = pick(raw, "total", "amountDue", "amount_due") ?? 0;

  return {
    id: pick(raw, "id", "stripeInvoiceId", "stripe_invoice_id"),
    number: pick(raw, "number", "invoiceNumber") ?? String(raw.id).slice(-8),
    client:
      pick(raw, "customerName", "customer_name", "customerEmail", "customer_email") ??
      "Unknown customer",
    amount: minor / 100,
    currency: String(pick(raw, "currency") ?? "inr").toUpperCase(),
    issueDate: toISODate(pick(raw, "createdAt", "created", "issueDate")),
    dueDate: toISODate(pick(raw, "dueDate", "due_date")),
    status: stripeStatus === "paid" ? "paid" : "pending",
    stripeStatus,
  };
}

// The list endpoint may return an array or an envelope such as { data: [...] }.
const HIDDEN = new Set(["draft", "void"]);

export async function fetchInvoices() {
  const all = [];
  let page = 1;
  for (;;) {
    const body = await request(`/invoices?page=${page}&limit=100`);
    all.push(...body.items);
    if (body.items.length === 0 || all.length >= body.total) break;
    page += 1;
  }
  return all
    .map(normalizeInvoice)
    .filter((inv) => !HIDDEN.has(inv.stripeStatus));
}

export async function fetchInvoice(id) {
  const body = await request(`/invoices/${encodeURIComponent(id)}`);
  return normalizeInvoice(body?.data ?? body?.invoice ?? body);
}

// Asks the backend to re-pull this invoice from Stripe.
export function syncInvoice(id) {
  return request(`/invoices/${encodeURIComponent(id)}/sync`, { method: "POST" });
}

// Not used yet: I have not seen the response shape of /summary.
export function fetchSummary() {
  return request("/invoices/summary");
}
