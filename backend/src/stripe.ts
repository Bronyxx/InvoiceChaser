import 'dotenv/config';

export async function exchangeStripeCode(code: string) {
  const clientId = process.env.STRIPE_CONNECT_CLIENT_ID;
  const clientSecret = process.env.STRIPE_SECRET_KEY;

  if (!clientId || !clientSecret) {
    throw new Error('Stripe configuration is missing');
  }

  const response = await fetch('https://connect.stripe.com/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `Stripe OAuth exchange failed: ${data.error_description ?? data.error}`,
    );
  }

  return data;
}