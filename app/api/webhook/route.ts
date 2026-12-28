import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { db } from "@/lib/db";
import { sendConfirmationEmail } from "@/lib/emails/confirmation";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
  apiVersion: "2026-05-27.dahlia",
});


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
      const { paymentMethod } = await db.booking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { paymentMethod: true },
      });
      const booking = await db.booking.update({
        where: { id: bookingId },
        data: {
          paymentStatus: paymentMethod === "online_deposit" ? "deposit_paid" : "paid",
          status: "confirmed",
        },
      });

      await sendConfirmationEmail(booking);
      console.log(`✅ Booking ${bookingId} marked as ${booking.paymentStatus}, confirmation email sent`);
    }
  }

  return NextResponse.json({ received: true });
}
