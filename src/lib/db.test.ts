import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { encryptToken } from './encrypt.js';

/**
 * Integration tests — require a real PostgreSQL database.
 *
 * In CI: the INTEGRATION=true env var is set by the workflow alongside a
 *         postgres service container, so these tests always run in CI.
 * Locally: `docker compose up -d postgres && INTEGRATION=true npm test`
 *           (or just `npm test` to run unit tests only — integration is skipped).
 *
 * Using a dedicated opt-in flag instead of inferring from DATABASE_URL prevents
 * false failures when .env exists on disk but postgres isn't actually running.
 */
const isIntegration = process.env.INTEGRATION === 'true';

describe.skipIf(!isIntegration)('Integration: StripeConnection DB operations', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    prisma = new PrismaClient({ adapter });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates an Organization record', async () => {
    const org = await prisma.organization.create({
      data: { name: 'Test Org — Integration' },
    });

    expect(org.id).toBeTruthy();
    expect(org.name).toBe('Test Org — Integration');

    // cleanup
    await prisma.organization.delete({ where: { id: org.id } });
  });

  it('upserts a StripeConnection and returns correct fields', async () => {
    const org = await prisma.organization.create({
      data: { name: 'Upsert Test Org' },
    });

    const fakeToken = 'sk_test_fake_token_for_integration';
    const encryptedToken = encryptToken(fakeToken);

    // First upsert — creates
    const created = await prisma.stripeConnection.upsert({
      where: { organizationId: org.id },
      update: {},
      create: {
        organizationId: org.id,
        stripeAccountId: 'acct_test_integration',
        encryptedAccessToken: encryptedToken,
      },
    });

    expect(created.organizationId).toBe(org.id);
    expect(created.stripeAccountId).toBe('acct_test_integration');
    expect(created.encryptedAccessToken).not.toBe(fakeToken);

    // Second upsert — updates
    const updated = await prisma.stripeConnection.upsert({
      where: { organizationId: org.id },
      update: { stripeAccountId: 'acct_test_updated' },
      create: {
        organizationId: org.id,
        stripeAccountId: 'acct_test_updated',
        encryptedAccessToken: encryptedToken,
      },
    });

    expect(updated.id).toBe(created.id);
    expect(updated.stripeAccountId).toBe('acct_test_updated');

    // cleanup — cascade deletes the connection too
    await prisma.organization.delete({ where: { id: org.id } });
  });
});
