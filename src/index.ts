import 'dotenv/config';
import express from "express";
import { exchangeStripeCode } from './stripe.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { encryptToken } from './lib/encrypt.js';

const app= express();
app.use(express.json());
const port=Number(process.env.port) ||3000;
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is not set');
}

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({
  adapter,
});

app.get('/api/orgs/connect-stripe/start',(req,res)=>{
    const clientId= process.env.STRIPE_CONNECT_CLIENT_ID;
    if(!clientId){
        return res.status(500).json({error:"stripe client id is required"})
    }
const params= new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: 'read_write',
    redirect_uri: `http://localhost:${port}/callback`,
})

const stripeUrl = `https://connect.stripe.com/oauth/authorize?${params.toString()}`;
return res.redirect(stripeUrl)
})

app.post('/api/orgs/connect-stripe', async (req, res) => {
  const { code ,organizationId} = req.body;

  if (typeof code !== 'string' || !code) {
    return res.status(400).json({
      error: 'Authorization code is required',
    });
  }
  if (typeof organizationId !== 'string' || !organizationId) {
  return res.status(400).json({
    error: 'Organization ID is required',
  });
}

 try {
  const stripe = await exchangeStripeCode(code);

  const encryptedAccessToken = encryptToken(stripe.access_token);

  const connection = await prisma.stripeConnection.upsert({
    where: {
      organizationId,
    },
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

  console.log(
    'Stripe account connected:',
    connection.stripeAccountId
  );

  return res.json({
    success: true,
    stripeAccountId: connection.stripeAccountId,
    scope: stripe.scope,
  });
} catch (error) {
  console.error('Stripe connection failed:', error);

  return res.status(400).json({
    error: 'Stripe connection failed',
  });
}
})



app.listen(port,()=>{
    console.log(`running on ${port}`)
})