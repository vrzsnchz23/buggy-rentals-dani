"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Anchor, Check, ChevronDown, HelpCircle, Hotel, KeyRound, Loader2, MapPin,
  MessageCircle, Phone, RefreshCw, RotateCcw, Ship, StickyNote, Undo2,
} from "lucide-react";
import { cn, countVehicles, VEHICLE_ORDER, type VehicleType } from "@/lib/utils";
import { CRUISE_POINTS, POINT_ORDER, pointLabel, type BookingPoint, type PointKey } from "@/lib/points";
import { addDays } from "@/lib/rental";
import { EmptyState } from "@/components/admin/AdminShell";
import { useAdminAction } from "./useAdminAction";

export type BoardBooking = {
  id: string;
  code: string;
  name: string;
  phone: string;
  point: BookingPoint;
  /** "HH:MM", island time. */
  time: string | null;
  items: Array<{ type: VehicleType; qty: number }>;
  ship: string | null;
  hotel: string | null;
  notes: string | null;
  balance: number;
  paymentStatus: string;
  returnDate: string | null;
  handedOver: boolean;
  completed: boolean;
  schedulePoint: PointKey | null;
  placedBySchedule: boolean;
  whatsapp: string;
};

type BoardShip = { ship: string; point: PointKey | null; eta: string | null };

const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const vehicles = (list: BoardBooking[]) => list.reduce((s, b) => s + b.items.reduce((t, i) => t + i.qty, 0), 0);

const ICONS: Record<BookingPoint, typeof Anchor> = {
  puerta_maya: Anchor, ssa: Anchor, punta_langosta: Anchor, downtown: MapPin, hotel: Hotel, unsure: HelpCircle,
};

