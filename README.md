# Furbabies

Daycare, boarding and grooming management for a single-location dog business.

Architecture and the reasoning behind it: [`docs/PLAN.md`](docs/PLAN.md).

## Layout

```
Furbabies/
├── packages/shared/   @furbabies/shared  — domain types, business rules, availability engines
├── backend/           @furbabies/backend — Fastify API, Prisma, Postgres
├── frontend/          @furbabies/frontend — Next.js, staff and customer portals
└── docs/PLAN.md
```

`packages/shared` holds everything both sides must agree on: the domain types,
the rules the API enforces and the web app previews (vaccination validity,
credit balances, pricing, cancellation policy), and the three availability
engines. Two implementations would drift, and the drift would let a booking
through it shouldn't.

## Running it

Requires Node 20.9+ and Docker.

```bash
npm install
npm run db:up                      # Postgres 17 in Docker
cp backend/.env.example backend/.env
npm run db:migrate -w @furbabies/backend
npm run db:seed                    # ~780 bookings, relative to today

npm run dev                        # API      → http://localhost:4000
npm run dev:web                    # web app  → http://localhost:3000
```

The seed is deterministic and generates dates relative to today, so the board
always has dogs on it whenever you run it.

## Current state

The API is real: Postgres, migrations, and integration tests. **The web app still
runs on its in-memory mock layer** — pointing it at the API is the next step, and
the seam for it is `frontend/src/lib/api/*`, which already returns the shapes the
API serves.

Authentication is a development stub (`backend/src/plugins/auth.ts`): two headers
stand in for a session, behind the same `requireRole` guard real auth will use.
It refuses to load with `NODE_ENV=production`.

## The three scheduling models

The heart of the domain, and why one generic "booking" abstraction doesn't work:

| | Unit | Constraint | Enforced by |
|---|---|---|---|
| **Daycare** | a day | dogs per play group | advisory lock + re-check in the transaction |
| **Grooming** | a time slot | one groomer at a time | `no_groomer_overlap` EXCLUDE constraint |
| **Boarding** | a range of nights | one run at a time | `no_kennel_overlap` EXCLUDE constraint |

Grooming and boarding conflicts are *interval overlaps*, which Postgres enforces
directly — two concurrent bookings cannot both land. Daycare capacity is a
*count*, which no constraint expresses, so that path serialises on an advisory
lock instead. See `backend/prisma/migrations/*_booking_overlap_constraints`.

The credit ledger is append-only, enforced by trigger. Balances are derived by
replaying it into expiry-ordered lots, never stored — see
`packages/shared/src/domain/credits.ts` for why naive summation goes wrong.

## Commands

| | |
|---|---|
| `npm run dev` / `npm run dev:web` | API / web app |
| `npm run db:up` / `db:down` / `db:reset` | Postgres container |
| `npm run db:migrate` / `db:seed` / `db:studio` | schema, data, browser |
| `npm test` | integration tests (own `furbabies_test` database) |
| `npm run typecheck` / `npm run lint` / `npm run build` | all workspaces |

Tests create and migrate their own database, so they never touch your seed data.
