"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Minus, Plus, RotateCcw } from "lucide-react";
import { cn, SHORT, VEHICLE_ORDER, type VehicleType } from "@/lib/utils";
import { POINT_ORDER, pointLabel, type PointKey } from "@/lib/points";
import { freeOnDay } from "@/lib/availability";
import type { FleetDay } from "@/lib/availability-db";
import { AdminCard } from "./AdminShell";
import { useAdminAction } from "./useAdminAction";

export type PlannerDay = FleetDay & { ships: Record<string, string[]> };
type Plan = Record<VehicleType, Partial<Record<PointKey, number>>>;

const planOf = (d: FleetDay): Plan =>
  Object.fromEntries(VEHICLE_ORDER.map((t) => [t, { ...d.types[t].allocated }])) as Plan;

const same = (a: Plan, b: Plan) =>
  VEHICLE_ORDER.every((t) => POINT_ORDER.every((p) => a[t][p] === b[t][p]));

const dayName = (key: string, es: boolean, long = false) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString(es ? "es-MX" : "en-US", {
    weekday: long ? "long" : "short",
    day: "numeric",
    ...(long ? { month: "long" as const } : {}),
    timeZone: "UTC",
  });

/**
 * How many vehicles each pickup point may sell on a day.
 *
 * Nothing has to be planned: an untouched day works as one shared fleet.
 * A number sets that many aside for the point, and 0 closes it.
 */
