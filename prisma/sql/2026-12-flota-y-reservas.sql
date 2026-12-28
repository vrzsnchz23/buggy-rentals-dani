-- Fleet planning, delivery points and the cruise calendar.
--
-- RUN THIS BEFORE DEPLOYING THE CODE THAT USES IT, in Neon's SQL editor
-- (Neon console -> your project -> SQL Editor -> paste -> Run).
-- The site that is live today ignores these columns, so running it early is
-- harmless; deploying first would break every page that reads a booking.
--
-- Additive and safe to run twice. Nothing is dropped or deleted. The one
-- UPDATE, at the end, is explained there.

ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "meetingPoint" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "meetingPointSource" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "deliveryFee" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "handedOverAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "VehicleBlock" (
  "id"          TEXT NOT NULL,
  "vehicleType" TEXT NOT NULL,
  "qty"         INTEGER NOT NULL DEFAULT 1,
  "startDate"   TIMESTAMP(3) NOT NULL,
  "endDate"     TIMESTAMP(3),
  "reason"      TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VehicleBlock_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FleetAllocation" (
  "id"          TEXT NOT NULL,
  "date"        TIMESTAMP(3) NOT NULL,
  "point"       TEXT NOT NULL,
  "vehicleType" TEXT NOT NULL,
  "qty"         INTEGER NOT NULL,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FleetAllocation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FleetAllocation_date_point_vehicleType_key"
  ON "FleetAllocation"("date", "point", "vehicleType");

CREATE TABLE IF NOT EXISTS "CruiseCall" (
  "id"         TEXT NOT NULL,
  "month"      TEXT NOT NULL,
  "date"       TIMESTAMP(3) NOT NULL,
  "departDate" TIMESTAMP(3) NOT NULL,
  "ship"       TEXT NOT NULL,
  "point"      TEXT,
  "eta"        TEXT NOT NULL,
  "etd"        TEXT NOT NULL,
  "cancelled"  BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "CruiseCall_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CruiseCall_month_idx" ON "CruiseCall"("month");
CREATE INDEX IF NOT EXISTS "CruiseCall_date_idx" ON "CruiseCall"("date");

CREATE TABLE IF NOT EXISTS "CruiseSync" (
  "month"       TEXT NOT NULL,
  "attemptedAt" TIMESTAMP(3) NOT NULL,
  "syncedAt"    TIMESTAMP(3),
  "ships"       INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CruiseSync_pkey" PRIMARY KEY ("month")
);

-- Until now, a $25 deposit was recorded as "paid", exactly like a booking paid
-- in full, so the panel could not say who still owes the balance. This relabels
-- the deposits of rentals that have not happened yet. Past rentals are left
-- alone. If you already collected the full amount for an upcoming one, open it
-- and press "Mark as paid" again.
UPDATE "Booking"
   SET "paymentStatus" = 'deposit_paid'
 WHERE "paymentMethod" = 'online_deposit'
   AND "paymentStatus" = 'paid'
   AND "rentalDate" >= date_trunc('day', now() AT TIME ZONE 'America/Cancun');
