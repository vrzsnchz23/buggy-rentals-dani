"use client";
import { useState } from "react";
import { useLocale } from "next-intl";
import { Anchor, HelpCircle, Hotel, MapPin, Ship as ShipIcon } from "lucide-react";
import type { BookingData } from "./BookingWizard";
import type { Availability, Ship } from "./useFleet";
import { ChoiceCard } from "./ChoiceCard";
import { CRUISE_POINTS, POINTS, pointLabel, type PointKey } from "@/lib/points";
import { DELIVERY, HOTELS, deliveryFee, zoneOf } from "@/lib/hotels";
import { VEHICLE_ORDER } from "@/lib/utils";

const OTHER = "__other__";

/** People who type this in the ship box are not on a cruise. */
const FERRY_WORDS = /\b(ferry|ferri|ultramar|winjet|playa del carmen|playacar)\b/i;

const clock = (eta: string) => {
  const [h, m] = eta.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * Where the guest will meet the car, asked in the words each guest has.
 *
 * A cruise guest knows the ship, rarely the pier. When the port schedule for
 * the day is out they tap their ship and the pier follows; otherwise they pick
 * the pier, or say they are not sure and give the ship's name.
 */
export function MeetingPointPicker({
  data,
  update,
  onSwitchToFerry,
  ships,
  shipsLoading,
  availability,
  days,
}: {
  data: BookingData;
  update: (p: Partial<BookingData>) => void;
  onSwitchToFerry: () => void;
  ships: Ship[];
  shipsLoading: boolean;
  availability: Availability | null;
  days: number;
}) {
  const es = useLocale() === "es";
  const locale = es ? "es" : "en";
  const [shipMissing, setShipMissing] = useState(false);
  const [otherHotel, setOtherHotel] = useState(() => Boolean(data.hotelName) && !HOTELS.some((h) => h.name === data.hotelName));

  const directions = (p: keyof typeof POINTS) => POINTS[p].directions[locale];

  if (data.customerType === "ferry") {
    return (
      <div>
        <p className="form-label">{es ? "Dónde nos vemos" : "Where we'll meet"}</p>
        <Place title={pointLabel("downtown", locale)} body={directions("downtown")} />
      </div>
    );
  }

  if (data.customerType === "staying") {
    const hotelClosed =
      availability !== null && !availability.closed && VEHICLE_ORDER.every((t) => availability.free[t].hotel === 0);
    const fee = deliveryFee(data.hotelName, days);
    const zone = zoneOf(data.hotelName);
    const pick = (p: PointKey) => update({ meetingPoint: p });
    return (
      <div className="space-y-4">
        <div>
          <p className="form-label" id="where">{es ? "¿Dónde quieres el vehículo?" : "Where would you like the vehicle?"}</p>
          <div className="space-y-2.5" role="group" aria-labelledby="where">
            <ChoiceCard
              icon={MapPin}
              selected={data.meetingPoint === "downtown"}
              onClick={() => pick("downtown")}
              title={es ? "Lo recojo en el centro" : "I'll pick it up downtown"}
              detail={directions("downtown")}
              aside={es ? "Gratis" : "Free"}
            />
            <ChoiceCard
              icon={MapPin}
              selected={data.meetingPoint === "puerta_maya"}
              onClick={() => pick("puerta_maya")}
              title={es ? "Lo recojo en la oficina principal (sur)" : "I'll pick it up at the main office (south)"}
              detail={directions("puerta_maya")}
              aside={es ? "Gratis" : "Free"}
            />
            <ChoiceCard
              icon={Hotel}
              selected={data.meetingPoint === "hotel"}
              disabled={hotelClosed && data.meetingPoint !== "hotel"}
              onClick={() => pick("hotel")}
              title={es ? "Llévenlo a mi hotel" : "Bring it to my hotel"}
              detail={
                hotelClosed
                  ? es ? "Sin entregas a hotel en esa fecha" : "No hotel deliveries on that date"
                  : es ? "Lo entregamos y lo recogemos ahí" : "We drop it off and collect it there"
              }
              aside={hotelClosed ? undefined : es ? "Según el hotel" : "Depends on hotel"}
            />
          </div>
        </div>

        {data.meetingPoint === "hotel" && (
          <div className="space-y-4 animate-fade-in">
            <div>
              <label className="form-label" htmlFor="hotel-name">{es ? "¿En qué hotel estás?" : "Which hotel are you staying at?"}</label>
              <select
                id="hotel-name"
                className="form-input"
                value={otherHotel ? OTHER : data.hotelName || ""}
                onChange={(e) => {
                  const other = e.target.value === OTHER;
                  setOtherHotel(other);
                  update({ hotelName: other ? "" : e.target.value });
                }}
              >
                <option value="" disabled>{es ? "Elige tu hotel" : "Choose your hotel"}</option>
                {HOTELS.map((h) => <option key={h.name}>{h.name}</option>)}
                <option value={OTHER}>{es ? "Otro hotel, condominio o Airbnb" : "Another hotel, condo or Airbnb"}</option>
              </select>
            </div>
            {otherHotel && (
              <div>
                <label className="form-label" htmlFor="hotel-other">{es ? "Nombre o dirección" : "Name or address"}</label>
                <input
                  id="hotel-other"
                  type="text"
                  autoComplete="off"
                  className="form-input"
                  value={data.hotelName || ""}
                  onChange={(e) => update({ hotelName: e.target.value })}
                />
              </div>
            )}
            {data.hotelName && (
              <p className="rounded-xl bg-[#F5F0EB] px-4 py-3 text-sm text-[#44505E]" role="status">
                {fee > 0
                  ? es
                    ? `La entrega y recolección en este hotel cuesta $${fee} USD por reserva. Es gratis si rentas ${DELIVERY.freeFromDays} días o más, o si recoges en una de nuestras oficinas.`
                    : `Delivery and collection at this hotel is $${fee} USD per booking. It's free if you rent for ${DELIVERY.freeFromDays} days or more, or if you pick up at one of our offices.`
                  : zone
                  ? es ? "Entrega y recolección gratis en este hotel." : "Free delivery and collection at this hotel."
                  : es
                  ? "Te confirmamos la entrega por WhatsApp. Si tu ubicación queda lejos y tiene costo, te lo decimos antes para que decidas."
                  : "We'll confirm delivery on WhatsApp. If your location is far enough to have a charge, we'll tell you first so you can decide."}
              </p>
            )}
            <div>
              <label className="form-label" htmlFor="hotel-room">
                {es ? "Número de habitación" : "Room number"}{" "}
                <span className="text-[#5A616B] font-normal">({es ? "opcional" : "optional"})</span>
              </label>
              <input
                id="hotel-room"
                type="text"
                className="form-input"
                value={data.hotelAddress || ""}
                onChange={(e) => update({ hotelAddress: e.target.value })}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ── Cruise ── */
  if (!data.rentalDate) return null;
  if (shipsLoading) {
    return (
      <p className="text-sm text-[#5A616B] rounded-xl bg-[#F5F0EB] px-4 py-3" role="status">
        {es ? "Buscando los barcos de ese día…" : "Looking up that day's ships…"}
      </p>
    );
  }

  const chosen = ships.find((s) => s.ship === data.cruiseShip);
  const askPier = ships.length === 0 || shipMissing;
  const looksLikeFerry = FERRY_WORDS.test(data.cruiseShip || "");
  const point = data.meetingPoint;

  return (
    <div className="space-y-4">
      {!askPier && (
        <div>
          <p className="form-label" id="which-ship">{es ? "¿En qué barco llegas?" : "Which ship are you on?"}</p>
          <p className="text-xs text-[#5A616B] mb-2.5">
            {es ? "Estos llegan a Cozumel ese día. Con tu barco sabemos en qué muelle verte." : "These dock in Cozumel that day. Your ship tells us which pier to meet you at."}
          </p>
          <div className="grid sm:grid-cols-2 gap-2" role="group" aria-labelledby="which-ship">
            {ships.map((s) => (
              <ChoiceCard
                key={s.ship}
                compact
                selected={chosen?.ship === s.ship}
                onClick={() =>
                  update({
                    cruiseShip: s.ship,
                    meetingPoint: s.point ?? "unsure",
                    cruiseArrival: s.eta ? clock(s.eta) : undefined,
                    arrivalFromSchedule: Boolean(s.eta),
                  })
                }
                title={s.ship}
                detail={s.point ? pointLabel(s.point, locale) : es ? "Muelle por confirmar" : "Pier to be confirmed"}
                aside={s.eta ? clock(s.eta) : undefined}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setShipMissing(true);
              update({ cruiseShip: "", meetingPoint: undefined, cruiseArrival: undefined, arrivalFromSchedule: false });
            }}
            className="mt-1 min-h-11 text-sm font-semibold text-[#1B4F72] underline underline-offset-2"
          >
            {es ? "Mi barco no está en la lista" : "My ship isn't listed"}
          </button>
        </div>
      )}

      {askPier && (
        <>
          <div>
            <p className="form-label" id="which-pier">{es ? "¿A qué muelle llega tu barco?" : "Which pier does your ship dock at?"}</p>
            <div className="grid sm:grid-cols-2 gap-2.5" role="group" aria-labelledby="which-pier">
              {CRUISE_POINTS.map((p) => (
                <ChoiceCard
                  key={p}
                  icon={Anchor}
                  compact
                  selected={point === p}
                  onClick={() => update({ meetingPoint: p })}
                  title={pointLabel(p, locale)}
                />
              ))}
              <ChoiceCard
                icon={HelpCircle}
                compact
                selected={point === "unsure"}
                onClick={() => update({ meetingPoint: "unsure" })}
                title={es ? "Aún no lo sé" : "Not sure yet"}
              />
            </div>
          </div>
          <div>
            <label className="form-label" htmlFor="ship-name">
              {es ? "Nombre del barco" : "Ship name"}{" "}
              {point !== "unsure" && <span className="text-[#5A616B] font-normal">({es ? "opcional" : "optional"})</span>}
            </label>
            <input
              id="ship-name"
              type="text"
              autoComplete="off"
              className="form-input"
              placeholder={es ? "ej. Symphony of the Seas" : "e.g. Symphony of the Seas"}
              value={data.cruiseShip || ""}
              onChange={(e) => update({ cruiseShip: e.target.value })}
            />
            {point === "unsure" && !looksLikeFerry && (
              <p className="text-xs text-[#5A616B] mt-1.5">
                {es ? "Con el nombre averiguamos el muelle por ti." : "With the name, we'll find the pier for you."}
              </p>
            )}
          </div>
          {ships.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShipMissing(false);
                update({ cruiseShip: "", meetingPoint: undefined });
              }}
              className="min-h-11 text-sm font-semibold text-[#1B4F72] underline underline-offset-2"
            >
              {es ? "Volver a la lista de barcos" : "Back to the ship list"}
            </button>
          )}
        </>
      )}

      {looksLikeFerry && (
        <div className="rounded-xl border-2 border-[#C05232]/40 bg-[#E8836A]/5 p-4" role="status">
          <p className="text-sm font-semibold text-[#1B4F72]">
            {es ? "¿Llegas en ferry desde Playa del Carmen?" : "Are you coming by ferry from Playa del Carmen?"}
          </p>
          <p className="text-sm text-[#44505E] mt-1">
            {es ? "El ferry llega a otro muelle, en el centro. Cámbialo para verte en el lugar correcto." : "The ferry uses a different pier, downtown. Switch so we meet you in the right place."}
          </p>
          <button
            type="button"
            onClick={onSwitchToFerry}
            className="mt-3 min-h-11 px-4 rounded-xl bg-[#1B4F72] text-white text-sm font-bold hover:bg-[#154060]"
          >
            {es ? "Sí, llego en ferry" : "Yes, I'm on the ferry"}
          </button>
        </div>
      )}

      {point && !looksLikeFerry && (
        <Place
          icon={point === "unsure" ? HelpCircle : ShipIcon}
          title={point === "unsure" ? (es ? "Nosotros te confirmamos el punto" : "We'll confirm the spot for you") : es ? "Dónde nos vemos" : "Where we'll meet"}
          body={directions(point)}
        />
      )}
    </div>
  );
}

function Place({
  title,
  body,
  icon: Icon = MapPin,
}: {
  title: string;
  body: string;
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}) {
  return (
    <div className="p-4 rounded-xl bg-[#1B4F72]/5 flex items-start gap-3">
      <Icon className="w-5 h-5 text-[#1B4F72] mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <div className="font-semibold text-sm text-[#1B4F72]">{title}</div>
        <div className="text-sm text-[#44505E] mt-0.5">{body}</div>
      </div>
    </div>
  );
}
