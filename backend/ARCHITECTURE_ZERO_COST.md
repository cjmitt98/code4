# CODE 4 — Zero-Cost Architecture Decision

Status: Proposed development architecture
Budget target: $0/month in additional required operating subscriptions
Production status: Not deployed; not approved for real employee or incident data

## Decision

Retain GitHub as the source-code repository and continue all development on the isolated `code4-ai-development` branch. Do not modify `main`, the published website, or production data without explicit approval.

Target a serverless architecture using free-tier services, subject to current provider limits and terms:

- Static frontend: Cloudflare Pages free tier.
- API/runtime: Cloudflare Workers free tier.
- Relational data: Cloudflare D1 free tier.
- Source control: existing GitHub repository.
- Domain: use the provider subdomain initially; no paid custom domain required.
- AI: no required paid model/API calls. Scenario play, branching, scoring, and reports must work with deterministic application logic and approved authored content.

Free tiers are not a service-level guarantee. The application must be designed to fail safely when quotas, storage, or request limits are reached. No automatic paid upgrades, paid resources, or spending are authorized.

## Functional approach without paid AI

The first release will use structured, management-reviewed scenario content. A scenario contains scenes, character dialogue, available officer decisions, branch conditions, consequences, terminal outcomes, and scoring criteria. The engine selects the next scene based on the officer's action and records the path taken.

The experience will not claim to provide unlimited AI-generated dialogue. An optional AI adapter may be added later, but it must be disabled by default and must never be required for core training.

## Data and security principles

- Server-side authentication and role authorization are mandatory before real use.
- Roles remain Officer, Manager, and Administrator, with least-privilege access.
- Officers can view their own records and numeric rank, not other officers' identities.
- Management access and administrator-only controls must be enforced by the API, not merely hidden in the interface.
- Store immutable scenario versions and pin each attempt to the exact version played.
- Preserve every attempt, transcript/branch path, score, review, override, and audit event.
- Never place secrets or privileged data in frontend code.
- Do not use real employee records or sensitive incident information in development fixtures.
- Property/procedure content must be sourced, reviewed, and traceable. Unknowns remain unknown; the partial starter knowledge JSON is not authoritative or complete.

## Delivery sequence

1. Inspect and document the existing prototype and backend; preserve the live website.
2. Implement and test a deterministic scenario engine using synthetic scenarios.
3. Design D1 schema for accounts, roles, scenario versions, attempts, reviews, and audit events.
4. Implement authenticated Worker API routes and server-side authorization.
5. Add management authoring, review, test-play, and publishing workflow.
6. Integrate the existing frontend against a staging environment.
7. Conduct security, access-control, data-integrity, quota, backup/export, and recovery testing.
8. Obtain explicit approval before any production deployment or use of real employee data.

## Known trade-offs and risks

- No paid AI means authored dialogue and branching rather than open-ended model-generated conversation.
- Free-tier quotas and provider terms can change; usage must be monitored.
- Free services may not provide contractual, support, retention, backup, or availability guarantees suitable for sensitive operational records.
- A $0 target cannot override security, privacy, or operational requirements. If the free architecture cannot meet a required safeguard, pause deployment rather than silently incur cost or weaken controls.
