import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { db } from "@/lib/db";
import { VEHICLES, formatDate } from "@/lib/utils";
import { sendConfirmationEmail } from "@/lib/emails/confirmation";
import { CRUISE_POINTS, isBookingPoint, pointLabel, type BookingPoint } from "@/lib/points";
import { deliveryFee } from "@/lib/hotels";
import { freeAcross, loadFleetDays } from "@/lib/availability-db";
import { shipsInPort } from "@/lib/cruise-calendar";
import { matchShip } from "@/lib/ship-schedule";
import {
  CHECKOUT_MINUTES, MAX_RENTAL_DAYS, cashAllowed, cozumelToday, depositFor,
  isDateKey, keyToDate, priceItems, rentalDays,
} from "@/lib/rental";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "sk_test_placeholder", {
  apiVersion: "2026-05-27.dahlia",
});

const PAYMENT_METHODS = ["online_deposit", "online_full", "cash"] as const;
const CUSTOMER_TYPES = ["cruise", "ferry", "staying"] as const;

const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** "8:30 AM" on the rental day, kept as island wall-clock time in UTC. */
function arrivalAt(date: string, time: unknown) {
  const m = text(time).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return undefined;
  const h = (Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0);
  const d = new Date(`${date}T${String(h).padStart(2, "0")}:${m[2]}:00Z`);
  return Number.isNaN(+d) ? undefined : d;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const locale = body.locale === "es" ? "es" : "en";
    const es = locale === "es";
    const refuse = (status: number, en: string, esText: string) =>
      NextResponse.json({ error: es ? esText : en }, { status });

    const guestName = text(body.guestName);
    const guestEmail = text(body.guestEmail);
    const guestPhone = text(body.guestPhone, 40);
    const { rentalDate } = body;
    if (!guestName || !guestEmail || !guestPhone || !isDateKey(rentalDate)) {
      return refuse(400, "Missing required fields", "Faltan datos obligatorios");
    }
    if (body.waiverAccepted !== true) {
      return refuse(400, "You must accept the rental agreement", "Debes aceptar el contrato de renta");
    }

    const customerType = CUSTOMER_TYPES.find((c) => c === body.customerType) ?? "cruise";
    // Only guests staying on the island rent for more than a day.
    const returnDate = customerType === "staying" && isDateKey(body.returnDate) ? body.returnDate : null;
    const today = cozumelToday();
    if (rentalDate < today || (returnDate && returnDate <= rentalDate)) {
      return refuse(400, "Please check your dates", "Revisa tus fechas");
    }
    const days = rentalDays(rentalDate, returnDate);
    if (days > MAX_RENTAL_DAYS) {
      return refuse(400, "For rentals this long, please message us on WhatsApp", "Para rentas tan largas, escríbenos por WhatsApp");
    }

    /* ── Where ── */
    const cruiseShip = customerType === "cruise" ? text(body.cruiseShip) || null : null;
    const hotelName = text(body.hotelName) || null;
    let point: BookingPoint;
    let source = "guest";
    if (customerType === "ferry") {
      point = "downtown";
    } else if (customerType === "cruise") {
      const asked = isBookingPoint(body.meetingPoint) ? body.meetingPoint : "unsure";
      point = asked === "unsure" || (CRUISE_POINTS as readonly string[]).includes(asked) ? asked : "unsure";
      if (point === "unsure") {
        const hit = matchShip(cruiseShip, await shipsInPort(rentalDate));
        if (hit?.point) {
          point = hit.point;
          source = "calendar";
        }
      }
    } else {
      point =
        body.meetingPoint === "hotel" || body.meetingPoint === "puerta_maya" ? body.meetingPoint : "downtown";
      if (point === "hotel" && !hotelName) {
        return refuse(400, "Please tell us your hotel", "Dinos en qué hotel estás");
      }
    }

    /* ── What it costs ──
       Worked out here. The browser used to send the total and the deposit, and
       whatever it sent is what Stripe charged. */
    const items = priceItems(body.items, days);
    if (items.length === 0) {
      return refuse(400, "Please select at least one vehicle", "Elige al menos un vehículo");
    }
    const fee = point === "hotel" ? deliveryFee(hotelName, days) : 0;
    const totalAmount = items.reduce((s, i) => s + i.subtotal, 0) + fee;
    const depositAmount = depositFor(items);

    // A tab left open since yesterday can still show an old price.
    if (typeof body.totalAmount === "number" && Math.abs(body.totalAmount - totalAmount) > 0.5) {
      return refuse(
        409,
        "The price changed since you opened this page. Please reload it and check the total.",
        "El precio cambió desde que abriste la página. Recárgala y revisa el total."
      );
    }

    const paymentMethod = PAYMENT_METHODS.find((m) => m === body.paymentMethod);
    if (!paymentMethod) return refuse(400, "Please choose how to pay", "Elige cómo pagar");
    if (paymentMethod === "cash" && !cashAllowed(rentalDate, today)) {
      return refuse(
        400,
        "Paying in full at pickup is only available for today or tomorrow. Please reserve with the deposit.",
        "Pagar todo al recoger solo está disponible para hoy o mañana. Reserva con el depósito."
      );
    }

    /* ── Is there a car ── */
    const fleet = await loadFleetDays(rentalDate, returnDate ?? rentalDate);
    if (fleet.some((d) => d.closed)) {
      return refuse(409, "We're closed on one of those dates. Please choose another.", "No operamos en una de esas fechas. Elige otra.");
    }
    const free = freeAcross(fleet);
    for (const i of items) {
      const left = free[i.type][point];
      if (i.qty <= left) continue;
      const where = pointLabel(point, locale);
      const name = es ? VEHICLES[i.type].labelEs : VEHICLES[i.type].label;
      return left > 0
        ? refuse(409, `Only ${left} × ${name} left for ${where} on those dates.`, `Solo quedan ${left} × ${name} para ${where} en esas fechas.`)
        : refuse(409, `${name} is sold out for ${where} on those dates. Go back to see other options.`, `${name} está agotado para ${where} en esas fechas. Regresa para ver otras opciones.`);
    }

    const booking = await db.booking.create({
      data: {
        customerType,
        guestName,
        guestEmail,
        guestPhone,
        items: JSON.stringify(items),
        totalAmount,
        depositAmount,
        deliveryFee: fee,
        rentalDate: keyToDate(rentalDate),
        returnDate: returnDate ? keyToDate(returnDate) : undefined,
        deliveryType: point === "hotel" ? "hotel_delivery" : "pickup",
        meetingPoint: point,
        meetingPointSource: source,
        hotelName: point === "hotel" ? hotelName : null,
        hotelAddress: point === "hotel" ? text(body.hotelAddress) || null : null,
        driversLicense: text(body.driversLicense, 60) || null,
        cruiseShip,
        cruiseArrival: arrivalAt(rentalDate, body.cruiseArrival),
        notes: text(body.notes, 2000) || null,
        paymentMethod,
        waiverAccepted: true,
        waiverSignedAt: new Date(),
        locale,
        status: "pending",
        paymentStatus: "unpaid",
      },
    });

    if (paymentMethod === "cash") {
      // Awaited, or Vercel ends the function before it is sent. A failed email
      // must not tell the guest that the booking failed: it exists.
      await sendConfirmationEmail(booking).catch((e) => console.error("Confirmation email failed:", e));
      return NextResponse.json({ id: booking.id });
    }

    const full = paymentMethod === "online_full";
    const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
    const summary = items.map((i) => `${i.qty}× ${es ? VEHICLES[i.type].labelEs : VEHICLES[i.type].label}`).join(", ");
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "payment",
      customer_email: guestEmail,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: full
                ? `${es ? "Renta" : "Vehicle Rental"} – ${formatDate(rentalDate, locale)}`
                : `${es ? "Depósito" : "Deposit"} – ${formatDate(rentalDate, locale)}`,
              description: `${summary} · Buggy Rentals with Dani`,
            },
            unit_amount: Math.round((full ? totalAmount : depositAmount) * 100),
          },
          quantity: 1,
        },
      ],
      metadata: { bookingId: booking.id },
      // Matches isAbandoned() in lib/rental.ts: after this the car is released.
      // One spare minute, because Stripe refuses anything under 30.
      expires_at: Math.floor(Date.now() / 1000) + (CHECKOUT_MINUTES + 1) * 60,
      success_url: `${baseUrl}/${locale}/book/confirmation?id=${booking.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/${locale}/book?cancelled=${booking.id}`,
    });
    await db.booking.update({ where: { id: booking.id }, data: { stripePaymentId: session.id } });
    return NextResponse.json({ id: booking.id, stripeUrl: session.url });
  } catch (error) {
    console.error("Booking error:", error);
    return NextResponse.json({ error: "Failed to create booking" }, { status: 500 });
  }
}
