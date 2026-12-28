/**
 * Dates and payment rules, shared by the form and the server.
 *
 * Rental dates are calendar days, handled as "YYYY-MM-DD" and stored at UTC
 * midnight. "Today" is always Cozumel's: the server runs in UTC, where the
 * next day starts at 7 PM island time — exactly when tomorrow gets planned.
 */
import { VEHICLES, DEPOSIT_PER_VEHICLE, type CartItem, type VehicleType } from "@/lib/utils";

export const DAY_MS = 86_400_000;

export function cozumelToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Cancun",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isDateKey(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === v;
}

export const keyToDate = (key: string) => new Date(`${key}T00:00:00.000Z`);
export const dateToKey = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
export const addDays = (key: string, n: number) => dateToKey(new Date(+keyToDate(key) + n * DAY_MS));
export const daysFrom = (a: string, b: string) => Math.round((+keyToDate(b) - +keyToDate(a)) / DAY_MS);

/** Days charged. Tuesday to Friday is three; a same-day rental is one. */
export function rentalDays(start: string, end?: string | null) {
  return end ? Math.max(1, daysFrom(start, end)) : 1;
}

/**
 * Paying it all in cash is a last-minute option: today or tomorrow. Earlier
 * than that, nothing holds the guest to the booking while the car is held for
 * them, so it takes a deposit.
 */
export const CASH_MAX_DAYS_AHEAD = 1;
export function cashAllowed(rentalDate: string, today: string = cozumelToday()) {
  if (!rentalDate) return false;
  const ahead = daysFrom(today, rentalDate);
  return ahead >= 0 && ahead <= CASH_MAX_DAYS_AHEAD;
}

export const MAX_RENTAL_DAYS = 60;

/** Priced from the config, never from what the browser sent. */
export function priceItems(raw: unknown, days: number): CartItem[] {
  if (!Array.isArray(raw)) return [];
  const qty = new Map<VehicleType, number>();
  for (const i of raw as Array<{ type?: unknown; qty?: unknown }>) {
    if (typeof i?.type !== "string" || !Object.hasOwn(VEHICLES, i.type)) continue;
    const n = Math.floor(Number(i.qty));
    if (n > 0) qty.set(i.type as VehicleType, (qty.get(i.type as VehicleType) ?? 0) + n);
  }
  return [...qty].map(([type, n]) => ({
    type,
    qty: n,
    unitPrice: VEHICLES[type].price,
    subtotal: VEHICLES[type].price * n * days,
  }));
}

export const depositFor = (items: CartItem[]) =>
  items.reduce((s, i) => s + i.qty, 0) * DEPOSIT_PER_VEHICLE;

/** What is still owed, whichever way it was booked. */
export function balanceOf(b: {
  totalAmount: number;
  depositAmount: number;
  paymentStatus: string;
}) {
  if (b.paymentStatus === "paid") return 0;
  if (b.paymentStatus === "deposit_paid") return Math.max(0, b.totalAmount - b.depositAmount);
  return b.totalAmount;
}

/**
 * An online booking whose guest never finished paying.
 *
 * The row is written before the guest reaches Stripe, so closing that tab used
 * to leave a booking that kept a car off the market for good. The payment page
 * now expires after 30 minutes; past that, the row stops holding a vehicle.
 */
export const CHECKOUT_MINUTES = 30;
const ABANDONED_AFTER_MS = (CHECKOUT_MINUTES + 10) * 60_000;
export function isAbandoned(
  b: { status: string; paymentStatus: string; paymentMethod: string; createdAt: Date | string },
  now: number = Date.now()
) {
  return (
    b.status === "pending" &&
    b.paymentStatus === "unpaid" &&
    b.paymentMethod.startsWith("online") &&
    now - +new Date(b.createdAt) > ABANDONED_AFTER_MS
  );
}
