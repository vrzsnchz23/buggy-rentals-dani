/**
 * Hotel delivery, by distance.
 *
 * A delivery is two trips with two people: one to drop the car off, one to
 * collect it. Around town that is minutes; at km 17 it takes staff off the
 * pier twice. So nearby hotels stay free, far ones carry a charge, and the
 * charge disappears on longer rentals, which pay for the trip on their own.
 *
 * To move a hotel or change the price, edit it here: the form and the amount
 * charged follow. The FAQ and terms (section 10) in messages/en.json and
 * es.json state the same price in words, so change it there too.
 */
export const DELIVERY = {
  farFeeUsd: 35,
  /** Rentals of this many days or more are delivered free anywhere listed. */
  freeFromDays: 3,
} as const;

export type HotelZone = "near" | "far";

export const HOTELS: ReadonlyArray<{ name: string; zone: HotelZone }> = [
  { name: "Allegro Cozumel", zone: "far" },
  { name: "Casa del Mar", zone: "near" },
  { name: "Casa Mexicana", zone: "near" },
  { name: "Cozumel Hotel & Resort (Wyndham)", zone: "near" },
  { name: "Dreams Cozumel Cape", zone: "far" },
  { name: "El Cid La Ceiba", zone: "near" },
  { name: "El Cozumeleño", zone: "near" },
  { name: "Explorean Cozumel", zone: "near" },
  { name: "Fiesta Americana", zone: "near" },
  { name: "Grand Park Royal", zone: "near" },
  { name: "Hotel B Cozumel", zone: "near" },
  { name: "Iberostar Cozumel", zone: "far" },
  { name: "Landmark Resort", zone: "near" },
  { name: "Meliá Cozumel", zone: "near" },
  { name: "Occidental Cozumel", zone: "far" },
  { name: "Presidente InterContinental", zone: "near" },
  { name: "Secrets Aura", zone: "far" },
];

const plain = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Words that say "far" even when the guest typed the hotel by hand. */
const FAR_WORDS = ["allegro", "occidental", "iberostar", "secrets", "dreams"];

/** null: not a hotel we know, so nobody can promise a price yet. */
export function zoneOf(hotelName: string | null | undefined): HotelZone | null {
  const name = plain(hotelName ?? "");
  if (!name) return null;
  const known = HOTELS.find((h) => plain(h.name) === name);
  if (known) return known.zone;
  return FAR_WORDS.some((w) => name.split(" ").includes(w)) ? "far" : null;
}

export function deliveryFee(hotelName: string | null | undefined, days: number): number {
  return zoneOf(hotelName) === "far" && days < DELIVERY.freeFromDays ? DELIVERY.farFeeUsd : 0;
}
