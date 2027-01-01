import "dotenv/config";
import { prisma } from "../src/lib/db.js";
import { syncInvoice } from "../src/services/stripeSync.js";

const [accountId, invoiceId] = process.argv.slice(2);

if (!accountId?.startsWith("acct_") || !invoiceId?.startsWith("in_")) {
  console.error("Usage: npx tsx scripts/sync-one.ts acct_XXXX in_XXXX");
  process.exit(1);
}

async function main() {
  const existing = await prisma.stripeConnection.findUnique({
    where: { stripeAccountId: accountId },
  });
  if (!existing) {
    const org = await prisma.organization.create({
      data: {
        name: "Test Organization",
        timezone: "Asia/Kolkata",
        stripeConnection: {
          create: {
            stripeAccountId: accountId,
            encryptedAccessToken: "not-used-in-dev",
          },
        },
      },
    });
    console.log("Created organization", org.id);
  }

  const synced = await syncInvoice(invoiceId, accountId);

  const full = await prisma.invoice.findUnique({
    where: { id: synced.id },
    include: { customer: true, lineItems: true, events: true },
  });
  console.log(JSON.stringify(full, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());