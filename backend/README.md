# CODE 4 AI backend — development foundation

This service is isolated from the GitHub Pages frontend. It is not deployed, authenticated against a production identity provider, or connected to the live site.

## Safety boundaries
- Never put API keys, database credentials, or signing secrets in frontend code or GitHub Pages.
- Configure secrets only in the backend host's secret manager.
- Do not point production users at this service until authentication, policy validation, tests, logging, backups, and review workflows are complete.
- The model name is intentionally unset. Choose and verify a model supported by the deployed OpenAI API account before deployment.
- The starter knowledge file is a limited subset, not the full handbook or complete property reference.

## Local prerequisites
- Node.js 20+
- PostgreSQL 15+
- A valid OpenAI API key and a verified model name for server-side use

## Local setup
1. Copy `.env.example` to `.env` and fill local-only values.
2. Create a PostgreSQL database and apply `db/schema.sql`.
3. Run `npm install`.
4. Run `npm run dev`.

Authenticated routes reject requests unless the configured JWT signing secret and a valid signed token are present. The production identity provider must issue the expected `sub` and `role` claims.

## Initial route contract
- `GET /health`
- `POST /api/scenarios/start` — officer
- `POST /api/scenarios/turn` — officer
- `POST /api/scenarios/complete` — officer
- `POST /api/management/scenarios/generate` — manager/admin
- `POST /api/management/scenarios/:id/publish` — manager/admin

## Before production
This is a foundation, not a production-ready system. The next engineering passes must add:
- identity-provider integration and server-side account/role lookup;
- deterministic policy checks for critical errors (the model must not decide policy violations alone);
- schema-constrained turn responses and robust JSON parsing;
- transaction-safe attempt updates and concurrency/idempotency controls;
- immutable scenario versions pinned to each attempt;
- manager review, score overrides with audit history, and completion notifications;
- rate limits, request IDs, structured logs, monitoring, backups, retention rules, and security tests;
- complete, reviewed source-document and property-diagram retrieval with citations/traceability;
- frontend integration against a staging backend only.

No changes to the existing `index.html` or GitHub Pages deployment are part of this backend foundation.
