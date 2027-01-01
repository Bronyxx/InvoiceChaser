import "dotenv/config";
import stripe from "../src/config/stripe.js";

// Optional: pass acct_... for a connected account. No argument uses your own test account.
const arg = process.argv[2];
const opts = arg?.startsWith("acct_") ? { stripeAccount: arg } : undefined;

async function main() {

  const own = await stripe.accounts.retrieve();
  console.log("Your account id:", own.id);
  const customer = await stripe.customers.create(
    { name: "Test Client Pvt Ltd", email: "client@example.com" },
    opts,
  );

  await stripe.invoiceItems.create(
    { customer: customer.id, amount: 120000, currency: "usd", description: "Website maintenance, November" },
    opts,
  );

  const draft = await stripe.invoices.create(
    {
      customer: customer.id,
      collection_method: "send_invoice",
      days_until_due: 7,
      auto_advance: false,
      pending_invoice_items_behavior: "include",
    },
    opts,
  );

  const invoice = await stripe.invoices.finalizeInvoice(draft.id, {}, opts);
  console.log("Invoice id:   ", invoice.id);
  console.log("Status:       ", invoice.status);
  console.log("Amount due:   ", invoice.amount_due, invoice.currency);
  console.log("Hosted URL:   ", invoice.hosted_invoice_url);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});