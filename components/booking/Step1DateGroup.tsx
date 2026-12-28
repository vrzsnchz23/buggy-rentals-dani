"use client";
import { useLocale, useTranslations } from "next-intl";
import { type BookingData } from "./BookingWizard";
import { VEHICLES, VEHICLE_ORDER, calcCartDeposit, formatCurrency, type VehicleType, type CartItem } from "@/lib/utils";
import { rentalDays } from "@/lib/rental";
import { deliveryFee } from "@/lib/hotels";
import { pointLabel, type BookingPoint } from "@/lib/points";
import { MeetingPointPicker } from "./MeetingPointPicker";
import { ChoiceCard } from "./ChoiceCard";
import { useAvailability, useShips } from "./useFleet";
import { Button } from "@/components/ui/Button";
import { DatePicker, DateRangePicker } from "@/components/ui/DatePicker";
import { Minus, Plus, Ship, Home, ShieldCheck, Sailboat } from "lucide-react";

interface Props {
  data: BookingData;
  update: (p: Partial<BookingData>) => void;
  /** Derives the patch from the state at apply time — see BookingWizard. */
  updateWith: (fn: (prev: BookingData) => Partial<BookingData>) => void;
  onNext: () => void;
}

function buildItems(prev: CartItem[], type: VehicleType, qty: number, days: number): CartItem[] {
  const vehicle = VEHICLES[type];
  const clamped = Math.max(0, Math.min(qty, vehicle.stock));
  const existing = prev.filter((i) => i.type !== type);
  if (clamped === 0) return existing;
  return [...existing, { type, qty: clamped, unitPrice: vehicle.price, subtotal: vehicle.price * clamped * days }];
}

function recalcItems(items: CartItem[], days: number): CartItem[] {
  return items.map((i) => ({ ...i, subtotal: i.unitPrice * i.qty * days }));
}

