# Furbabies — Daycare & Grooming Management Platform

Framework plan. Greenfield. Two audiences (staff/admin, customer), two service lines
(capacity-based daycare, resource-based grooming), and recurring revenue (plans + credit packs).

---

## 1. Scope

**Admin / staff**
- Day view: who's booked, who's on-site, who's overdue for pickup
- Check-in / check-out board (tablet-first)
- Calendar + drag-to-reschedule for grooming
- Dog + customer records, vaccination compliance, incident notes
- Capacity and groomer schedule configuration
- Payments, refunds, outstanding balances, plan management
- Reports: occupancy, revenue, no-shows, plan churn

**Customer**
- Register, add dogs, upload vaccination records, sign waiver
- See real availability and book daycare days / grooming appointments
- Buy a monthly or annual plan, or a package of daycare days
- See remaining credits, upcoming bookings, history, invoices
- Cancel/reschedule within policy; manage card on file

---

## 2. The two scheduling models (this drives everything)

These are genuinely different problems and should not be forced into one algorithm.

**Daycare — capacity-based**
- Unit of booking is a *day* (or half-day), not a time slot
- Constraint is total dogs on-site, often segmented (small/large play group, staff-to-dog ratio)
- Availability = `capacity(date, group) - confirmed_bookings(date, group)`
- Overbooking is the failure mode → needs a transactional capacity check

**Grooming — resource-based**
- Unit of booking is a *time slot* assigned to a specific groomer
- Duration varies by service × dog size/coat (a doodle full groom ≠ a beagle bath)
- Availability = groomer shift windows − existing appointments − buffers, filtered by
  groomer skill and dog size
- Double-booking a groomer is the failure mode

**Recommendation:** one `Booking` table with a `type` discriminator (`DAYCARE` | `GROOMING`)
and a nullable `resource_id`. They share status lifecycle, check-in, payment, and
notifications — only the *availability query* differs. Two tables would duplicate 80% of logic.

---

## 3. Domain model

```
User            id, email, role (OWNER|ADMIN|STAFF|CUSTOMER), auth fields
CustomerProfile user_id, phone, address, stripe_customer_id, waiver_signed_at
StaffProfile    user_id, title, skills[], is_groomer, color (for calendar)

Dog             customer_id, name, breed, size_group, weight, dob, sex, is_fixed,
                photo_url, temperament_notes, feeding_instructions, medications,
                vet_name, vet_phone, is_active
Vaccination     dog_id, type (RABIES|DHPP|BORDETELLA|FLU), expires_on,
                document_url, verified_by, verified_at
EmergencyContact dog_id | customer_id, name, phone, relationship

Service         name, category, base_duration_min, duration_by_size{}, base_price,
                price_by_size{}, requires_resource, is_active
AddOn           name, price, duration_min           -- nail trim, teeth, de-shed
CapacityRule    weekday | specific_date, size_group, max_dogs
Shift           staff_id, weekday | specific_date, start_time, end_time
Blackout        date_range, reason                  -- holidays, closures

Booking         type, customer_id, dog_id, service_id, resource_id?,
                starts_at, ends_at, status, price_snapshot, notes, source
BookingAddOn    booking_id, addon_id, price_snapshot
Attendance      booking_id, checked_in_at/by, checked_out_at/by, area,
                belongings, mood_notes, incident_flag
WaitlistEntry   customer_id, dog_id, desired_date, service_id, status

Plan            name, interval (MONTHLY|ANNUAL), price, included_credits,
                rollover_policy, discount_pct, perks
Subscription    customer_id, plan_id, stripe_subscription_id, status,
                current_period_start/end, cancel_at
CreditPack      name, credit_count, price, expires_after_days
CreditLedger    customer_id, delta, reason, source_type, source_id,
                expires_on, created_at        -- append-only

Invoice         customer_id, status, subtotal, tax, total, stripe_ref
InvoiceLine     invoice_id, description, amount, booking_id?
Payment         invoice_id, amount, method, stripe_payment_intent_id, status
AuditLog        actor_id, action, entity, entity_id, before, after, at
```

### Why the credit ledger is append-only
Don't store `credits_remaining: 12` on the customer. Store immutable entries
(`+12` on plan renewal, `-1` on booking, `+1` on in-policy cancel, `-3` on expiry)
and derive the balance. You get a free audit trail, correct behavior under concurrent
bookings, and you can answer "why does she think she has 4 days left?" — which you
*will* be asked. Cache the balance in a materialized column updated in the same
transaction if reads get hot.

---

## 4. Key workflows

### Booking (customer)
1. Pick dog → service → date
2. Availability query (branches on service type)
3. Validate: vaccinations current *on the service date*, waiver signed, dog active,
   no unpaid balance over threshold
4. Price it: apply plan discount → determine payment source
5. **Transaction:** re-check capacity/slot with a row lock → insert booking →
   write credit ledger entry or create payment intent → commit
6. Confirmation email/SMS

### Payment source resolution (order matters)
```
1. Subscription credits, soonest-expiring first
2. Purchased pack credits, soonest-expiring first
3. Card on file / Stripe Checkout
4. Fall back to "pay at pickup" (admin-created bookings only)
```

### Check-in (staff, tablet)
Search or tap today's list → verify vaccinations not expired → confirm belongings and
special instructions → mark `CHECKED_IN`. Dog appears on the on-site board with a
running clock.

