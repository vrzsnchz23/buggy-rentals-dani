import type { ConfirmationBooking } from "@/lib/emails/confirmation";

/**
 * Settling a Stripe checkout exactly once.
 *
 * Stripe delivers the same event more than once: on its own retries, whenever a
 * delivery times out, and after a manual resend from the dashboard. The webhook
 * used to write the payment status unconditionally, so a second delivery rolled
 * a booking Dani had already collected in full back to "deposit_paid" and sent
 * the guest a second confirmation email.
 *
 * The claim below is the guard. The row only moves while it is still "unpaid",
 * and only the delivery that actually moved it sends mail.
 *
 * The store is injected so the rule can be tested without a database, like
 * every other rule in tests/reglas.test.ts.
 */
export type CheckoutStore = {
  /** How the guest chose to pay, or null when there is no such booking. */
  paymentMethodOf(bookingId: string): Promise<string | null>;
  /**
   * Must be a single conditional write — UPDATE ... WHERE id = $1 AND
   * paymentStatus = 'unpaid' — and return the number of rows it moved: 1 for
   * the delivery that won, 0 for every other one. Reading the status first and
   * writing it afterwards would reopen the gap this is here to close.
   */
  claimUnpaid(bookingId: string, paymentStatus: string): Promise<number>;
  load(bookingId: string): Promise<ConfirmationBooking>;
};

/**
 * One shape rather than a union on `settled`: this project compiles with
 * `strict` off, so TypeScript would not narrow a union by its discriminant here
 * and every read of `reason` would be an error.
 */
export type CheckoutResult = {
  /** True only for the delivery that actually moved the row out of "unpaid". */
  settled: boolean;
  /** Why nothing was written, when nothing was. */
  reason?: "unknown-booking" | "already-settled";
  /** Both set when `settled`; the booking is the one to send mail about. */
  booking?: ConfirmationBooking;
  paymentStatus?: string;
};

/** A deposit leaves a balance to collect; anything else is paid in full. */
export function statusForCheckout(paymentMethod: string) {
  return paymentMethod === "online_deposit" ? "deposit_paid" : "paid";
}

export async function settleCheckout(bookingId: string, store: CheckoutStore): Promise<CheckoutResult> {
  const paymentMethod = await store.paymentMethodOf(bookingId);
  // A booking that no longer exists is not an error worth a 500: answering
  // Stripe with one only buys days of pointless retries for the same event.
  if (paymentMethod === null) return { settled: false, reason: "unknown-booking" };

  const paymentStatus = statusForCheckout(paymentMethod);
  const moved = await store.claimUnpaid(bookingId, paymentStatus);
  if (moved === 0) return { settled: false, reason: "already-settled" };

  return { settled: true, booking: await store.load(bookingId), paymentStatus };
}
