import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { adminSession } from "@/lib/auth";
import { VEHICLES, VEHICLE_ORDER, type VehicleType } from "@/lib/utils";
import { isPoint, type PointKey } from "@/lib/points";
import { loadFleetDays } from "@/lib/availability-db";
import { isDateKey, keyToDate } from "@/lib/rental";

/**
 * Saves the whole plan of one or more days. A point left out has no number and
 * shares what is not set aside; a point at 0 is closed.
 */
export async function PUT(req: NextRequest) {
  if (!(await adminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { dates, plan } = (await req.json()) as {
    dates?: unknown;
    plan?: Record<string, Record<string, unknown>>;
  };
  if (!Array.isArray(dates) || dates.length === 0 || dates.length > 31 || !dates.every(isDateKey)) {
    return NextResponse.json({ error: "Bad dates" }, { status: 400 });
  }

  const cells: Array<{ vehicleType: VehicleType; point: PointKey; qty: number }> = [];
  for (const type of VEHICLE_ORDER) {
    for (const [point, qty] of Object.entries(plan?.[type] ?? {})) {
      if (qty === null || qty === undefined) continue;
      if (!isPoint(point) || !Number.isInteger(qty) || (qty as number) < 0) {
        return NextResponse.json({ error: "Bad plan" }, { status: 400 });
      }
      cells.push({ vehicleType: type, point, qty: qty as number });
    }
  }

  // Each day on its own: the same plan can fit Monday and not Tuesday, when
  // two buggies are in the workshop.
  for (const date of [...new Set(dates)] as string[]) {
    const [day] = await loadFleetDays(date, date);
    for (const type of VEHICLE_ORDER) {
      const exists = Math.max(0, day.types[type].stock - day.types[type].outOfService);
      const asked = cells.filter((c) => c.vehicleType === type).reduce((s, c) => s + c.qty, 0);
      if (asked > exists) {
        return NextResponse.json(
          { error: `${date}: ${asked} × ${VEHICLES[type].labelEs}, ${exists} disponibles` },
          { status: 409 }
        );
      }
    }
  }

  await db.$transaction(
    ([...new Set(dates)] as string[]).flatMap((date) => [
      db.fleetAllocation.deleteMany({ where: { date: keyToDate(date) } }),
      db.fleetAllocation.createMany({ data: cells.map((c) => ({ ...c, date: keyToDate(date) })) }),
    ])
  );
  return NextResponse.json({ ok: true });
}
