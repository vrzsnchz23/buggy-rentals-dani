import { after } from "next/server";
import type { Booking } from "@prisma/client";
import { db } from "@/lib/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { TodayBoard, type BoardBooking } from "@/components/admin/TodayBoard";
import { formatDate, parseItems } from "@/lib/utils";
import { pointOf } from "@/lib/points";
import { addDays, balanceOf, cozumelToday, dateToKey, isDateKey, keyToDate } from "@/lib/rental";
import { ensureMonth, lastSync, shipsInPort } from "@/lib/cruise-calendar";
import { matchShip, type ShipCall } from "@/lib/ship-schedule";
import { pickupMessage, waDigits } from "@/lib/whatsapp";

export const maxDuration = 30;

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string }>;
}

/**
 * The working screen: one day, sorted by where each car has to be.
 *
 * It answers, without opening anything: which pier, what time, which vehicle,
 * and how much to collect.
 */
export default async function TodayPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { date: asked } = await searchParams;
  const es = locale === "es";
  const today = cozumelToday();
  const date = isDateKey(asked) ? asked : today;
  const day = keyToDate(date);
  const next = keyToDate(addDays(date, 1));

  if (date >= today && date <= addDays(today, 62)) await ensureMonth(date.slice(0, 7), after);

  const [out, back, ships, synced] = await Promise.all([
    db.booking.findMany({
      where: { rentalDate: { gte: day, lt: next }, status: { not: "cancelled" } },
      orderBy: { createdAt: "asc" },
    }),
    db.booking.findMany({
      where: { returnDate: { gte: day, lt: next }, status: { in: ["pending", "confirmed"] } },
      orderBy: { guestName: "asc" },
    }),
    shipsInPort(date),
    lastSync(date.slice(0, 7)),
  ]);

  const view = (b: Booking) => toBoard(b, { date, today, ships });
  // Went to the payment page and never paid: not a rental, but worth a message.
  const unfinished = (b: Booking) =>
    b.status === "pending" && b.paymentStatus === "unpaid" && b.paymentMethod.startsWith("online");

  return (
    <AdminShell locale={locale} width="5xl">
      <TodayBoard
        // Tapping another day must not keep this one's open menus and errors.
        key={date}
        locale={locale}
        date={date}
        today={today}
        title={formatDate(date, es ? "es" : "en-US")}
        out={out.filter((b) => !unfinished(b)).map(view)}
        back={back.filter((b) => !unfinished(b)).map(view)}
        unfinished={out.filter(unfinished).map(view)}
        ships={ships.map((s) => ({ ship: s.ship, point: s.point, eta: s.date === date ? s.eta : null }))}
        synced={
          synced &&
          synced.toLocaleString(es ? "es-MX" : "en-US", {
            timeZone: "America/Cancun", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
          })
        }
      />
    </AdminShell>
  );
}

function toBoard(
  b: Booking,
  { date, today, ships }: { date: string; today: string; ships: ShipCall[] }
): BoardBooking {
  const point = pointOf(b);
  const start = dateToKey(b.rentalDate);
  // The ships are those of `date`, so they only say something about today's arrivals.
  const call =
    start === date && (b.customerType === "cruise" || point === "unsure")
      ? matchShip(b.cruiseShip, ships) ?? matchShip(b.cruiseName, ships)
      : null;
  const arrival = b.cruiseArrival ? new Date(b.cruiseArrival).toISOString().slice(11, 16) : null;
  const time = arrival ?? (call && call.date === date ? call.eta : null);
  const balance = balanceOf(b);

  return {
    id: b.id,
    code: b.id.slice(-8).toUpperCase(),
    name: b.guestName,
    phone: b.guestPhone,
    point,
    time,
    items: parseItems(b.items)
      .filter((i) => i.qty > 0)
      .map((i) => ({ type: i.type, qty: i.qty })),
    ship: b.cruiseShip || b.cruiseName,
    hotel: point === "hotel" ? [b.hotelName, b.hotelAddress].filter(Boolean).join(" · ") : null,
    notes: [b.notes, b.adminNotes].filter(Boolean).join(" · ") || null,
    balance,
    paymentStatus: b.paymentStatus,
    returnDate: b.returnDate ? dateToKey(b.returnDate) : null,
    handedOver: Boolean(b.handedOverAt) || b.status === "completed",
    completed: b.status === "completed",
    /** Where the port says this ship docks, when it is not where we expect them. */
    schedulePoint: call?.point && call.point !== point ? call.point : null,
    placedBySchedule: b.meetingPointSource === "calendar",
    whatsapp: `https://wa.me/${waDigits(b.guestPhone, b.locale)}?text=${encodeURIComponent(
      pickupMessage({
        firstName: b.guestName.trim().split(/\s+/)[0] || "",
        locale: b.locale,
        when: start === today ? "today" : start === addDays(today, 1) ? "tomorrow" : "later",
        dateLabel: formatDate(start, b.locale === "es" ? "es" : "en-US"),
        point,
        hotelName: b.hotelName,
        balance,
      })
    )}`,
  };
}
