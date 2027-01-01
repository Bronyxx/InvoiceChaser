import express, { Router } from "express";
import type Stripe from "stripe";
import stripe from "../config/stripe.js";
import { prisma } from "../lib/db.js";
import { syncInvoice, getPlatformAccountId } from "../services/stripeSync.js";

export const webhookRouter = Router();

webhookRouter.post("/stripe", express.raw({ type: "application/json" }), async (req, res) => {
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"] as string,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch {
    return res.status(400).send("Invalid signature");
  }

  // Skip events we already finished, but retry ones that failed halfway.
  const logged = await prisma.webhookEvent.upsert({
    where: { stripeEventId: event.id },
    create: { stripeEventId: event.id, type: event.type },
    update: {},
  });
  if (logged.processedAt) return res.json({ received: true, duplicate: true });

  try {
    if (event.type.startsWith("invoice.") && event.type !== "invoice.deleted") {
      const inv = event.data.object as Stripe.Invoice;
      if (inv.id) {
        await syncInvoice(inv.id, event.account ?? (await getPlatformAccountId()));
      }
    }
    await prisma.webhookEvent.update({
      where: { stripeEventId: event.id },
      data: { processedAt: new Date() },
    });
    return res.json({ received: true });
  } catch (err) {
    console.error("webhook failed", event.id, err);
    return res.status(500).send("Processing failed");   // Stripe will retry
  }
});