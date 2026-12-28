import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { adminSession } from "@/lib/auth";
import { sendConfirmationEmail } from "@/lib/emails/confirmation";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await adminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const booking = await db.booking.findUnique({ where: { id } });
  if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    await sendConfirmationEmail(booking, { resent: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("Resend email error:", err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