export function FleetPlanner({ days, from, today, locale }: { days: PlannerDay[]; from: string; today: string; locale: string }) {
  const es = locale === "es";
  const router = useRouter();
  const { run, busy, error, clearError } = useAdminAction(es);
  const [date, setDate] = useState(from);
  const [type, setType] = useState<VehicleType>("buggy");
  const [edits, setEdits] = useState<Record<string, Plan>>({});
  const [copyTo, setCopyTo] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  const day = days.find((d) => d.date === date) ?? days[0];
  const stored = planOf(day);
  const plan = edits[date] ?? stored;
  const dirty = !same(plan, stored);

  const stats = (t: VehicleType) => freeOnDay({ ...day.types[t], allocated: plan[t] });
  const now = stats(type);
  const over = VEHICLE_ORDER.filter((t) => stats(t).unassigned < 0);

  function change(next: Plan) {
    setSaved(false);
    clearError();
    setEdits((e) => ({ ...e, [date]: next }));
  }
  function setQty(point: PointKey, qty: number | undefined) {
    const cells = { ...plan[type] };
    if (qty === undefined) delete cells[point];
    else cells[point] = Math.max(0, qty);
    change({ ...plan, [type]: cells });
  }
  const hotelClosed = VEHICLE_ORDER.every((t) => plan[t].hotel === 0);
  function toggleHotel() {
    change(
      Object.fromEntries(
        VEHICLE_ORDER.map((t) => {
          const cells = { ...plan[t] };
          if (hotelClosed) delete cells.hotel;
          else cells.hotel = 0;
          return [t, cells];
        })
      ) as Plan
    );
  }

  async function save() {
    const dates = [date, ...copyTo];
    if (await run("plan", "/api/admin/allocations", "PUT", { dates, plan })) {
      setEdits((e) => Object.fromEntries(Object.entries(e).filter(([d]) => !dates.includes(d))));
      setCopyTo([]);
      setSaved(true);
    }
  }

  return (
    <AdminCard>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black text-[#0F2035]">{es ? "Reparto por día" : "Plan by day"}</h2>
        <label className="flex items-center gap-2 text-sm text-[#55606E]">
          {es ? "Ir a" : "Go to"}
          <input
            type="date"
            min={today}
            value={date}
            onChange={(e) => {
              const d = e.target.value;
              if (!d || d < today) return;
              if (days.some((x) => x.date === d)) { setDate(d); setSaved(false); setCopyTo([]); }
              else router.push(`/${locale}/admin/fleet?date=${d}`);
            }}
            className="min-h-11 rounded-xl px-3 font-semibold text-[#44505E] ring-1 ring-[#0F2035]/15"
          />
        </label>
      </div>

      {/* Two weeks, one tap each */}
      <div className="-mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-2" role="group" aria-label={es ? "Día" : "Day"}>
        {days.map((d) => {
          const booked = VEHICLE_ORDER.reduce((s, t) => s + freeOnDay(d.types[t]).booked, 0);
          const planned = VEHICLE_ORDER.some((t) => Object.keys(d.types[t].allocated).length > 0);
          const active = d.date === date;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => { setDate(d.date); setSaved(false); setCopyTo([]); clearError(); }}
              aria-pressed={active}
              className={cn(
                "min-w-[4.75rem] shrink-0 rounded-xl px-2.5 py-2 text-center transition-colors",
                active ? "bg-[#1B4F72] text-white" : "bg-[#0F2035]/[0.04] text-[#44505E] hover:bg-[#0F2035]/[0.08]"
              )}
            >
              <span className="block text-sm font-bold">{d.date === today ? (es ? "Hoy" : "Today") : dayName(d.date, es)}</span>
              <span className={cn("block text-xs", active ? "text-white/85" : "text-[#55606E]")}>
                {d.closed ? (es ? "Cerrado" : "Closed") : es ? `${booked} en renta` : `${booked} rented`}
              </span>
              <span className={cn("block text-xs font-semibold", active ? "text-white/85" : "text-[#2F6060]")}>
                {edits[d.date] && !same(edits[d.date], planOf(d)) ? (es ? "sin guardar" : "unsaved") : planned ? (es ? "repartido" : "planned") : "\u00a0"}
              </span>
            </button>
          );
        })}
      </div>

      <h3 className="mb-3 font-bold text-[#0F2035] first-letter:uppercase">{dayName(date, es, true)}</h3>
      {day.closed && (
        <p className="mb-4 rounded-xl bg-[#FFFBEB] px-4 py-3 text-sm font-semibold text-[#7a3a0c]">
          {es ? "Este día está bloqueado completo desde el calendario: no se puede reservar nada." : "This whole day is blocked from the calendar: nothing can be booked."}
        </p>
      )}

      <div className="mb-4 grid grid-cols-3 gap-2" role="group" aria-label={es ? "Tipo de vehículo" : "Vehicle type"}>
        {VEHICLE_ORDER.map((t) => {
          const s = stats(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cn(
                "rounded-xl border-2 px-3 py-2.5 text-left transition-colors",
                type === t ? "border-[#1B4F72] bg-[#1B4F72]/5" : "border-transparent bg-[#0F2035]/[0.04] hover:bg-[#0F2035]/[0.07]"
              )}
            >
              <span className="block text-sm font-bold text-[#0F2035]">{SHORT[t][es ? "es" : "en"]}</span>
              <span className={cn("block text-xs", s.unassigned < 0 ? "font-bold text-[#b91c1c]" : "text-[#55606E]")}>
                {es ? `${s.total} de ${s.exists} libres` : `${s.total} of ${s.exists} free`}
              </span>
            </button>
          );
        })}
      </div>

      <ul className="divide-y divide-[#0F2035]/[0.07] rounded-xl ring-1 ring-[#0F2035]/[0.08]">
        {POINT_ORDER.map((p) => {
          const qty = plan[type][p];
          const booked = day.types[type].booked[p] ?? 0;
          const ships = day.ships[p] ?? [];
          const label = pointLabel(p, locale);
          return (
            <li key={p} className="flex items-center gap-x-3 px-3.5 py-3 sm:px-4">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[#0F2035]">{label}</p>
                <p className="text-xs text-[#55606E]">
                  {es ? `${booked} ${booked === 1 ? "reservado" : "reservados"}` : `${booked} booked`}
                  {ships.length > 0 && (
                    <span title={ships.join(", ")}>
                      {" · "}{ships.length} {es ? (ships.length === 1 ? "barco" : "barcos") : ships.length === 1 ? "ship" : "ships"}
                    </span>
                  )}
                </p>
                {qty === undefined && now.unassigned <= 0 && (
                  <p className="text-xs font-semibold text-[#92400e]">{es ? "No recibe reservas: ya repartiste todos" : "Takes no bookings: all are set aside"}</p>
                )}
                {qty !== undefined && qty > 0 && booked > qty && (
                  <p className="text-xs font-semibold text-[#b91c1c]">{es ? "Ya hay más reservas que este número" : "Already booked past this number"}</p>
                )}
                {qty === 0 && booked > 0 && (
                  <p className="text-xs font-semibold text-[#b91c1c]">
                    {es ? "Cerrado para nuevas; las reservas que ya tienes siguen en pie" : "Closed to new ones; the bookings you have still stand"}
                  </p>
                )}
                {qty !== undefined && (
                  <button
                    type="button"
                    onClick={() => setQty(p, undefined)}
                    aria-label={es ? `Volver ${label} a compartido` : `Set ${label} back to shared`}
                    className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-[#1B4F72] hover:underline"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> {es ? "Compartir" : "Share"}
                  </button>
                )}
              </div>
              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  disabled={qty === 0}
                  onClick={() => setQty(p, (qty ?? 1) - 1)}
                  aria-label={qty === undefined ? (es ? `Cerrar ${label}` : `Close ${label}`) : es ? `Uno menos en ${label}` : `One less at ${label}`}
                  className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-gray-200 text-[#44505E] hover:border-[#1B4F72] disabled:opacity-30"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <span
                  aria-live="polite"
                  className={cn(
                    "w-[5.25rem] text-center",
                    qty === undefined ? "text-sm font-semibold text-[#55606E]" : qty === 0 ? "text-sm font-bold text-[#b91c1c]" : "text-xl font-black tabular-nums text-[#1B4F72]"
                  )}
                >
                  {qty === undefined ? (es ? "Compartido" : "Shared") : qty === 0 ? (es ? "Cerrado" : "Closed") : qty}
                </span>
                <button
                  type="button"
                  disabled={now.unassigned <= 0}
                  onClick={() => setQty(p, qty === undefined ? Math.min(Math.max(1, booked), now.unassigned) : qty + 1)}
                  aria-label={es ? `Uno más en ${label}` : `One more at ${label}`}
                  className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-gray-200 text-[#44505E] hover:border-[#1B4F72] disabled:opacity-30"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <p className={cn("mt-3 text-sm", now.unassigned < 0 ? "font-semibold text-[#b91c1c]" : "text-[#55606E]")} role="status">
        {now.unassigned < 0
          ? es
            ? `Repartiste ${-now.unassigned} de más: ese día solo hay ${now.exists}.`
            : `That's ${-now.unassigned} too many: only ${now.exists} exist that day.`
          : es
          ? `${now.unassigned} sin repartir. Los puntos en “Compartido” usan esos; uno en “Cerrado” no recibe reservas.`
          : `${now.unassigned} not set aside. Points on “Shared” use those; one on “Closed” takes no bookings.`}
        {day.types[type].outOfService > 0 &&
          (es ? ` (${day.types[type].outOfService} fuera de servicio.)` : ` (${day.types[type].outOfService} out of service.)`)}
      </p>

      <button
        type="button"
        onClick={toggleHotel}
        className={cn(
          "mt-4 min-h-11 rounded-xl px-4 text-sm font-bold ring-1",
          hotelClosed ? "bg-white text-[#1B4F72] ring-[#1B4F72]/30" : "bg-white text-[#A8411F] ring-[#A8411F]/30 hover:bg-[#A8411F]/[0.05]"
        )}
      >
        {hotelClosed
          ? es ? "Volver a abrir entregas a hotel" : "Reopen hotel deliveries"
          : es ? "No hacer entregas a hotel este día" : "No hotel deliveries this day"}
      </button>

      <details className="mt-3">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-[#1B4F72]">
          {es ? "Usar este reparto también en otros días" : "Use this plan on other days too"}
        </summary>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {days.filter((d) => d.date !== date).map((d) => {
            const on = copyTo.includes(d.date);
            return (
              <button
                key={d.date}
                type="button"
                aria-pressed={on}
                onClick={() => { setSaved(false); setCopyTo((c) => (on ? c.filter((x) => x !== d.date) : [...c, d.date])); }}
                className={cn("min-h-11 rounded-xl px-3 text-sm font-semibold", on ? "bg-[#1B4F72] text-white" : "bg-[#0F2035]/[0.05] text-[#44505E]")}
              >
                {dayName(d.date, es)}
              </button>
            );
          })}
        </div>
      </details>

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-[#b91c1c]">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || over.length > 0 || (!dirty && copyTo.length === 0)}
          className="min-h-12 rounded-xl bg-[#C05232] px-6 font-bold text-white hover:bg-[#A8411F] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busy
            ? es ? "Guardando…" : "Saving…"
            : copyTo.length
            ? es ? `Guardar en ${copyTo.length + 1} días` : `Save on ${copyTo.length + 1} days`
            : es ? "Guardar reparto" : "Save plan"}
        </button>
        {dirty && (
          <button
            type="button"
            onClick={() => { clearError(); setEdits((e) => Object.fromEntries(Object.entries(e).filter(([d]) => d !== date))); }}
            className="min-h-11 px-2 text-sm font-bold text-[#55606E] hover:underline"
          >
            {es ? "Descartar cambios" : "Discard changes"}
          </button>
        )}
        {saved && !dirty && !busy && (
          <span role="status" className="text-sm font-bold text-[#047857]">{es ? "Guardado. Ya aplica en la página." : "Saved. It's live on the site."}</span>
        )}
      </div>
    </AdminCard>
  );
}
