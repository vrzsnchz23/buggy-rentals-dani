import { db } from "@/lib/db";
import { VEHICLES, VEHICLE_ORDER, parseItems, type VehicleType } from "@/lib/utils";
import { POINT_ORDER, isPoint, pointOf, type BookingPoint, type PointKey } from "@/lib/points";
import { freeOnDay, type Free } from "@/lib/availability";
import { addDays, dateToKey, daysFrom, isAbandoned, keyToDate } from "@/lib/rental";

export type FleetDay = {
  date: string;
  /** Set when the whole day is closed from the calendar. */
  closed: string | null;
  types: Record<
    VehicleType,
    {
      stock: number;
      outOfService: number;
      allocated: Partial<Record<PointKey, number>>;
      booked: Partial<Record<BookingPoint, number>>;
    }
  >;
};

/** Everything that decides availability from `from` to `to`, both included. */
export async function loadFleetDays(from: string, to: string): Promise<FleetDay[]> {
  const start = keyToDate(from);
  const end = keyToDate(addDays(to, 1));

  const [bookings, blocks, allocations, closed] = await Promise.all([
    db.booking.findMany({
      where: {
        status: { not: "cancelled" },
        rentalDate: { lt: end },
        OR: [{ rentalDate: { gte: start } }, { returnDate: { gt: start } }],
      },
      select: {
        rentalDate: true, returnDate: true, items: true, status: true, paymentStatus: true,
        paymentMethod: true, createdAt: true, meetingPoint: true, deliveryType: true, customerType: true,
      },
    }),
    db.vehicleBlock.findMany({
      where: { startDate: { lt: end }, OR: [{ endDate: null }, { endDate: { gte: start } }] },
    }),
    db.fleetAllocation.findMany({ where: { date: { gte: start, lt: end } } }),
    db.blockedDate.findMany({ where: { date: { gte: start, lt: end } } }),
  ]);

  const days: FleetDay[] = Array.from({ length: daysFrom(from, to) + 1 }, (_, i) => {
    const date = addDays(from, i);
    const types = {} as FleetDay["types"];
    for (const t of VEHICLE_ORDER) {
      types[t] = { stock: VEHICLES[t].stock, outOfService: 0, allocated: {}, booked: {} };
    }
    return { date, closed: null, types };
  });
  const byDate = new Map(days.map((d) => [d.date, d]));

  for (const c of closed) {
    const d = byDate.get(dateToKey(c.date));
    if (d) d.closed = c.reason || "closed";
  }
  for (const a of allocations) {
    const t = byDate.get(dateToKey(a.date))?.types[a.vehicleType as VehicleType];
    if (t && isPoint(a.point)) t.allocated[a.point] = a.qty;
  }
  for (const d of days) {
    for (const b of blocks) {
      const t = d.types[b.vehicleType as VehicleType];
      if (t && dateToKey(b.startDate) <= d.date && (!b.endDate || dateToKey(b.endDate) >= d.date)) {
        t.outOfService += b.qty;
      }
    }
  }
  for (const b of bookings) {
    if (isAbandoned(b)) continue;
    const point = pointOf(b);
    const first = dateToKey(b.rentalDate);
    // The car is free again on the day it comes back, as it has always been.
    const last = b.returnDate ? addDays(dateToKey(b.returnDate), -1) : first;
    for (const d of days) {
      if (d.date < first || d.date > (last < first ? first : last)) continue;
      for (const i of parseItems(b.items)) {
        const t = d.types[i.type];
        if (t) t.booked[point] = (t.booked[point] ?? 0) + i.qty;
      }
    }
  }
  return days;
}

/** The fewest free on any day of the rental, per type and point. */
export function freeAcross(days: FleetDay[]): Record<VehicleType, Free> {
  const out = {} as Record<VehicleType, Free>;
  for (const t of VEHICLE_ORDER) {
    const perDay = days.map((d) => freeOnDay(d.types[t]).free);
    const free = {} as Free;
    for (const p of [...POINT_ORDER, "unsure"] as BookingPoint[]) {
      free[p] = days.some((d) => d.closed) ? 0 : Math.min(...perDay.map((f) => f[p]));
    }
    out[t] = free;
  }
  return out;
}
