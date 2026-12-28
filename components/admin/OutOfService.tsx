"use client";
import { useState } from "react";
import { AlertTriangle, Minus, Plus, Wrench } from "lucide-react";
import { cn, SHORT, VEHICLES, type VehicleType } from "@/lib/utils";
import { addDays } from "@/lib/rental";
import { AdminCard } from "./AdminShell";
import { useAdminAction } from "./useAdminAction";

export type BlockRow = { id: string; type: VehicleType; qty: number; start: string; end: string | null; reason: string | null };

/** Vehicles that cannot be rented for a while: workshop, repairs, borrowed. */
export function OutOfService({ blocks, today, locale, types }: { blocks: BlockRow[]; today: string; locale: string; types: VehicleType[] }) {
  const es = locale === "es";
  const { run, busy, error } = useAdminAction(es);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<VehicleType | null>(null);
  const [qty, setQty] = useState(1);
  const [start, setStart] = useState(today);
  /** Number of days, "date" for an exact end, or null for "until I say so". */
  const [length, setLength] = useState<number | "date" | null>(7);
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");

  const lastDay = typeof length === "number" ? addDays(start, length - 1) : length === "date" ? end : null;
  const ready = type !== null && start && (length !== "date" || (end && end >= start));

  const day = (key: string) =>
    new Date(`${key}T12:00:00Z`).toLocaleDateString(es ? "es-MX" : "en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  async function save() {
    const ok = await run("block", "/api/admin/vehicle-blocks", "POST", {
      vehicleType: type, qty, startDate: start, endDate: lastDay, reason,
    });
    if (!ok) return;
    setOpen(false); setType(null); setQty(1); setStart(today); setLength(7); setEnd(""); setReason("");
  }

  const chip = (on: boolean) =>
    cn("min-h-11 rounded-xl px-4 text-sm font-bold", on ? "bg-[#1B4F72] text-white" : "bg-[#0F2035]/[0.05] text-[#44505E] hover:bg-[#0F2035]/[0.09]");

  return (
    <AdminCard>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black text-[#0F2035]">{es ? "Fuera de servicio" : "Out of service"}</h2>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="flex min-h-11 items-center gap-2 rounded-xl bg-[#1B4F72] px-4 text-sm font-bold text-white hover:bg-[#154060]">
            <Wrench className="w-4 h-4" aria-hidden="true" /> {es ? "Sacar un vehículo" : "Take a vehicle out"}
          </button>
        )}
      </div>

      {blocks.length === 0 && !open && (
        <p className="mt-2 text-sm text-[#55606E]">{es ? "Toda la flota está disponible." : "The whole fleet is available."}</p>
      )}
      {blocks.length > 0 && (
        <ul className="mt-3 divide-y divide-[#0F2035]/[0.07]">
          {blocks.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1 basis-52">
                <p className="font-bold text-[#0F2035]">{b.qty} {SHORT[b.type]?.[es ? "es" : "en"] ?? b.type}{b.reason ? `: ${b.reason}` : ""}</p>
                <p className="text-sm text-[#55606E]">
                  {b.end
                    ? es ? `Del ${day(b.start)} al ${day(b.end)}` : `${day(b.start)} to ${day(b.end)}`
                    : es ? `Desde el ${day(b.start)}, hasta que lo regreses` : `From ${day(b.start)}, until you bring it back`}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(b.id, `/api/admin/vehicle-blocks/${b.id}`, "DELETE")}
                className="min-h-11 rounded-xl px-4 text-sm font-bold text-[#047857] ring-1 ring-[#047857]/30 hover:bg-[#047857]/[0.06] disabled:opacity-60"
              >
                {es ? "Ya está disponible" : "It's available again"}
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="mt-4 space-y-5 rounded-xl bg-[#F0F4F8] p-4">
          <div role="group" aria-label={es ? "Vehículo" : "Vehicle"}>
            <p className="mb-2 text-sm font-bold text-[#0F2035]">{es ? "¿Cuál?" : "Which one?"}</p>
            <div className="flex flex-wrap items-center gap-2">
              {types.map((t) => (
                <button key={t} type="button" aria-pressed={type === t} onClick={() => { setType(t); setQty(1); }} className={cn(chip(type === t), type !== t && "bg-white")}>
                  {SHORT[t][es ? "es" : "en"]}
                </button>
              ))}
              {type && VEHICLES[type].stock > 1 && (
                <span className="flex items-center gap-1">
                  <button type="button" disabled={qty <= 1} onClick={() => setQty(qty - 1)} aria-label={es ? "Uno menos" : "One less"} className="flex h-11 w-11 items-center justify-center rounded-full bg-white disabled:opacity-40">
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="w-8 text-center text-lg font-black tabular-nums text-[#1B4F72]" aria-live="polite">{qty}</span>
                  <button type="button" disabled={qty >= VEHICLES[type].stock} onClick={() => setQty(qty + 1)} aria-label={es ? "Uno más" : "One more"} className="flex h-11 w-11 items-center justify-center rounded-full bg-white disabled:opacity-40">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </span>
              )}
            </div>
          </div>

          <div role="group" aria-label={es ? "Duración" : "How long"}>
            <p className="mb-2 text-sm font-bold text-[#0F2035]">{es ? "¿Por cuánto tiempo?" : "For how long?"}</p>
            <div className="flex flex-wrap gap-2">
              {[1, 3, 7].map((n) => (
                <button key={n} type="button" aria-pressed={length === n} onClick={() => setLength(n)} className={cn(chip(length === n), length !== n && "bg-white")}>
                  {n} {es ? (n === 1 ? "día" : "días") : n === 1 ? "day" : "days"}
                </button>
              ))}
              <button type="button" aria-pressed={length === "date"} onClick={() => setLength("date")} className={cn(chip(length === "date"), length !== "date" && "bg-white")}>
                {es ? "Hasta una fecha" : "Until a date"}
              </button>
              <button type="button" aria-pressed={length === null} onClick={() => setLength(null)} className={cn(chip(length === null), length !== null && "bg-white")}>
                {es ? "Hasta que lo regrese" : "Until I bring it back"}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold text-[#44505E]">
              <label>
                {es ? "Desde" : "From"}
                <input type="date" min={today} value={start} onChange={(e) => e.target.value && setStart(e.target.value)} className="ml-2 min-h-11 rounded-xl bg-white px-3" />
              </label>
              {length === "date" && (
                <label>
                  {es ? "Hasta" : "Until"}
                  <input type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} className="ml-2 min-h-11 rounded-xl bg-white px-3" />
                </label>
              )}
            </div>
          </div>

          <label className="block text-sm font-bold text-[#0F2035]">
            {es ? "Motivo (opcional)" : "Reason (optional)"}
            <input type="text" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={es ? "ej. Servicio general en Cancún" : "e.g. Full service in Cancun"} className="form-input mt-1.5 font-normal" />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={save} disabled={!ready || busy} className="min-h-12 rounded-xl bg-[#C05232] px-6 font-bold text-white hover:bg-[#A8411F] disabled:opacity-45">
              {busy ? (es ? "Guardando…" : "Saving…") : es ? "Sacar de servicio" : "Take out of service"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-2 text-sm font-bold text-[#55606E] hover:underline">
              {es ? "Cancelar" : "Cancel"}
            </button>
            {type && lastDay && (
              <span className="text-sm text-[#55606E]">{es ? `Vuelve a estar disponible el ${day(addDays(lastDay, 1))}` : `Available again on ${day(addDays(lastDay, 1))}`}</span>
            )}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm font-semibold text-[#b91c1c]">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
    </AdminCard>
  );
}
