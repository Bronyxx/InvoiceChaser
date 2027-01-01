import 'dotenv/config';
import express from 'express';
import { exchangeStripeCode } from './stripe.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { encryptToken } from './lib/encrypt.js';
import { logger } from './lib/logger.js';
import { registry, httpRequestCounter, httpRequestDuration } from './lib/metrics.js';
import { webhookRouter } from './routes/webhook.js';
import { invoicesRouter } from './routes/invoice.js';

const app = express();

app.use("/webhooks", webhookRouter);
app.use(express.json());
app.use('/api/invoices', invoicesRouter);


const port = Number(process.env.PORT ?? process.env.port) || 3000;
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is not set');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

// ─── Middleware ───────────────────────────────────────────────────────────────

/** Record HTTP request count and latency for every route. */
app.use((req, res, next) => {
  const startMs = Date.now();

  res.on('finish', () => {
    const duration = (Date.now() - startMs) / 1000;
    const route = (req.route?.path as string | undefined) ?? req.path;
    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };
    httpRequestCounter.inc(labels);
    httpRequestDuration.observe(labels, duration);
  });

  next();
});

// ─── Health / Observability ───────────────────────────────────────────────────

/** Liveness probe — is the process alive? */
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok' });
});

/** Readiness probe — can we reach the database? */
app.get('/readyz', async (_req, res) => {
  try {
    await prisma.organization.count();
    res.json({ status: 'ok', db: 'connected' });
  } catch (err) {
    logger.error({ err }, 'Readiness check failed — database unreachable');
    res.status(503).json({ status: 'error', db: 'disconnected' });
  }
});

/** Prometheus metrics scrape endpoint. */
app.get('/metrics', async (_req, res) => {
  try {
    res.set('Content-Type', registry.contentType);
    res.send(await registry.metrics());
  } catch (err) {
    logger.error({ err }, 'Failed to collect metrics');
    res.status(500).end();
  }
});

// ─── Stripe Connect ───────────────────────────────────────────────────────────

app.get('/api/orgs/connect-stripe/start', (req, res) => {
  const clientId = process.env.STRIPE_CONNECT_CLIENT_ID;
  if (!clientId) {
    return res.status(500).json({ error: 'stripe client id is required' });
  }

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: 'read_write',
    redirect_uri: `http://localhost:${port}/callback`,
  });

  const stripeUrl = `https://connect.stripe.com/oauth/authorize?${params.toString()}`;
  return res.redirect(stripeUrl);
});

app.get('/callback', async (req, res) => {
  const code = req.query.code;
  const organizationId = req.query.state;
  if (typeof code !== 'string' || typeof organizationId !== 'string') {
    return res.status(400).send('Missing code or state');
  }
  try {
    const stripe = await exchangeStripeCode(code);
    const connection = await prisma.stripeConnection.upsert({
      where: { organizationId },
      update: { stripeAccountId: stripe.stripe_user_id, encryptedAccessToken: encryptToken(stripe.access_token) },
      create: { organizationId, stripeAccountId: stripe.stripe_user_id, encryptedAccessToken: encryptToken(stripe.access_token) },
    });
    return res.send(`Connected ${connection.stripeAccountId}. You can close this tab.`);
  } catch (err) {
    logger.error({ err }, 'Stripe connection failed');
    return res.status(400).send('Stripe connection failed');
  }
});

app.post('/api/orgs/connect-stripe', async (req, res) => {
  const { code, organizationId } = req.body as {
    code: unknown;
    organizationId: unknown;
  };

  if (typeof code !== 'string' || !code) {
    return res.status(400).json({ error: 'Authorization code is required' });
  }
  if (typeof organizationId !== 'string' || !organizationId) {
    return res.status(400).json({ error: 'Organization ID is required' });
  }

  try {
    const stripe = await exchangeStripeCode(code);
    const encryptedAccessToken = encryptToken(stripe.access_token);

    const connection = await prisma.stripeConnection.upsert({
      where: { organizationId },
      update: {
        stripeAccountId: stripe.stripe_user_id,
        encryptedAccessToken,
      },
      create: {
        organizationId,
        stripeAccountId: stripe.stripe_user_id,
        encryptedAccessToken,
      },
    });

    logger.info(
      { stripeAccountId: connection.stripeAccountId },
      'Stripe account connected',
    );

    return res.json({
      success: true,
      stripeAccountId: connection.stripeAccountId,
      scope: stripe.scope,
    });
  } catch (err) {
    logger.error({ err }, 'Stripe connection failed');
    return res.status(400).json({ error: 'Stripe connection failed' });
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(port, () => {
  logger.info({ port }, 'Server started');
});