export function TodayBoard({
  locale, date, today, title, out, back, unfinished, ships, synced,
}: {
  locale: string;
  date: string;
  today: string;
  title: string;
  out: BoardBooking[];
  back: BoardBooking[];
  unfinished: BoardBooking[];
  ships: BoardShip[];
  synced: string | null;
}) {
  const es = locale === "es";
  const router = useRouter();
  const action = useAdminAction(es);
  const href = (d: string) => `/${locale}/admin/today${d === today ? "" : `?date=${d}`}`;

  // It stays open on a phone at the pier all morning, while bookings come in.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const byTime = (a: BoardBooking, b: BoardBooking) =>
    Number(a.handedOver) - Number(b.handedOver) || (a.time ?? "99").localeCompare(b.time ?? "99");
  const groups = (["unsure", ...POINT_ORDER] as BookingPoint[])
    .map((point) => ({ point, list: out.filter((b) => b.point === point).sort(byTime) }))
    .filter((g) => g.list.length > 0);

  const waiting = out.filter((b) => !b.handedOver);
  const toCollect = waiting.reduce((s, b) => s + b.balance, 0);
  const toPrepare = VEHICLE_ORDER.map((type) => {
    const qty = waiting.flatMap((b) => b.items).reduce((s, i) => s + (i.type === type ? i.qty : 0), 0);
    return { type, qty };
  }).filter((v) => v.qty > 0);

  const tabs = [
    { d: today, label: es ? "Hoy" : "Today" },
    { d: addDays(today, 1), label: es ? "Mañana" : "Tomorrow" },
    { d: addDays(today, 2), label: es ? "Pasado mañana" : "In 2 days" },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-[1.75rem] sm:text-[2.125rem] font-black text-[#0F2035] leading-tight tracking-[-0.02em] first-letter:uppercase">
          {title}
        </h1>
        <nav aria-label={es ? "Elegir día" : "Choose a day"} className="mt-4 flex flex-wrap items-center gap-2">
          {tabs.map((t) => (
            <Link
              key={t.d}
              href={href(t.d)}
              aria-current={date === t.d ? "page" : undefined}
              className={cn(
                "min-h-11 px-4 rounded-xl text-sm font-bold flex items-center transition-colors",
                date === t.d ? "bg-[#1B4F72] text-white" : "bg-white text-[#44505E] ring-1 ring-[#0F2035]/10 hover:bg-[#1B4F72]/[0.05]"
              )}
            >
              {t.label}
            </Link>
          ))}
          <label className="sr-only" htmlFor="board-date">{es ? "Otra fecha" : "Another date"}</label>
          <input
            id="board-date"
            type="date"
            value={date}
            onChange={(e) => e.target.value && router.push(href(e.target.value))}
            className="min-h-11 rounded-xl bg-white px-3 text-sm font-semibold text-[#44505E] ring-1 ring-[#0F2035]/10"
          />
        </nav>
      </header>

      {out.length > 0 && (
        <dl className="grid grid-cols-2 sm:grid-cols-[auto_auto_1fr] gap-x-8 gap-y-4 rounded-2xl bg-[#0F2035] px-5 py-4 text-white">
          <Figure label={es ? "Por entregar" : "To hand over"} value={es ? `${waiting.length} de ${out.length}` : `${waiting.length} of ${out.length}`} />
          <Figure label={es ? "Por cobrar" : "To collect"} value={usd(toCollect)} />
          <Figure
            className="col-span-2 sm:col-span-1"
            label={es ? "Vehículos por preparar" : "Vehicles to prepare"}
            value={toPrepare.length ? toPrepare.map((v) => countVehicles(v.type, v.qty, locale)).join(" · ") : es ? "Todo entregado" : "All handed over"}
          />
        </dl>
      )}

      {action.error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-[#b91c1c] ring-1 ring-red-200">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> {action.error}
        </p>
      )}

      {out.length === 0 && back.length === 0 && (
        <div className="rounded-2xl bg-white">
          <EmptyState icon={KeyRound}>{es ? "No hay reservas para este día." : "No bookings for this day."}</EmptyState>
        </div>
      )}

      {groups.map(({ point, list }) => (
        <PointGroup key={point} point={point} list={list} ships={ships} locale={locale} action={action} />
      ))}

      {back.length > 0 && (
        <section>
          <GroupTitle icon={RotateCcw} title={es ? "Regresan" : "Coming back"} meta={count(back.length, vehicles(back), es)} />
          <ul className="space-y-2">
            {back.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-white p-4 ring-1 ring-[#0F2035]/[0.06]">
                <div className="min-w-0 flex-1 basis-48">
                  <BookingName b={b} locale={locale} />
                  <p className="text-sm text-[#55606E]">
                    {items(b, es)} · {b.hotel ? `Hotel: ${b.hotel}` : pointLabel(b.point, locale)}
                  </p>
                </div>
                <Contact b={b} es={es} />
                <button
                  type="button"
                  disabled={action.busy}
                  onClick={() => action.run(`back-${b.id}`, `/api/admin/bookings/${b.id}`, "PATCH", { status: "completed" })}
                  className="min-h-11 rounded-xl bg-[#047857] px-4 text-sm font-bold text-white hover:bg-[#065f46] disabled:opacity-60"
                >
                  {es ? "Ya regresó" : "It's back"}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[#55606E]">
            {es ? "Al marcar “Ya regresó” se le manda al cliente el correo para pedir su reseña." : "Marking “It's back” emails the guest asking for a review."}
          </p>
        </section>
      )}

      {unfinished.length > 0 && (
        <details className="rounded-2xl bg-white ring-1 ring-[#0F2035]/[0.06] group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 text-sm font-bold text-[#0F2035]">
            <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            {es ? `No terminaron de pagar (${unfinished.length})` : `Didn't finish paying (${unfinished.length})`}
          </summary>
          <div className="px-4 pb-4">
            <p className="mb-3 text-sm text-[#55606E]">
              {es
                ? "Llegaron a la página de pago y no completaron. No apartan vehículo después de 40 minutos. Un mensaje puede recuperarlos."
                : "They reached the payment page and didn't complete it. After 40 minutes they no longer hold a vehicle. A message can win them back."}
            </p>
            <ul className="divide-y divide-[#0F2035]/[0.07]">
              {unfinished.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <BookingName b={b} locale={locale} />
                    <p className="text-sm text-[#55606E]">{items(b, es)} · {pointLabel(b.point, locale)}</p>
                  </div>
                  <Contact b={{ ...b, whatsapp: b.whatsapp.split("?")[0] }} es={es} />
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}

      <PortSchedule ships={ships} synced={synced} date={date} today={today} locale={locale} action={action} />
    </div>
  );
}

type Action = ReturnType<typeof useAdminAction>;

const count = (bookings: number, cars: number, es: boolean) =>
  es
    ? `${bookings} ${bookings === 1 ? "reserva" : "reservas"}, ${cars} ${cars === 1 ? "vehículo" : "vehículos"}`
    : `${bookings} ${bookings === 1 ? "booking" : "bookings"}, ${cars} ${cars === 1 ? "vehicle" : "vehicles"}`;

const items = (b: BoardBooking, es: boolean) => b.items.map((i) => countVehicles(i.type, i.qty, es ? "es" : "en")).join(" + ");

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-semibold text-[#B6C2D1]">{label}</dt>
      <dd className="text-xl font-black tabular-nums">{value}</dd>
    </div>
  );
}

function GroupTitle({ icon: Icon, title, meta, alert = false }: { icon: typeof Anchor; title: string; meta: string; alert?: boolean }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3">
      <h2 className={cn("flex items-center gap-2 text-lg font-black", alert ? "text-[#92400e]" : "text-[#0F2035]")}>
        <Icon className="w-5 h-5 self-center" aria-hidden="true" /> {title}
      </h2>
      <p className="text-sm text-[#55606E]">{meta}</p>
    </div>
  );
}

function PointGroup({
  point, list, ships, locale, action,
}: { point: BookingPoint; list: BoardBooking[]; ships: BoardShip[]; locale: string; action: Action }) {
  const es = locale === "es";
  const unsure = point === "unsure";
  const inPort = ships.filter((s) => s.point === point);
  return (
    <section className={cn(unsure && "rounded-2xl bg-[#FFFBEB] p-4 ring-1 ring-[#92400e]/20")}>
      <GroupTitle icon={ICONS[point]} title={pointLabel(point, locale)} meta={count(list.length, vehicles(list), es)} alert={unsure} />
      {inPort.length > 0 && (
        <p className="-mt-1 mb-2.5 text-sm text-[#55606E]">
          {es ? "En el muelle: " : "In port: "}
          {inPort.map((s) => (s.eta ? `${s.ship} (${clock(s.eta)})` : s.ship)).join(", ")}
        </p>
      )}
      <ul className="space-y-2">
        {list.map((b) => <BookingCard key={b.id} b={b} locale={locale} action={action} />)}
      </ul>
    </section>
  );
}

function BookingName({ b, locale }: { b: BoardBooking; locale: string }) {
  return (
    <Link href={`/${locale}/admin/bookings/${b.id}`} className="font-bold text-[#0F2035] hover:underline underline-offset-2">
      {b.name}
    </Link>
  );
}

function Contact({ b, es }: { b: BoardBooking; es: boolean }) {
  const tile = "w-11 h-11 rounded-xl flex items-center justify-center transition-colors";
  return (
    <div className="flex gap-1.5 shrink-0">
      <a
        href={b.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={es ? `WhatsApp a ${b.name}` : `WhatsApp ${b.name}`}
        className={cn(tile, "bg-[#157038]/10 text-[#157038] hover:bg-[#157038]/20")}
      >
        <MessageCircle className="w-5 h-5" aria-hidden="true" />
      </a>
      <a
        href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}
        aria-label={es ? `Llamar a ${b.name}` : `Call ${b.name}`}
        className={cn(tile, "bg-[#1B4F72]/10 text-[#1B4F72] hover:bg-[#1B4F72]/20")}
      >
        <Phone className="w-5 h-5" aria-hidden="true" />
      </a>
    </div>
  );
}

function BookingCard({ b, locale, action }: { b: BoardBooking; locale: string; action: Action }) {
  const es = locale === "es";
  const [moving, setMoving] = useState(false);
  /** The payment status before "hand over and collect", so undoing undoes both. */
  const [collectedFrom, setCollectedFrom] = useState<string | null>(null);
  const patch = (key: string, body: Record<string, unknown>) =>
    action.run(`${key}-${b.id}`, `/api/admin/bookings/${b.id}`, "PATCH", body);
  const spinning = action.sending?.endsWith(b.id);

  if (b.handedOver) {
    return (
      <li className="flex items-center gap-3 rounded-2xl bg-white/60 px-4 py-2 ring-1 ring-[#0F2035]/[0.05]">
        <Check className="w-4 h-4 shrink-0 text-[#047857]" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-[#55606E]">
          <BookingName b={b} locale={locale} /> · {items(b, es)} · {es ? "entregado" : "handed over"}
          {b.balance > 0 && <strong className="text-[#A8411F]"> · {es ? "debe" : "owes"} {usd(b.balance)}</strong>}
        </p>
        {b.balance > 0 && (
          <button type="button" disabled={action.busy} onClick={() => patch("pay", { paymentStatus: "paid" })} className="min-h-11 px-2 text-sm font-bold text-[#1B4F72] hover:underline disabled:opacity-60">
            {es ? "Ya pagó" : "Paid"}
          </button>
        )}
        {!b.completed && (
          <button
            type="button"
            disabled={action.busy}
            onClick={async () => {
              const undone = await patch("undo", { handedOver: false, ...(collectedFrom ? { paymentStatus: collectedFrom } : {}) });
              if (undone) setCollectedFrom(null);
            }}
            aria-label={es ? `Deshacer la entrega de ${b.name}` : `Undo handover for ${b.name}`}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#55606E] hover:bg-[#0F2035]/[0.05] disabled:opacity-60"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </li>
    );
  }

  return (
    <li className="rounded-2xl bg-white p-4 shadow-sm shadow-[#0F2035]/[0.04] ring-1 ring-[#0F2035]/[0.06]">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="w-[4.75rem] shrink-0 whitespace-nowrap text-base font-black tabular-nums text-[#1B4F72]">
          {b.time ? clock(b.time) : <span className="text-sm font-semibold text-[#55606E]">{es ? "Sin hora" : "No time"}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <BookingName b={b} locale={locale} />
          <p className="text-sm font-semibold text-[#44505E]">{items(b, es)}</p>
          {(b.ship || b.hotel) && (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-[#55606E]">
              {b.hotel ? <Hotel className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> : <Ship className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
              <span className="min-w-0 break-words">
                {b.hotel || b.ship}
                {b.placedBySchedule && (es ? " (muelle según el calendario oficial)" : " (pier from the port schedule)")}
              </span>
            </p>
          )}
          {b.returnDate && (
            <p className="mt-1 text-sm text-[#55606E]">
              {es ? "Regresa el " : "Returns "}
              {new Date(`${b.returnDate}T12:00:00Z`).toLocaleDateString(es ? "es-MX" : "en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
            </p>
          )}
          {b.notes && (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-[#44505E]">
              <StickyNote className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> <span className="min-w-0 break-words">{b.notes}</span>
            </p>
          )}
        </div>
      </div>

      {b.schedulePoint && b.point !== "unsure" && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-[#FFFBEB] px-3.5 py-2.5 text-sm text-[#7a3a0c]">
          <span className="flex-1 basis-56">
            {es
              ? `Su barco llega a ${pointLabel(b.schedulePoint, "es")}, según el calendario oficial.`
              : `Their ship docks at ${pointLabel(b.schedulePoint, "en")}, according to the port schedule.`}
          </span>
          <button type="button" disabled={action.busy} onClick={() => patch("move", { meetingPoint: b.schedulePoint })} className="min-h-11 rounded-lg px-2 font-bold underline underline-offset-2 disabled:opacity-60">
            {es ? "Moverlo ahí" : "Move them there"}
          </button>
        </div>
      )}

      {(b.point === "unsure" || moving) && (
        <div className="mt-3">
          <p className="mb-1.5 text-sm font-semibold text-[#44505E]">{es ? "¿Dónde lo recibimos?" : "Where do we meet them?"}</p>
          <div className="flex flex-wrap gap-2">
            {(moving ? POINT_ORDER : CRUISE_POINTS).filter((p) => p !== b.point).map((p) => (
              <button
                key={p}
                type="button"
                disabled={action.busy}
                onClick={async () => { if (await patch("move", { meetingPoint: p })) setMoving(false); }}
                className={cn(
                  "min-h-11 rounded-xl px-3.5 text-sm font-bold ring-1 disabled:opacity-60",
                  b.schedulePoint === p ? "bg-[#1B4F72] text-white ring-[#1B4F72]" : "bg-white text-[#1B4F72] ring-[#1B4F72]/30 hover:bg-[#1B4F72]/[0.06]"
                )}
              >
                {pointLabel(p, locale)}
                {b.schedulePoint === p && (es ? " (calendario)" : " (schedule)")}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#0F2035]/[0.07] pt-3">
        <Contact b={b} es={es} />
        <button
          type="button"
          onClick={() => setMoving((m) => !m)}
          aria-expanded={moving}
          className={cn("min-h-11 rounded-xl px-3 text-sm font-bold text-[#1B4F72] hover:bg-[#1B4F72]/[0.07]", b.point === "unsure" && "hidden")}
        >
          {moving ? (es ? "Cerrar" : "Close") : es ? "Mover" : "Move"}
        </button>
          {b.balance > 0 && (
            <button
              type="button"
              disabled={action.busy}
              onClick={() => patch("hand", { handedOver: true })}
              className="ml-auto min-h-11 whitespace-nowrap rounded-xl px-3 text-sm font-bold text-[#55606E] hover:bg-[#0F2035]/[0.05] disabled:opacity-60"
            >
              {es ? "Sin cobrar" : "Not paid"}
            </button>
          )}
          <button
            type="button"
            disabled={action.busy}
            onClick={async () => {
              const before = b.balance > 0 ? b.paymentStatus : null;
              const ok = await patch("hand", { handedOver: true, ...(before ? { paymentStatus: "paid" } : {}) });
              if (ok) setCollectedFrom(before);
            }}
            className={cn("flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#C05232] px-4 sm:w-auto text-sm font-bold text-white hover:bg-[#A8411F] disabled:opacity-60", b.balance === 0 && "sm:ml-auto")}
          >
            {spinning ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <KeyRound className="w-4 h-4" aria-hidden="true" />}
            {b.balance > 0 ? (es ? `Entregar y cobrar ${usd(b.balance)}` : `Hand over, collect ${usd(b.balance)}`) : es ? "Entregar (pagado)" : "Hand over (paid)"}
          </button>
      </div>
    </li>
  );
}

function PortSchedule({
  ships, synced, date, today, locale, action,
}: { ships: BoardShip[]; synced: string | null; date: string; today: string; locale: string; action: Action }) {
  const es = locale === "es";
  if (date < today) return null;
  return (
    <section className="rounded-2xl bg-white p-4 sm:p-5 ring-1 ring-[#0F2035]/[0.06]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-[#0F2035]">{es ? "Cruceros de este día" : "Ships this day"}</h2>
        <button
          type="button"
          disabled={action.busy}
          onClick={() => action.run("sync", "/api/admin/cruise-sync", "POST", { date })}
          className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-[#1B4F72] hover:bg-[#1B4F72]/[0.07] disabled:opacity-60"
        >
          <RefreshCw className={cn("w-4 h-4", action.sending === "sync" && "animate-spin")} aria-hidden="true" />
          {es ? "Actualizar" : "Refresh"}
        </button>
      </div>
      {ships.length > 0 ? (
        <div className="mt-2 grid gap-4 sm:grid-cols-3">
          {CRUISE_POINTS.map((p) => {
            const here = ships.filter((s) => s.point === p);
            return (
              <div key={p}>
                <h3 className="text-sm font-bold text-[#1B4F72]">{pointLabel(p, locale)}</h3>
                {here.length === 0 ? (
                  <p className="text-sm text-[#55606E]">{es ? "Sin barcos" : "No ships"}</p>
                ) : (
                  <ul className="text-sm text-[#44505E]">
                    {here.map((s) => (
                      <li key={s.ship} className="flex justify-between gap-3 py-0.5">
                        <span>{s.ship}</span>
                        <span className="shrink-0 tabular-nums text-[#55606E]">{s.eta ? clock(s.eta) : es ? "ya en puerto" : "in port"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-1 text-sm text-[#55606E]">
          {es ? "El puerto aún no publica barcos para esta fecha." : "The port hasn't published ships for this date yet."}
        </p>
      )}
      <p className="mt-3 text-xs text-[#55606E]">
        {synced
          ? es ? `Fuente: APIQROO, leído el ${synced}` : `Source: APIQROO, read ${synced}`
          : es ? "Fuente: APIQROO. Todavía no se ha podido leer." : "Source: APIQROO. It hasn't been read yet."}
      </p>
    </section>
  );
}
