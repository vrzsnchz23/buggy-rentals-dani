/**
 * Which ship docks at which pier, from the port authority itself.
 *
 * APIQROO publishes every Cozumel call with its terminal and hours. That is
 * the only reliable way to know a guest's pier: the cruise line does not tell
 * you (Norwegian alone uses all three terminals), and guests often do not know.
 *
 * Limits worth knowing: the schedule covers the current month and the first
 * days of the next, and it is a government page that can change or go down.
 * So nothing here is ever required. With no data the form asks for the pier,
 * and when the schedule comes out, bookings that said "not sure" are placed.
 */
import { db } from "@/lib/db";
import { cozumelToday, dateToKey, keyToDate } from "@/lib/rental";
import { CRUISE_SCHEDULE_SOURCE } from "@/lib/business";
import type { PointKey } from "@/lib/points";
import { matchShip, parseSchedule, type ShipCall } from "@/lib/ship-schedule";

const REFRESH_MS = 6 * 3_600_000;
const RETRY_MS = 30 * 60_000;
const TIMEOUT_MS = 6_000;

async function read(url: URL | string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`schedule answered ${res.status}`);
  return parseSchedule(await res.text());
}

async function fetchMonth(month: string): Promise<ShipCall[]> {
  const inMonth = (calls: ShipCall[]) => calls.filter((c) => c.date.startsWith(month));
  // The page itself is the current month, and the only version that also says
  // when an overnight ship leaves.
  if (month === cozumelToday().slice(0, 7)) {
    const calls = inMonth(await read(CRUISE_SCHEDULE_SOURCE));
    if (calls.length) return calls;
  }
  const [year, mm] = month.split("-");
  const url = new URL("controller.php", CRUISE_SCHEDULE_SOURCE);
  url.search = new URLSearchParams({ anio: year, mes: mm, status: "0", doAction: "arribos.history.get" }).toString();
  return inMonth(await read(url));
}

/** True when this month has never been read, or not lately. */
async function syncState(month: string) {
  const row = await db.cruiseSync.findUnique({ where: { month } });
  const now = Date.now();
  const tried = row ? now - +row.attemptedAt : Infinity;
  const read = row?.syncedAt ? now - +row.syncedAt : Infinity;
  return { row, due: read > REFRESH_MS && tried > RETRY_MS };
}

/** Reads one month and replaces what was stored. Never throws. */
export async function syncMonth(month: string): Promise<boolean> {
  const now = new Date();
  try {
    await db.cruiseSync.upsert({
      where: { month },
      create: { month, attemptedAt: now },
      update: { attemptedAt: now },
    });
    const calls = await fetchMonth(month);
    const had = await db.cruiseCall.count({ where: { month } });
    // An empty answer for a month that had ships is a broken page, not news.
    if (calls.length === 0 && had > 0) return false;
    await db.$transaction([
      db.cruiseCall.deleteMany({ where: { month } }),
      db.cruiseCall.createMany({
        data: calls.map((c) => ({ ...c, month, date: keyToDate(c.date), departDate: keyToDate(c.departDate) })),
      }),
      db.cruiseSync.update({ where: { month }, data: { syncedAt: now, ships: calls.length } }),
    ]);
    await placeUnsureBookings(month);
    return true;
  } catch (e) {
    console.error(`Cruise schedule ${month}:`, e instanceof Error ? e.message : e);
    return false;
  }
}

/**
 * Reads the schedule if it is due. With `background` given and something
 * already stored, the visitor gets the stored list and the refresh runs after.
 */
export async function ensureMonth(month: string, background?: (job: () => Promise<unknown>) => void) {
  const { row, due } = await syncState(month);
  if (!due) return;
  if (background && row?.syncedAt) background(() => syncMonth(month));
  else await syncMonth(month);
}

export async function shipsInPort(date: string): Promise<ShipCall[]> {
  const day = keyToDate(date);
  const rows = await db.cruiseCall.findMany({
    where: { date: { lte: day }, departDate: { gte: day }, cancelled: false },
    orderBy: [{ date: "asc" }, { eta: "asc" }],
  });
  return rows.map((r) => ({
    date: dateToKey(r.date),
    departDate: dateToKey(r.departDate),
    ship: r.ship,
    point: r.point as PointKey | null,
    eta: r.eta,
    etd: r.etd,
    cancelled: r.cancelled,
  }));
}

export async function lastSync(month: string) {
  return (await db.cruiseSync.findUnique({ where: { month } }))?.syncedAt ?? null;
}

/** Bookings that said "not sure" get their pier once the schedule names it. */
async function placeUnsureBookings(month: string) {
  const today = keyToDate(cozumelToday());
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const pending = await db.booking.findMany({
    where: {
      meetingPoint: "unsure",
      status: { in: ["pending", "confirmed"] },
      rentalDate: { gte: today > first ? today : first, lt: new Date(Date.UTC(y, m, 1)) },
    },
    select: { id: true, rentalDate: true, cruiseShip: true, cruiseName: true },
  });
  for (const b of pending) {
    const calls = await shipsInPort(dateToKey(b.rentalDate));
    const hit = matchShip(b.cruiseShip, calls) ?? matchShip(b.cruiseName, calls);
    if (!hit?.point) continue;
    // Conditional, so a pier Dani set by hand in the meantime is not undone.
    await db.booking.updateMany({
      where: { id: b.id, meetingPoint: "unsure" },
      data: { meetingPoint: hit.point, meetingPointSource: "calendar" },
    });
  }
}