export function Step1DateGroup({ data, update, updateWith, onNext }: Props) {
  const t = useTranslations("booking");
  const locale = useLocale();

  const days = data.customerType === "staying"
    ? rentalDays(data.rentalDate, data.returnDate)
    : 1;

  const { data: availability } = useAvailability(data.rentalDate, data.returnDate);
  const { data: calls, loading: shipsLoading } = useShips(data.customerType === "cruise" ? data.rentalDate : "");
  const ships = calls?.ships ?? [];

  /** How many of a type this guest could take, given where they want it. */
  function freeFor(type: VehicleType): number {
    const stock = VEHICLES[type].stock;
    if (!availability) return stock;
    if (availability.closed) return 0;
    const free = availability.free[type];
    // Before the place is chosen, show the best case, not a false "sold out".
    const options: BookingPoint[] =
      data.meetingPoint ? [data.meetingPoint]
      : data.customerType === "ferry" ? ["downtown"]
      : data.customerType === "cruise" ? ["puerta_maya", "ssa", "punta_langosta", "unsure"]
      : ["downtown", "puerta_maya", "hotel"];
    return Math.min(stock, Math.max(...options.map((p) => free[p])));
  }

  /**
   * Changing how they arrive keeps the date and the vehicles: someone who took
   * "cruise" for the ferry has nothing else to correct. The place does not
   * carry over, and neither does a return date, which only a stay has.
   */
  function setCustomerType(type: BookingData["customerType"]) {
    if (type === data.customerType) return;
    const items = recalcItems(data.items, 1);
    update({
      customerType: type,
      returnDate: "",
      items,
      totalAmount: items.reduce((s, i) => s + i.subtotal, 0),
      meetingPoint: type === "ferry" ? "downtown" : undefined,
      cruiseShip: "",
      cruiseArrival: undefined,
      arrivalFromSchedule: false,
    });
  }

  /**
   * One tap on a stepper, counted from whatever the quantity is when the tap
   * lands rather than from what it was when the button was rendered.
   *
   * It used to take an absolute quantity computed in the click handler from
   * the rendered `qty`. Two taps close enough together to land in one React
   * batch therefore both computed "0 + 1", and the guest who wanted two
   * buggies got one.
   */
  function changeQty(type: VehicleType, delta: number) {
    updateWith((prev) => {
      const prevDays = prev.customerType === "staying"
        ? rentalDays(prev.rentalDate, prev.returnDate)
        : 1;
      const current = prev.items.find((i) => i.type === type)?.qty ?? 0;
      const updated = buildItems(prev.items, type, current + delta, prevDays);
      return {
        items: updated,
        totalAmount: updated.reduce((s, i) => s + i.subtotal, 0),
        depositAmount: calcCartDeposit(updated),
      };
    });
  }

  function getQty(type: VehicleType): number {
    return data.items.find((i) => i.type === type)?.qty ?? 0;
  }

  /** A one-day rental. Another day has other ships, so the ship goes too. */
  function handleDay(val: string) {
    if (val === data.rentalDate) return;
    update({
      rentalDate: val,
      ...(data.customerType === "cruise"
        ? { meetingPoint: undefined, cruiseShip: "", cruiseArrival: undefined, arrivalFromSchedule: false }
        : {}),
    });
  }

  function handleStartDate(val: string) {
    const newDays = data.returnDate ? rentalDays(val, data.returnDate) : 1;
    const updated = recalcItems(data.items, newDays);
    update({
      rentalDate: val,
      items: updated,
      totalAmount: updated.reduce((s, i) => s + i.subtotal, 0),
      depositAmount: calcCartDeposit(updated),
    });
  }

  function handleEndDate(val: string) {
    const newDays = val ? rentalDays(data.rentalDate, val) : 1;
    const updated = recalcItems(data.items, newDays);
    update({
      returnDate: val,
      items: updated,
      totalAmount: updated.reduce((s, i) => s + i.subtotal, 0),
      depositAmount: calcCartDeposit(updated),
    });
  }

  const hasVehicles = data.items.some((i) => i.qty > 0);
  const dateReady = data.customerType === "staying"
    ? !!data.rentalDate && !!data.returnDate
    : !!data.rentalDate;
  const placeReady =
    !!data.meetingPoint &&
    (data.meetingPoint !== "hotel" || !!data.hotelName?.trim()) &&
    (data.meetingPoint !== "unsure" || !!data.cruiseShip?.trim());
  const closed = Boolean(availability?.closed);
  const overbooked = data.items.filter((i) => i.qty > freeFor(i.type));
  const canProceed = dateReady && hasVehicles && placeReady && !closed && overbooked.length === 0;
  const fee = data.meetingPoint === "hotel" ? deliveryFee(data.hotelName, days) : 0;

  // A disabled button with no reason is a dead end — spell out what's still needed.
  const es = locale === "es";
  const missing: string[] = [];
  if (!dateReady) {
    missing.push(
      data.customerType === "staying"
        ? es ? "elige fechas de inicio y regreso" : "choose pickup and return dates"
        : es ? "elige tu fecha" : "choose your date"
    );
  } else if (!placeReady) {
    missing.push(
      data.meetingPoint === "hotel" ? (es ? "elige tu hotel" : "choose your hotel")
      : data.meetingPoint === "unsure" ? (es ? "escribe el nombre de tu barco" : "enter your ship's name")
      : data.customerType === "cruise"
        ? ships.length ? (es ? "elige tu barco" : "choose your ship") : (es ? "elige tu muelle" : "choose your pier")
        : es ? "elige dónde recogerlo" : "choose where to pick it up"
    );
  }
  if (!hasVehicles) missing.push(es ? "elige al menos un vehículo" : "pick at least one vehicle");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-[#1B4F72] mb-1">{t("step1")}</h2>
        <p className="text-[#5A616B] text-sm">{es ? "Cómo llegas, cuándo y qué vehículo quieres" : "How you're arriving, when, and what you'd like to drive"}</p>
      </div>

      {/* How they arrive.
          It used to offer "Cruise ship" or "Staying in Cozumel", so day-trippers
          on the Playa del Carmen ferry — who arrive on a boat, for the day —
          picked the cruise and were expected at a pier they never reach. */}
      <div>
        <p className="form-label mb-3 block" id="visit-type">{es ? "¿Cómo llegas a Cozumel?" : "How are you getting to Cozumel?"}</p>
        <div className="space-y-2.5" role="group" aria-labelledby="visit-type">
          <ChoiceCard
            icon={Ship}
            selected={data.customerType === "cruise"}
            onClick={() => setCustomerType("cruise")}
            title={es ? "En un crucero" : "On a cruise ship"}
            detail={es ? "Mi crucero hace escala aquí: Carnival, Royal Caribbean, MSC…" : "My cruise stops here for the day: Carnival, Royal Caribbean, MSC…"}
          />
          <ChoiceCard
            icon={Sailboat}
            selected={data.customerType === "ferry"}
            onClick={() => setCustomerType("ferry")}
            title={es ? "En el ferry desde Playa del Carmen" : "On the ferry from Playa del Carmen"}
            detail={es ? "Vengo solo por el día desde Playa, Cancún o Tulum" : "Just for the day, from Playa, Cancun or Tulum"}
          />
          <ChoiceCard
            icon={Home}
            selected={data.customerType === "staying"}
            onClick={() => setCustomerType("staying")}
            title={es ? "Me hospedo en Cozumel" : "I'm staying in Cozumel"}
            detail={es ? "Hotel, condominio o Airbnb en la isla" : "Hotel, condo or Airbnb on the island"}
          />
        </div>
      </div>

      {/* Date picker */}
      <div>
        <p className="form-label mb-3 block">{t("date")}</p>
        {data.customerType !== "staying" ? (
          <DatePicker
            value={data.rentalDate}
            onChange={handleDay}
          />
        ) : (
          <DateRangePicker
            startDate={data.rentalDate}
            endDate={data.returnDate}
            onStartChange={handleStartDate}
            onEndChange={handleEndDate}
          />
        )}
        {closed && (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-[#92400e]" role="status">
            {es ? "No operamos en una de esas fechas. Elige otra, por favor." : "We're closed on one of those dates. Please choose another."}
          </p>
        )}
      </div>

      {dateReady && (
        <MeetingPointPicker
          // A new day brings other ships, so the picker starts over with it.
          key={`${data.customerType}-${data.customerType === "cruise" ? data.rentalDate : ""}`}
          data={data}
          update={update}
          onSwitchToFerry={() => setCustomerType("ferry")}
          ships={ships}
          shipsLoading={shipsLoading}
          availability={availability}
          days={days}
        />
      )}

      {/* Vehicle selector */}
      <div className="space-y-3" role="group" aria-labelledby="vehicle-picker">
        <p className="form-label" id="vehicle-picker">{es ? "Vehículos" : "Vehicles"}</p>
        {/* VEHICLE_ORDER, not Object.entries: the order a visitor sees the
            vehicles in is a decision (cheapest first, buggy in the middle
            carrying the "most popular" flag), and it is made once in
            lib/utils so the fleet section and this form cannot drift apart.
            Object key order happened to match — until someone reorders the
            object. */}
        {VEHICLE_ORDER.map((type) => {
          const v = VEHICLES[type];
          const qty = getQty(type);
          const selected = qty > 0;
          const name = es ? v.labelEs : v.label;
          const free = freeFor(type);
          return (
            <div
              key={type}
              className={`relative rounded-xl border-2 p-4 transition-all ${
                selected ? "border-[#1B4F72] bg-[#1B4F72]/5" : "border-gray-200"
              }`}
            >
              {/* The same badge the fleet section shows. Someone who came here
                  from the home page having decided on the buggy should not
                  have to re-identify it in a list of three. */}
              {v.popular && (
                <span className="absolute -top-2 left-4 bg-[#C05232] text-white text-[0.6rem] font-black uppercase tracking-wider px-2 py-0.5 rounded-full">
                  {es ? "Más popular" : "Most popular"}
                </span>
              )}
              {/* Two rows on a phone, one from sm up.
                  Four columns — emoji, name, price, stepper — left the name
                  about 90px wide on a 375px screen, so "Up to 5 people · Air
                  conditioning" broke across three lines and collided with the
                  price. Stacking gives the description the full width and the
                  stepper a row of its own. */}
              <div className="sm:flex sm:items-center sm:gap-4">
                <div className="flex items-start gap-3 sm:flex-1 sm:min-w-0 sm:items-center">
                  <div className="text-2xl leading-none mt-0.5 sm:mt-0" aria-hidden="true">{v.emoji}</div>
                  <div className="min-w-0">
                    <div className="font-bold text-[#1B4F72] text-sm">{name}</div>
                    <div className="text-xs text-[#5A616B]">{es ? v.descriptionEs : v.description}</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-4 sm:mt-0 sm:gap-4">
                  <div className="text-left shrink-0 sm:text-right">
                    <div className="font-black text-[#A8411F]">${v.price}</div>
                    <div className="text-xs text-[#5A616B]">{es ? "/día" : "/day"}</div>
                  </div>
                  {/* 44px targets, not 32px. These are the controls the whole
                      booking runs through and they are used with a thumb. */}
                  <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => changeQty(type, -1)}
                    disabled={qty === 0}
                    aria-label={es ? `Quitar un ${name}` : `Remove one ${name}`}
                    className="w-11 h-11 rounded-full border-2 border-gray-200 flex items-center justify-center text-[#44505E] hover:border-[#1B4F72] hover:text-[#1B4F72] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span
                    className="w-6 text-center font-black text-[#1B4F72] text-lg tabular-nums"
                    aria-live="polite"
                    aria-label={es ? `${qty} × ${name}` : `${qty} × ${name}`}
                  >
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => changeQty(type, 1)}
                    disabled={qty >= free}
                    aria-label={es ? `Agregar un ${name}` : `Add one ${name}`}
                    className="w-11 h-11 rounded-full border-2 border-gray-200 flex items-center justify-center text-[#44505E] hover:border-[#1B4F72] hover:text-[#1B4F72] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  </div>
                </div>
              </div>
              {data.rentalDate && !closed && (free === 0 || free <= 2 || qty > free) && v.stock > 0 && (
                <p className={`mt-2 text-xs font-semibold ${free === 0 || qty > free ? "text-[#b91c1c]" : "text-[#92400e]"}`} role="status">
                  {free === 0
                    ? es ? "Agotado para esa fecha y lugar" : "Sold out for that date and place"
                    : es ? `Solo ${free === 1 ? "queda" : "quedan"} ${free}` : `Only ${free} left`}
                </p>
              )}
              {selected && (
                <div className="mt-2 pt-2 border-t border-[#1B4F72]/10 flex justify-between text-xs">
                  <span className="text-[#5A616B]">
                    {qty} × ${v.price}{days > 1 ? ` × ${days} ${es ? "días" : "days"}` : ""}
                  </span>
                  <span className="font-bold text-[#1B4F72]">{formatCurrency(v.price * qty * days)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Total pill */}
      {hasVehicles && (
        <div className="bg-[#F5F0EB] rounded-xl p-4 flex items-center justify-between">
          <div className="text-sm text-[#5A616B]">
            {data.items
              .filter((i) => i.qty > 0)
              .map((i) => `${i.qty}× ${es ? VEHICLES[i.type].labelEs : VEHICLES[i.type].label}`)
              .join(", ")}
            {days > 1 && <span className="ml-1 text-[#5A616B]">· {days} {es ? "días" : "days"}</span>}
            {fee > 0 && <span className="block">+ {es ? "entrega en hotel" : "hotel delivery"} {formatCurrency(fee)}</span>}
          </div>
          <div className="text-right">
            <div className="font-black text-[#C05232] text-xl">{formatCurrency(data.totalAmount + fee)}</div>
            <div className="text-xs text-[#5A616B]">total</div>
          </div>
        </div>
      )}

      {overbooked.length > 0 && !closed && data.meetingPoint && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-[#b91c1c]" role="alert">
          {es
            ? `No tenemos tantos vehículos para ${pointLabel(data.meetingPoint, "es")} en esa fecha. Cambia la cantidad, la fecha o el lugar.`
            : `We don't have that many vehicles for ${pointLabel(data.meetingPoint, "en")} on that date. Change the number, the date or the place.`}
        </p>
      )}

      {/* Written policy (terms §3), surfaced where someone decides whether to
          start at all. Every selling page on the site promises free
          cancellation; the booking form was the one page that did not. */}
      <p className="flex items-start justify-center gap-2 rounded-xl bg-[#7FB5B5]/10 px-4 py-3 text-sm font-semibold text-[#1B4F72]">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        {t("reassureCancel")}
      </p>

      <div className="space-y-2">
        {missing.length > 0 && (
          <p className="text-xs text-[#5A616B] text-center">
            {es ? "Para continuar: " : "To continue: "}
            <span className="font-semibold text-[#1B4F72]">{missing.join(es ? " y " : " and ")}</span>
          </p>
        )}
        <Button
          onClick={onNext}
          disabled={!canProceed}
          size="lg"
          className="w-full"
        >
          {t("next")} →
        </Button>
      </div>
    </div>
  );
}
