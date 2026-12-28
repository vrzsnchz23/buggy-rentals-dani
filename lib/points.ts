/**
 * Where a guest and a vehicle meet.
 *
 * One list for the booking form, the fleet plan, the Today screen and the
 * confirmation email, so "SSA" means the same place in all four. The keys are
 * stored in bookings and allocations: rename the labels freely, never the keys.
 */
import { BUSINESS } from "@/lib/business";

export const POINT_ORDER = ["puerta_maya", "ssa", "punta_langosta", "downtown", "hotel"] as const;
export type PointKey = (typeof POINT_ORDER)[number];
/** `unsure` is a booking state, not a place: nothing can be set aside for it. */
export type BookingPoint = PointKey | "unsure";

export const CRUISE_POINTS = ["puerta_maya", "ssa", "punta_langosta"] as const satisfies readonly PointKey[];

type PointInfo = {
  label: { en: string; es: string };
  /** The place itself, for the guest. */
  directions: { en: string; es: string };
  mapsUrl?: string;
};

export const POINTS: Record<BookingPoint, PointInfo> = {
  puerta_maya: {
    label: { en: "Puerta Maya", es: "Puerta Maya" },
    directions: {
      en: "Our main office, inside the PEMEX gas station across the street from the Puerta Maya cruise port.",
      es: "Nuestra oficina principal, dentro de la gasolinera PEMEX, cruzando la calle desde el muelle Puerta Maya.",
    },
    mapsUrl: BUSINESS.googleMapsUrl,
  },
  ssa: {
    label: { en: "International Pier (SSA)", es: "Internacional (SSA)" },
    directions: {
      en: "Our stand across the main avenue from the SSA pier, at Royal Village Shopping Center, next to Diamonds International.",
      es: "Nuestro módulo cruzando la avenida frente al muelle SSA, en Royal Village Shopping Center, junto a Diamonds International.",
    },
    mapsUrl: "https://maps.app.goo.gl/4GuJT5CGwWSgXJef9",
  },
  punta_langosta: {
    label: { en: "Punta Langosta", es: "Punta Langosta" },
    directions: {
      en: "On the sidewalk next to the lighthouse, beside Starbucks, as you leave Punta Langosta Plaza.",
      es: "En la banqueta junto al faro, a un lado de Starbucks, saliendo de Plaza Punta Langosta.",
    },
  },
  downtown: {
    label: { en: "Downtown / ferry pier", es: "Centro / ferry" },
    directions: {
      en: "Our downtown office, a block and a half from the ferry pier exit, next to Sucre Salé café.",
      es: "Nuestra oficina del centro, a cuadra y media de la salida del muelle del ferry, junto al café Sucre Salé.",
    },
  },
  hotel: {
    label: { en: "Hotel delivery", es: "Entrega en hotel" },
    directions: { en: "We bring the vehicle to your hotel.", es: "Llevamos el vehículo a tu hotel." },
  },
  unsure: {
    label: { en: "Pier not confirmed", es: "Sin muelle confirmado" },
    directions: {
      en: "We'll check which pier your ship docks at and send you the exact meeting point before your trip.",
      es: "Revisamos en qué muelle atraca tu barco y te mandamos el punto exacto antes de tu viaje.",
    },
  },
};

export function isPoint(v: unknown): v is PointKey {
  return typeof v === "string" && (POINT_ORDER as readonly string[]).includes(v);
}

export function isBookingPoint(v: unknown): v is BookingPoint {
  return v === "unsure" || isPoint(v);
}

export function pointLabel(p: BookingPoint, locale: string) {
  return POINTS[p].label[locale === "es" ? "es" : "en"];
}

/**
 * The point of any booking, including the ones made before the form asked.
 *
 * Those old ones only say "pickup" or "hotel". A cruise guest's pier is
 * genuinely unknown, so it is reported as unknown instead of guessed; someone
 * staying on the island was always told to come to the main office.
 */
export function pointOf(b: {
  meetingPoint?: string | null;
  deliveryType: string;
  customerType?: string | null;
}): BookingPoint {
  if (isBookingPoint(b.meetingPoint)) return b.meetingPoint;
  if (b.deliveryType !== "pickup") return "hotel";
  return b.customerType === "cruise" || !b.customerType ? "unsure" : "puerta_maya";
}
