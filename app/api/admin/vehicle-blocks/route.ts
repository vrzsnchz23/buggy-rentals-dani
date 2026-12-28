import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { adminSession } from "@/lib/auth";
import { VEHICLES, type VehicleType } from "@/lib/utils";
import { isDateKey, keyToDate } from "@/lib/rental";

/** Takes vehicles out of service. No endDate means "until I say so". */
export async function POST(req: NextRequest) {
  if (!(await adminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { vehicleType, qty, startDate, endDate, reason } = await req.json();
  if (typeof vehicleType !== "string" || !Object.hasOwn(VEHICLES, vehicleType)) {
    return NextResponse.json({ error: "Unknown vehicle" }, { status: 400 });
  }
  const n = Number(qty);
  if (!Number.isInteger(n) || n < 1 || n > VEHICLES[vehicleType as VehicleType].stock) {
    return NextResponse.json({ error: "Check how many vehicles" }, { status: 400 });
  }
  if (!isDateKey(startDate) || (endDate && (!isDateKey(endDate) || endDate < startDate))) {
    return NextResponse.json({ error: "Check the dates" }, { status: 400 });
  }
  const block = await db.vehicleBlock.create({
    data: {
      vehicleType,
      qty: n,
      startDate: keyToDate(startDate),
      endDate: endDate ? keyToDate(endDate) : null,
      reason: typeof reason === "string" ? reason.trim().slice(0, 200) || null : null,
    },
  });
  return NextResponse.json(block);
}
