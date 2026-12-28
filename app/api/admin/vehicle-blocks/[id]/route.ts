import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { adminSession } from "@/lib/auth";

/** The vehicle is back: every day it was blocked becomes available again. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await adminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await db.vehicleBlock.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}
