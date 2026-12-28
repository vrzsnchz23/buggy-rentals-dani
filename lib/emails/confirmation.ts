import { getResend } from "@/lib/resend";
import { formatCurrency, formatDate, parseItems, VEHICLES } from "@/lib/utils";
import { POINTS, pointLabel, pointOf } from "@/lib/points";
import { balanceOf } from "@/lib/rental";

/**
 * The booking confirmation, to the guest and to Dani.
 *
 * This template existed three times — booking, Stripe webhook and "resend" —
 * and all three sent everyone to "the meeting point across from the port",
 * which is the wrong place for a guest at Punta Langosta or on the ferry.
 */
export type ConfirmationBooking = {
  id: string;
  customerType?: string | null;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  rentalDate: Date;
  returnDate?: Date | null;
  items: string;
  totalAmount: number;
  depositAmount: number;
  deliveryFee: number;
  paymentMethod: string;
  paymentStatus: string;
  deliveryType: string;
  meetingPoint?: string | null;
  hotelName?: string | null;
  hotelAddress?: string | null;
  cruiseShip?: string | null;
  cruiseArrival?: Date | null;
  notes?: string | null;
  locale?: string | null;
};

const FROM = "Buggy Rentals with Dani <dani@buggycozumel.com>";

/** Resend reports most failures in the answer instead of throwing. */
async function send(message: { from: string; to: string; subject: string; html: string }) {
  const { error } = await getResend().emails.send(message);
  if (error) throw new Error(error.message);
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Arrival hours are stored as island wall-clock time in UTC. */
const timeOf = (d: Date, locale: string) =>
  new Date(d).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** Rental days are UTC calendar dates; noon keeps any server on the right one. */
const dayOf = (d: Date, locale: string) => formatDate(new Date(d).toISOString().slice(0, 10), locale);

export async function sendConfirmationEmail(b: ConfirmationBooking, { resent = false } = {}) {
  const es = b.locale === "es";
  const lang = es ? "es" : "en";
  const dateLocale = es ? "es" : "en-US";
  const code = b.id.slice(-8).toUpperCase();
  const items = parseItems(b.items).filter((i) => i.qty > 0);
  const point = pointOf(b);
  const owed = balanceOf(b);

  const row = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:8px 0;color:#5A616B;border-bottom:1px solid #f3f4f6;vertical-align:top">${label}</td><td style="padding:8px 0 8px 16px;font-weight:${strong ? 900 : 600};color:${strong ? "#A8411F" : "#1a1a1a"};text-align:right;border-bottom:1px solid #f3f4f6">${value}</td></tr>`;

  const rows = [
    row(
      es ? "Fecha" : "Date",
      b.returnDate ? `${dayOf(b.rentalDate, dateLocale)} → ${dayOf(b.returnDate, dateLocale)}` : dayOf(b.rentalDate, dateLocale)
    ),
    ...items.map((i) =>
      row(`${i.qty}× ${(es ? VEHICLES[i.type]?.labelEs : VEHICLES[i.type]?.label) ?? esc(i.type)}`, formatCurrency(i.subtotal))
    ),
    b.deliveryFee > 0 ? row(es ? "Entrega y recolección en hotel" : "Hotel delivery and collection", formatCurrency(b.deliveryFee)) : "",
    row(es ? "Punto de entrega" : "Pickup", point === "hotel" ? `Hotel: ${esc(b.hotelName ?? "")}` : pointLabel(point, lang)),
    b.cruiseShip ? row(es ? "Barco" : "Ship", esc(b.cruiseShip)) : "",
    b.cruiseArrival ? row(es ? "Hora de llegada" : "Arrival time", timeOf(b.cruiseArrival, dateLocale)) : "",
    row("Total", formatCurrency(b.totalAmount), true),
    owed > 0 && owed < b.totalAmount
      ? row(es ? "Depósito pagado" : "Deposit paid", formatCurrency(b.totalAmount - owed))
      : "",
    owed > 0 ? row(es ? "Pagas al recoger" : "Due at pickup", formatCurrency(owed), true) : "",
  ].join("");

  const place = POINTS[point];
  const map = place.mapsUrl
    ? `<br><a href="${place.mapsUrl}" style="color:#9FD0D0">${es ? "Ver en Google Maps" : "Open in Google Maps"}</a>`
    : "";

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;background:#F5F0EB;margin:0;padding:20px">
<div style="max-width:560px;margin:0 auto;background:white;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">
  <div style="background:#1B4F72;padding:32px;text-align:center">
    <h1 style="color:white;margin:0;font-size:24px">Buggy Rentals with Dani</h1>
    <p style="color:#9FD0D0;margin:8px 0 0">Cozumel, Mexico</p>
  </div>
  <div style="padding:32px">
    <h2 style="color:#1B4F72;margin:0 0 8px">${es ? "¡Tu reserva está confirmada!" : "Your booking is confirmed!"} ✅</h2>
    <p style="color:#5A616B;margin:0 0 24px">${es ? "Hola" : "Hi"} ${esc(b.guestName)},</p>
    <div style="background:#F5F0EB;border-radius:12px;padding:20px;margin-bottom:24px">
      <div style="font-size:12px;color:#5A616B;margin-bottom:4px">${es ? "Número de Confirmación" : "Confirmation Number"}</div>
      <div style="font-size:28px;font-weight:900;color:#1B4F72;letter-spacing:4px">#${code}</div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
    <div style="background:#1B4F72;border-radius:12px;padding:16px;margin-top:24px;color:white;font-size:13px;line-height:1.6">
      <strong>${es ? "Dónde nos vemos" : "Where to meet us"}</strong><br>
      📍 ${place.directions[lang]}${map}<br><br>
      🪪 ${es ? "Trae tu licencia de conducir" : "Bring your driver's license"}<br>
      🕗 ${es ? "Horario: 8:00 AM – 5:00 PM" : "Hours: 8:00 AM – 5:00 PM"}<br>
      📱 ${es ? "Te enviaremos un WhatsApp el día anterior" : "We'll WhatsApp you the day before"}
    </div>
  </div>
  <div style="padding:16px 32px;text-align:center;color:#5A616B;font-size:12px;background:#f9fafb">
    © ${new Date().getFullYear()} Buggy Rentals with Dani · Cozumel, Mexico
  </div>
</div>
</body>
</html>`;

  const toGuest = send({
    from: FROM,
    to: b.guestEmail,
    subject: es
      ? `✅ Confirmación de Reserva #${code} – Buggy Rentals con Dani`
      : `✅ Booking Confirmation #${code} – Buggy Rentals with Dani`,
    html,
  });

  // The pier goes in Dani's subject line: it is the first thing he sorts by.
  const where = point === "hotel" ? `Hotel ${b.hotelName ?? ""}` : pointLabel(point, "es");
  const admin = [
    resent ? "Confirmation email manually resent from admin panel." : "",
    `Name: ${b.guestName}`,
    `Phone: ${b.guestPhone}`,
    `Email: ${b.guestEmail}`,
    `Date: ${dayOf(b.rentalDate, "en-US")}${b.returnDate ? ` → ${dayOf(b.returnDate, "en-US")}` : ""}`,
    `Vehicles: ${items.map((i) => `${i.qty}× ${VEHICLES[i.type]?.label ?? i.type}`).join(", ")}`,
    `Where: ${where}`,
    b.cruiseShip ? `Ship: ${b.cruiseShip}` : "",
    b.cruiseArrival ? `Arrival: ${timeOf(b.cruiseArrival, "en-US")}` : "",
    `Total: ${formatCurrency(b.totalAmount)}${owed > 0 ? ` · to collect: ${formatCurrency(owed)}` : " · paid"}`,
    b.notes ? `Notes: ${b.notes}` : "",
  ]
    .filter(Boolean)
    .map(esc)
    .join("<br>");
  const toAdmin = send({
    from: FROM,
    to: process.env.ADMIN_EMAIL || "dani@buggycozumel.com",
    subject: `🚗 ${resent ? "[RESENT] " : "New "}Booking #${code} – ${where} – ${b.guestName} – ${dayOf(b.rentalDate, "en-US")}`,
    html: `<p>${admin}</p>`,
  });

  // Independent, so one failure does not stop the other. A resend is something
  // Dani asked for, so there the guest's failure has to reach him.
  const [guest, own] = await Promise.allSettled([toGuest, toAdmin]);
  if (own.status === "rejected") console.error("Admin notification email failed:", own.reason);
  if (guest.status === "rejected") {
    console.error("Customer confirmation email failed:", guest.reason);
    if (resent) throw guest.reason;
  }
}
