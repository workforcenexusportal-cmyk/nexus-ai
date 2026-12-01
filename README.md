# Nexus AI

Marketing site and workspace portal for Nexus AI, an AI automation platform for industrial teams. It is a Next.js (App Router) application with a JSON API, built as a modular monolith.

## What works

- **Marketing site**: services, industries, pricing and similar pages, a lead form, a readiness assessment and a savings calculator.
- **Workspace portal** (`/client-portal`): sign in with email, workspace ID and password.
- **Workflows**: a workflow is a list of steps. Each step is an instruction carried out by the AI; a step containing only the word `approval` pauses the run until an owner or admin approves or rejects it. Runs and their step results are kept as history.
- **AI agents**: an agent is a named set of instructions. Give it a task and the result is stored.
- **Knowledge base**: add text documents, ask questions, and get answers that cite the passages used.
- **Usage**: every AI call is recorded with token counts and an estimated cost.
- **Billing**: Stripe Checkout for subscription plans, with a signature-verified webhook that keeps the workspace's subscription status up to date.
- **CRM**: website leads are pushed to HubSpot as contacts, and HubSpot lifecycle changes update the lead's status.

Every workspace API takes the tenant, user and role from the signed session cookie. Request headers and bodies are never trusted for identity.

## What to install

| Tool | Version | Needed for |
| --- | --- | --- |
| [Git](https://git-scm.com/downloads) | any recent | getting the code |
| [Node.js](https://nodejs.org/) | 22 LTS (includes npm) | everything; CI and the Dockerfile use Node 22 |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | any recent | optional: local PostgreSQL, Redis and Qdrant |

No global npm packages are required.

## Run it locally

```bash
git clone https://github.com/workforcenexusportal-cmyk/nexus-ai.git
cd nexus-ai
npm ci
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm run dev
```

Open <http://localhost:3000>. With an untouched `.env` the app keeps its data in memory (it resets on restart) and seeds a demo workflow and three demo agents.

Sign in at <http://localhost:3000/login> with workspace `demo`, email `owner@nexus.local`, password `nexus-demo`. This demo login only exists when no database is configured and `NODE_ENV` is not `production`.

To use the AI features, set `OPENAI_API_KEY` in `.env` and restart.

### With PostgreSQL, Redis and Qdrant

```bash
docker compose up -d
# in .env, uncomment DATABASE_URL, REDIS_URL and QDRANT_URL
npm run db:generate
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

The seed creates the `demo` workspace and its owner. Set `SEED_OWNER_PASSWORD` first to choose the password; outside production it defaults to `nexus-demo`. Running the seed again resets the owner's password.

> **Known issue:** `package-lock.json` pins the Prisma CLI at version 7 and `@prisma/client` at version 6, and the schema uses the version 6 style (`url` inside the `datasource` block). This combination has not been run against a database and the mismatch is likely to make the commands above fail. If it does, aligning the CLI to the client is the smaller change: `npm install --save-dev prisma@6`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | start the development server |
| `npm run build` | production build, including type checking |
| `npm start` | serve the production build |
| `npm test` | unit tests (Node's test runner through `tsx`) |
| `npm run lint` | ESLint |
| `npm run db:generate` | generate the Prisma client |
| `npm run db:migrate` | apply migrations (production) |
| `npm run db:seed` | create the demo workspace and owner |
| `npm run db:check` | validate the Prisma schema |

## Configuration

All variables are documented in [.env.example](./.env.example). The ones that switch features on:

| Variable | Enables |
| --- | --- |
| `DATABASE_URL` | persistent storage (otherwise in memory) |
| `AUTH_SECRET` | session signing; required in production |
| `OPENAI_API_KEY` | chat, workflow steps, agent tasks, knowledge base |
| `QDRANT_URL` | vector search in Qdrant (otherwise embeddings are stored in the main database and compared in process, which only suits small document sets) |
| `REDIS_URL` | rate limits shared across instances (otherwise per process) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_SCALE` | checkout and subscription status |
| `HUBSPOT_ACCESS_TOKEN`, `HUBSPOT_WEBHOOK_SECRET` | pushing leads to HubSpot and receiving lifecycle changes |

## Roles

| Role | Can do |
| --- | --- |
| `viewer` | read workflows, runs, agents, tasks and documents; ask the knowledge base; use chat |
| `operator` | viewer, plus create workflows, start runs, run agent tasks, add and delete documents, read leads |
| `admin`, `owner` | operator, plus approve or reject runs, create agents, read usage and the audit log, start checkout |

## API

All routes return `{ "data": ... }` on success and `{ "error": "CODE" }` on failure. Unless marked public, they require a session.

| Route | Methods | Notes |
| --- | --- | --- |
| `/api/auth/*` | | NextAuth: sign-in, sign-out, session |
| `/api/health` | GET | public |
| `/api/leads` | GET, POST | POST is public (website lead form) |
| `/api/assessment` | POST | public |
| `/api/workflows` | GET, POST | |
| `/api/workflows/:id/runs` | GET, POST | POST starts a run |
| `/api/workflows/:id/runs/:runId/approval` | POST | `{ "decision": "approve" \| "reject" }` |
| `/api/agents` | GET, POST | |
| `/api/agents/:id/tasks` | GET, POST | POST runs a task |
| `/api/documents` | GET, POST | POST `{ "title", "text" }` indexes a document |
| `/api/documents/:id` | DELETE | |
| `/api/knowledge` | POST | `{ "question" }` |
| `/api/ai/chat` | POST | `{ "message" }` |
| `/api/usage` | GET | last 30 days |
| `/api/audit` | GET | |
| `/api/billing` | GET, POST | POST `{ "plan" }` returns a checkout URL |
| `/api/workspaces` | GET | counts for the portal overview |
| `/api/integrations`, `/api/notifications` | GET | |
| `/api/webhooks/stripe`, `/api/webhooks/hubspot` | POST | authenticated by provider signature |

## Limitations

- Workflow runs and agent tasks execute inside the request that starts them. There is no background worker, so a run cut off by a request timeout stays in `running`.
- The knowledge base accepts plain text only; PDF and Office files are not parsed.
- There is no sign-up, user management or password reset. Users are created by the seed script or directly in the database.
- A role change takes effect at the user's next sign-in, because the role is stored in the session token (8 hours).
- Changing or cancelling a subscription is done in Stripe; the portal only starts new subscriptions.
- The AI provider is OpenAI only.

## More

- [Architecture](./docs/ARCHITECTURE.md)
- [Deploying to Vercel](./docs/VERCEL_PRODUCTION.md)
