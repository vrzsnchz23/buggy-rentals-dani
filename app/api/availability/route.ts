import { NextRequest, NextResponse } from "next/server";
import { freeAcross, loadFleetDays } from "@/lib/availability-db";
import { MAX_RENTAL_DAYS, isDateKey, rentalDays } from "@/lib/rental";

/** What is free on a date, by vehicle and meeting point. Counts only, no guests. */
export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date");
  const until = req.nextUrl.searchParams.get("return") || date;
  if (!isDateKey(date) || !isDateKey(until) || until < date || rentalDays(date, until) > MAX_RENTAL_DAYS) {
    return NextResponse.json({ error: "Bad dates" }, { status: 400 });
  }
  const days = await loadFleetDays(date, until);
  return NextResponse.json(
    { closed: days.some((d) => d.closed), free: freeAcross(days) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
