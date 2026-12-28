import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { db } from "@/lib/db";
import { sendConfirmationEmail } from "@/lib/emails/confirmation";
import { settleCheckout, type CheckoutStore } from "@/lib/payments";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
  apiVersion: "2026-05-27.dahlia",
});

/**
 * `updateMany` is what makes the claim atomic: Prisma sends one
 * UPDATE ... WHERE id = $1 AND "paymentStatus" = 'unpaid' and reports how many
 * rows it moved, so two deliveries of the same event cannot both win.
 */
const store: CheckoutStore = {
  paymentMethodOf: async (id) =>
    (await db.booking.findUnique({ where: { id }, select: { paymentMethod: true } }))?.paymentMethod ?? null,
  claimUnpaid: async (id, paymentStatus) =>
    (
      await db.booking.updateMany({
        where: { id, paymentStatus: "unpaid" },
        data: { paymentStatus, status: "confirmed" },
      })
    ).count,
  load: (id) => db.booking.findUniqueOrThrow({ where: { id } }),
};

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Missing signature or webhook secret" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature error:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const bookingId = session.metadata?.bookingId;

    if (bookingId) {
      // A deposit used to be saved as "paid", exactly like a booking paid in
      // full, so nothing in the panel said there was a balance to collect.
      const result = await settleCheckout(bookingId, store);

      if (result.settled) {
        await sendConfirmationEmail(result.booking);
        console.log(`✅ Booking ${bookingId} marked as ${result.paymentStatus}, confirmation email sent`);
      } else {
        // Either Stripe sent this event twice, or the balance was already
        // collected in the panel. Writing again would undo that and mail the
        // guest a second confirmation.
        console.log(`↩️ Booking ${bookingId} left as it was (${result.reason})`);
      }
    }
  }

  return NextResponse.json({ received: true });
}
