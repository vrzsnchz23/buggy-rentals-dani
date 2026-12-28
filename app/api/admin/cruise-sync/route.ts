import { NextRequest, NextResponse } from "next/server";
import { adminSession } from "@/lib/auth";
import { syncMonth } from "@/lib/cruise-calendar";
import { isDateKey } from "@/lib/rental";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  if (!(await adminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { date } = await req.json();
  if (!isDateKey(date)) return NextResponse.json({ error: "Bad date" }, { status: 400 });
  const ok = await syncMonth(date.slice(0, 7));
  return ok
    ? NextResponse.json({ ok })
    : NextResponse.json({ error: "The port schedule did not answer." }, { status: 502 });
}
