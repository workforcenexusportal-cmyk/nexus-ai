# Nexus AI production architecture

## Runtime

- Next.js App Router is the web application and API gateway.
- PostgreSQL is the system of record. The Prisma schema in `prisma/schema.prisma` is tenant-first.
- Redis is the queue, cache, rate-limit store, and idempotency store.
- Qdrant stores embeddings for tenant-scoped retrieval.
- Blob storage stores source documents and generated artifacts.
- AI provider adapters route requests to OpenAI, Azure OpenAI, Anthropic, Gemini, or a private model.

## Tenant isolation

Every domain row carries `tenantId`. Production queries must derive tenant identity from a verified session, never a client-provided header. PostgreSQL row-level security should be enabled for regulated workloads. Region is a tenant property and controls storage and inference routing.

## API domains

Implemented:

- `/api/auth/*`: NextAuth credentials sign-in and session (email, workspace and password)
- `/api/leads`: lead capture and listing, with HubSpot sync for website leads
- `/api/workflows`, `/api/workflows/:id/runs`, `/api/workflows/:id/runs/:runId/approval`: orchestration
- `/api/agents`, `/api/agents/:id/tasks`: agent runtime
- `/api/ai/chat`: AI gateway
- `/api/documents`, `/api/knowledge`: document and RAG layer
- `/api/usage`: token usage and estimated cost
- `/api/billing`, `/api/webhooks/stripe`: subscriptions
- `/api/webhooks/hubspot`: CRM events
- `/api/audit`: governance and compliance
- `/api/health`: readiness and liveness

Planned: SSO, MFA and SCIM under `/api/auth/*`; `/api/contacts` and `/api/opportunities`; `/api/ai/embeddings`.

## Security baseline

- Auth.js session and verified tenant membership
- RBAC plus resource-level ABAC
- Secure, httpOnly, same-site cookies
- Redis-backed rate limiting and idempotency keys
- Zod validation at every boundary
- KMS/Key Vault-managed secrets
- TLS everywhere and encrypted database/blob storage
- Immutable audit export to SIEM
- Prompt injection, data exfiltration, and tool permission checks in the AI gateway

## Event model

Domain events are emitted after transaction commit: `lead.created`, `workflow.created`, `workflow.run.completed`, `agent.task.completed`, `document.indexed`, `subscription.updated`. Workers consume events idempotently, retry with exponential backoff, and dead-letter after bounded attempts.

## Scale path

The web tier remains stateless and scales horizontally. Heavy work moves to workers. PostgreSQL uses connection pooling, read replicas, partitioned audit/usage tables, and point-in-time recovery. Qdrant is sharded by region and tenant collection. Services can begin as a modular monolith and split along the documented API domains when load or team ownership requires it.

## Production checklist

Done in code:

- Tenant, user and role come only from the verified session (`src/lib/auth.ts`); request headers are not trusted.
- Storage goes through `src/lib/store.ts`, which uses Prisma when `DATABASE_URL` is set.
- Stripe and HubSpot webhooks verify the provider signature and process each event once.

Still to do:

1. Set all values in `.env.example` through a managed secret store.
2. Align the Prisma CLI and client versions, create the initial migration, and run migrations in CI/CD before application rollout.
3. Move workflow runs and agent tasks from inline execution to queue workers, and emit the domain events described above.
4. Add user management: sign-up or invitations, password reset, and SSO.
5. Enable PostgreSQL row-level security for regulated workloads.
6. Configure OpenTelemetry, error tracking, backups, and incident alerts.
