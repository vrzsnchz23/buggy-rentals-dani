import { after } from "next/server";
import Link from "next/link";
import { db } from "@/lib/db";
import { AdminShell, AdminHeader, AdminCard } from "@/components/admin/AdminShell";
import { FleetPlanner, type PlannerDay } from "@/components/admin/FleetPlanner";
import { OutOfService, type BlockRow } from "@/components/admin/OutOfService";
import { formatCurrency, countVehicles, formatDate, VEHICLE_ORDER, type VehicleType } from "@/lib/utils";
import { addDays, cozumelToday, dateToKey, isDateKey, keyToDate } from "@/lib/rental";
import { freeOnDay } from "@/lib/availability";
import { loadFleetDays } from "@/lib/availability-db";
import { ensureMonth, shipsInPort } from "@/lib/cruise-calendar";
import { CRUISE_POINTS } from "@/lib/points";

export const maxDuration = 30;

const DAYS = 14;

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string }>;
}

export default async function FleetPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { date: asked } = await searchParams;
  const es = locale === "es";
  const today = cozumelToday();
  const from = isDateKey(asked) && asked > today ? asked : today;
  const to = addDays(from, DAYS - 1);

  if (from <= addDays(today, 62)) await ensureMonth(from.slice(0, 7), after);

  const [year, month] = today.split("-").map(Number);
  const firstMonth = new Date(Date.UTC(year, month - 6, 1));
  const [days, blocks, ships, rentals] = await Promise.all([
    loadFleetDays(from, to),
    db.vehicleBlock.findMany({
      where: { OR: [{ endDate: null }, { endDate: { gte: keyToDate(today) } }] },
      orderBy: { startDate: "asc" },
    }),
    Promise.all(Array.from({ length: DAYS }, (_, i) => shipsInPort(addDays(from, i)))),
    db.booking.findMany({
      where: { rentalDate: { gte: firstMonth }, status: { not: "cancelled" } },
      select: { rentalDate: true, totalAmount: true },
    }),
  ]);

  const plan: PlannerDay[] = days.map((d, i) => ({
    ...d,
    ships: Object.fromEntries(CRUISE_POINTS.map((p) => [p, ships[i].filter((s) => s.point === p).map((s) => s.ship)])),
  }));
  const rows: BlockRow[] = blocks.map((b) => ({
    id: b.id,
    type: b.vehicleType as VehicleType,
    qty: b.qty,
    start: dateToKey(b.startDate),
    end: b.endDate ? dateToKey(b.endDate) : null,
    reason: b.reason,
  }));

  // Days with more bookings than vehicles, usually because one went to the shop
  // after it was booked. Someone has to be called, so it goes at the top.
  const short = days.flatMap((d) =>
    VEHICLE_ORDER.flatMap((t) => {
      const { exists, booked } = freeOnDay(d.types[t]);
      return booked > exists ? [{ date: d.date, type: t, exists, booked }] : [];
    })
  );

  /* Revenue by month, last six. Months are read in UTC because that is how
     rental days are stored; local time put the 1st in the month before. */
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 6 + i, 1));
    const key = d.toISOString().slice(0, 7);
    return {
      key,
      label: d.toLocaleDateString(es ? "es-MX" : "en-US", { month: "short", year: "2-digit", timeZone: "UTC" }),
      total: rentals.filter((b) => dateToKey(b.rentalDate).startsWith(key)).reduce((s, b) => s + b.totalAmount, 0),
    };
  });
  const max = Math.max(...months.map((m) => m.total), 1);

  return (
    <AdminShell locale={locale} width="5xl">
      <AdminHeader
        title={es ? "Flota" : "Fleet"}
        meta={es ? "Reparte los vehículos por punto de entrega y saca de servicio los que no estén." : "Set vehicles aside for each pickup point, and take out the ones that aren't available."}
      />

      <div className="space-y-6">
        {short.length > 0 && (
          <section className="rounded-2xl bg-red-50 p-4 ring-1 ring-red-200 sm:p-5">
            <h2 className="font-bold text-[#b91c1c]">{es ? "Hay más reservas que vehículos" : "More bookings than vehicles"}</h2>
            <ul className="mt-1 text-sm text-[#7f1d1d]">
              {short.map((s) => (
                <li key={s.date + s.type}>
                  <Link href={`/${locale}/admin/today?date=${s.date}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
                    {formatDate(s.date, es ? "es" : "en-US")}: {countVehicles(s.type, s.booked, locale)} {es ? `con reserva, ${s.exists} en servicio` : `booked, ${s.exists} in service`}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <FleetPlanner key={from} days={plan} from={from} today={today} locale={locale} />
        <OutOfService blocks={rows} today={today} locale={locale} types={[...VEHICLE_ORDER]} />

        <AdminCard>
          <h2 className="mb-4 font-bold text-[#0F2035]">{es ? "Ingresos por mes" : "Revenue by month"}</h2>
          <div className="space-y-3">
            {months.map((m) => (
              <div key={m.key} className="flex items-center gap-3">
                <div className="w-16 shrink-0 text-xs text-[#55606E]">{m.label}</div>
                <div className="h-5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <div className="h-full rounded-full bg-[#1B4F72]" style={{ width: `${(m.total / max) * 100}%` }} />
                </div>
                <div className="w-20 text-right text-xs font-bold tabular-nums text-[#1B4F72]">{formatCurrency(m.total)}</div>
              </div>
            ))}
          </div>
        </AdminCard>
      </div>
    </AdminShell>
  );
}
