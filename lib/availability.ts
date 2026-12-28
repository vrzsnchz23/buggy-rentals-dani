/**
 * How many vehicles are free, per type and per delivery point, on one day.
 *
 * Pure arithmetic with no database, so the booking API, the form and the fleet
 * screen cannot disagree. lib/availability-db.ts loads the inputs.
 *
 * The rules:
 *  - What exists that day is the stock minus what is out of service.
 *  - Setting aside 9 buggies for SSA does two things: SSA can sell 9, and
 *    nobody else can sell those 9.
 *  - A point with no number shares whatever is not set aside.
 *  - A point set to 0 is closed for that day.
 *  - A cruise guest who does not know the pier yet can take a car from any
 *    cruise pier, but never one set aside for a hotel or downtown.
 */
import { CRUISE_POINTS, POINT_ORDER, type BookingPoint, type PointKey } from "@/lib/points";

export type Free = Record<BookingPoint, number>;
export type DayInput = {
  stock: number;
  outOfService: number;
  /** Only the points that have a number. */
  allocated: Partial<Record<PointKey, number>>;
  booked: Partial<Record<BookingPoint, number>>;
};

const pos = (n: number) => Math.max(0, n);

export function freeOnDay({ stock, outOfService, allocated, booked }: DayInput) {
  const exists = pos(stock - outOfService);
  const b = (p: BookingPoint) => booked[p] ?? 0;
  const bookedTotal = POINT_ORDER.reduce((s, p) => s + b(p), 0) + b("unsure");
  const total = pos(exists - bookedTotal);

  const isSet = (p: PointKey) => allocated[p] !== undefined;
  const left = (p: PointKey) => pos((allocated[p] ?? 0) - b(p));

  // Not set aside for anyone. A point booked past its number (an override by
  // hand) eats into this too, or the same car would be offered twice.
  const shared = pos(
    exists - POINT_ORDER.reduce((s, p) => s + (isSet(p) ? Math.max(allocated[p] ?? 0, b(p)) : b(p)), 0)
  );
  const pierLeft = CRUISE_POINTS.reduce((s, p) => s + (isSet(p) ? left(p) : 0), 0);

  // Unsure guests use shared cars first, as long as some pier can draw on
  // them, and then the ones set aside for the piers.
  const unsure = b("unsure");
  const anyPierShares = CRUISE_POINTS.some((p) => !isSet(p));
  const unsureShared = anyPierShares ? Math.min(unsure, shared) : 0;
  const sharedFree = shared - unsureShared;
  const pierFree = pos(pierLeft - (unsure - unsureShared));

  const free = {} as Free;
  for (const p of POINT_ORDER) {
    const isPier = (CRUISE_POINTS as readonly PointKey[]).includes(p);
    free[p] = Math.min(total, isSet(p) ? (isPier ? Math.min(left(p), pierFree) : left(p)) : sharedFree);
  }
  free.unsure = Math.min(total, pierFree + (anyPierShares ? sharedFree : 0));

  return {
    /** In the fleet and working. */
    exists,
    booked: bookedTotal,
    total,
    /** Working vehicles nobody has set aside. Negative: more promised than exist. */
    unassigned: exists - POINT_ORDER.reduce((s, p) => s + (allocated[p] ?? 0), 0),
    free,
  };
}
