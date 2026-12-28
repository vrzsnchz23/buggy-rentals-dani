"use client";
import { POINT_ORDER, pointLabel, type BookingPoint } from "@/lib/points";
import { useAdminAction } from "./useAdminAction";

/** Moves a booking to another meeting point. */
export function PointSelect({ id, value, locale }: { id: string; value: BookingPoint; locale: string }) {
  const es = locale === "es";
  const { run, busy, error } = useAdminAction(es);
  return (
    <div className="text-sm">
      <div className="flex items-center justify-between gap-4">
        <label className="text-[#55606E]" htmlFor={`point-${id}`}>{es ? "Punto de entrega" : "Pickup"}</label>
        <select
          id={`point-${id}`}
          value={value}
          disabled={busy}
          onChange={(e) => run("point", `/api/admin/bookings/${id}`, "PATCH", { meetingPoint: e.target.value })}
          className="min-h-11 max-w-[14rem] rounded-xl border-2 border-gray-200 bg-white px-3 font-medium text-[#0F2035] disabled:opacity-50"
        >
          {([...POINT_ORDER, "unsure"] as BookingPoint[]).map((p) => (
            <option key={p} value={p}>{pointLabel(p, locale)}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert" className="mt-1 text-xs font-semibold text-[#b91c1c]">{error}</p>}
    </div>
  );
}
