# Vercel production activation

## 1. Import the repository

Import `workforcenexusportal-cmyk/nexus-ai` into Vercel. Framework preset: Next.js. Build command is already configured in `vercel.json`.

## 2. Configure variables

Required for persistent production data:

- `DATABASE_URL`: pooled PostgreSQL connection string
- `AUTH_SECRET`: generated secret, minimum 32 random characters
- `SEED_OWNER_PASSWORD`: password for the workspace owner created by the seed (only needed when seeding)

Recommended:

- `NEXT_PUBLIC_APP_URL`: production URL; used for checkout redirects and HubSpot signature checks
- `NEXTAUTH_URL`: production URL; Vercel detects it automatically, other hosts need it set
- `PUBLIC_TENANT_ID`: workspace that receives website leads (defaults to `demo`)
- `REDIS_URL`
- `QDRANT_URL`
- `QDRANT_API_KEY`
- `OPENAI_API_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_SCALE`: recurring price ids for the plans sold through checkout
- `HUBSPOT_ACCESS_TOKEN`
- `HUBSPOT_WEBHOOK_SECRET`: client secret of the HubSpot app that sends the webhooks

## 3. Database

Run locally or in CI after installing dependencies:

```bash
npm run db:generate
npx prisma migrate dev --name init
npm run db:seed
```

For production, use a migration job or:

```bash
npm run db:migrate
```

Never expose `DATABASE_URL`, provider keys, webhook secrets, or `AUTH_SECRET` as `NEXT_PUBLIC_*` variables.

## 4. Webhooks

- Stripe: point a webhook endpoint at `https://YOUR_DOMAIN/api/webhooks/stripe` for `checkout.session.completed` and the `customer.subscription.*` events, and put its signing secret in `STRIPE_WEBHOOK_SECRET`.
- HubSpot: point the app's webhook target at `https://YOUR_DOMAIN/api/webhooks/hubspot` and subscribe to contact property changes for `lifecyclestage`. `NEXT_PUBLIC_APP_URL` must match the domain HubSpot calls, because the URL is part of the signature.

Both endpoints reject requests without a valid provider signature and process each event once. Without the secrets set they answer 503.

## 5. Smoke checks

```bash
curl https://YOUR_DOMAIN/api/health      # 200 {"status":"ok",...}
curl https://YOUR_DOMAIN/api/workflows   # 401 {"error":"UNAUTHENTICATED"} without a session
```

Then sign in at `/login` and open `/client-portal`.

Without `DATABASE_URL` the app keeps its data in memory, which is for local development only: on Vercel each instance would have its own copy and lose it on restart.