### Check-out
Mark `CHECKED_OUT` → auto-calculate late fee if past closing → settle any balance →
optional "report card" (photo + notes) sent to owner.

### Status lifecycle
```
REQUESTED ─→ CONFIRMED ─→ CHECKED_IN ─→ CHECKED_OUT ─→ COMPLETED
     │            │
     └→ WAITLISTED└→ CANCELLED | NO_SHOW
```

---

## 5. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript | One codebase for both portals, server actions keep booking logic server-side |
| DB | PostgreSQL | Needs real transactions + row locks for capacity |
| ORM | Prisma or Drizzle | Prisma for speed of iteration; Drizzle if you want raw SQL control |
| Auth | Auth.js (magic link + password) or Clerk | Clerk is faster to stand up with roles; Auth.js is cheaper long-term |
| Payments | Stripe — Checkout, Billing, Customer Portal | Subscriptions and card-on-file are solved problems; **webhooks are the source of truth** |
| UI | Tailwind + shadcn/ui | Fast, accessible defaults |
| Files | S3 or UploadThing | Vaccination docs, dog photos |
| Email/SMS | Resend + Twilio | Confirmations, reminders, "your dog is ready" |
| Jobs | Vercel Cron / QStash | Reminders, credit expiry, no-show sweep, plan renewal reconciliation |
| Hosting | Vercel + managed Postgres (Neon/Supabase) | Minimal ops |

Never store card data. Stripe tokens only — that keeps you out of PCI scope.

---

## 6. Application structure

```
app/
  (marketing)/              public site, services, pricing
  (customer)/
    dashboard/              upcoming bookings, credit balance
    book/                   availability picker + checkout
    dogs/                   profiles, vaccination uploads
    billing/                plan, invoices, card management
  (admin)/
    today/                  on-site board, arrivals, departures
    calendar/               grooming schedule, drag-to-reschedule
    bookings/
    customers/  dogs/
    plans/  payments/
    settings/               capacity, services, hours, staff shifts
  api/
    webhooks/stripe/
    cron/
lib/
  availability/             daycare.ts, grooming.ts  ← core engine, heavily tested
  billing/                  credits.ts, pricing.ts, stripe.ts
  booking/                  create.ts, cancel.ts, policy.ts
  auth/                     roles, route guards
```

---

## 7. Build order

**Phase 0 — Foundations**
Repo, schema, migrations, auth with the three roles, seed data (services, capacity, a
couple of staff).

**Phase 1 — Core booking**
Availability engine for both types. Admin creates bookings manually. Admin calendar +
day list. *No payments yet* — prove the scheduling logic first.

**Phase 2 — Check-in / check-out**
Tablet board, attendance records, on-site count, late-pickup calculation.

**Phase 3 — One-off payments**
Stripe Checkout per booking, invoices, webhook handling, refunds.

**Phase 4 — Plans & credits**
Plan definitions, Stripe subscriptions, credit ledger, renewal top-ups, expiry job,
payment-source resolution.

**Phase 5 — Customer portal**
Self-service booking, dog profiles, vaccination upload, billing history, cancellation
within policy.

**Phase 6 — Notifications**
Confirmations, 24h reminders, vaccination-expiring warnings, ready-for-pickup.

**Phase 7 — Reports**
Occupancy trends, revenue by service, no-show rate, plan retention.

**Later:** waitlist auto-promotion, report cards with photos, retail/POS, boarding
(overnight is a different capacity model), multi-location, recurring standing bookings
("every Tue/Thu").

Ship Phases 0–2 and the business can already run on it.

---

## 8. Things that will bite you

1. **Double-booking.** Two parents booking the last Saturday spot at the same instant.
   Fix: `SELECT ... FOR UPDATE` on a per-date capacity counter row inside the booking
   transaction, or a unique partial index on the grooming slot. Do not check-then-insert.
2. **Timezones.** Store UTC, but business hours, "today's board," and capacity rules are
   all in *shop local time*. Bookings near midnight and DST transitions are where this
   breaks.
3. **Vaccination validity is date-relative.** A dog cleared today may be expired for a
   booking three weeks out. Validate against the *service date*, and re-check at check-in.
4. **Cancellation policy.** Define the window (e.g. 24h) up front: inside it, the credit
   is forfeited; outside, it's returned to the ledger. Encode as policy config, not
   scattered conditionals.
5. **Stripe webhooks are the truth.** Never mark a subscription active from the client
   redirect. Make handlers idempotent — Stripe retries.
6. **Recurring bookings.** Many daycare customers come the same days weekly. Retrofitting
   this is painful; at minimum leave a `recurrence_group_id` on `Booking` now.
7. **Half-days and grooming-during-daycare.** A dog can be a daycare guest *and* have a
   groom that day. One dog, overlapping bookings — make sure capacity counts it once.
8. **Deletion vs deactivation.** Never hard-delete dogs or customers; history and
   incident records must survive.

---

## 9. Open decisions

- **Boarding (overnights)?** Different capacity model — worth knowing now.
- **Single location or multi?** Adding `location_id` later is a wide migration.
- **Plan mechanics:** does a monthly plan grant N days, unlimited days, or a discount %?
  Do unused credits roll over, and is there a cap?
- **Deposits for grooming?** Common for no-show protection.
- **Who takes payment at the door** — is there a physical card reader (Stripe Terminal)
  or is everything card-on-file?
