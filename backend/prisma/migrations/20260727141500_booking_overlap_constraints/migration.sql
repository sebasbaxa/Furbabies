-- Structural guarantees that application code cannot provide.
--
-- `docs/PLAN.md` §8.1: two parents booking the last Saturday slot at the same
-- instant must not both succeed. Checking availability then inserting is a
-- race no matter how careful the service layer is, because another transaction
-- can commit between the check and the insert.
--
-- For groomers and kennels the conflict is an interval overlap, which Postgres
-- can enforce directly with an EXCLUDE constraint. Two concurrent inserts then
-- cannot both land: one commits, the other fails with a serialisation error the
-- API maps to 409.
--
-- Daycare capacity is a *count*, which no constraint expresses, so that path
-- uses an advisory lock inside the booking transaction instead — see
-- `src/services/bookingService.ts`.

-- Needed to mix an equality column (the resource id) with a range column in one
-- GiST index. Ships with Postgres as a standard contrib module.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Only these statuses hold a resource. Cancellations and no-shows release it,
-- and a waitlist entry never held one, so those rows must be free to overlap.
ALTER TABLE "bookings"
  ADD CONSTRAINT "no_groomer_overlap"
  EXCLUDE USING gist (
    "groomerId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (
    "groomerId" IS NOT NULL
    AND "status" IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'COMPLETED')
  );

-- Half-open ranges matter most here: a boarding stay ending on the 5th and
-- another starting on the 5th share no night and must not collide.
ALTER TABLE "bookings"
  ADD CONSTRAINT "no_kennel_overlap"
  EXCLUDE USING gist (
    "kennelId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (
    "kennelId" IS NOT NULL
    AND "status" IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'COMPLETED')
  );

-- A dog cannot be in two places at once, whatever the booking type. Catches
-- double-booking the same dog for overlapping grooming and boarding.
ALTER TABLE "bookings"
  ADD CONSTRAINT "no_dog_overlap"
  EXCLUDE USING gist (
    "dogId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE (
    "type" <> 'DAYCARE'
    AND "status" IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'COMPLETED')
  );

-- ---------------------------------------------------------------------------
-- Append-only credit ledger
-- ---------------------------------------------------------------------------
--
-- The balance is derived by replaying the ledger, so a rewritten or deleted row
-- silently changes history and every balance computed from it. Convention is
-- not enough; the database refuses.
--
-- Corrections are made by appending a compensating MANUAL_ADJUSTMENT entry,
-- which is what an audit trail is for.

CREATE OR REPLACE FUNCTION reject_credit_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION
    'credit_ledger_entries is append-only: % is not permitted. Append a compensating MANUAL_ADJUSTMENT entry instead.',
    TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER credit_ledger_no_update
  BEFORE UPDATE ON "credit_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_ledger_mutation();

CREATE TRIGGER credit_ledger_no_delete
  BEFORE DELETE ON "credit_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_ledger_mutation();
