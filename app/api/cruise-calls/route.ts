import { NextRequest, NextResponse, after } from "next/server";
import { ensureMonth, shipsInPort } from "@/lib/cruise-calendar";
import { addDays, cozumelToday, isDateKey } from "@/lib/rental";

export const maxDuration = 20;

/** The ships in port on a date. An empty list means "ask the guest instead". */
export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date");
  const today = cozumelToday();
  if (!isDateKey(date) || date < today) return NextResponse.json({ ships: [] });
  try {
    // The schedule is never published further out than this.
    if (date <= addDays(today, 62)) await ensureMonth(date.slice(0, 7), after);
    const ships = await shipsInPort(date);
    return NextResponse.json({
      ships: ships.map((s) => ({ ship: s.ship, point: s.point, eta: s.date === date ? s.eta : null })),
    });
  } catch (e) {
    console.error("Cruise calls:", e);
    return NextResponse.json({ ships: [] });
  }
}
