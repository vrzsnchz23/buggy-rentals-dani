import { POINTS, type BookingPoint } from "@/lib/points";

/** Digits for wa.me. Ten bare digits are a US/Canada number, or a Mexican one from a Spanish booking. */
export function waDigits(phone: string, locale: string) {
  const digits = phone.replace(/\D/g, "").replace(/^00/, "");
  if (phone.trim().startsWith("+") || digits.length !== 10) return digits;
  return (locale === "es" ? "52" : "1") + digits;
}

/** The day-before message, ready to send, in the guest's own language. */
export function pickupMessage(b: {
  firstName: string;
  locale: string;
  when: "today" | "tomorrow" | "later";
  dateLabel: string;
  point: BookingPoint;
  hotelName: string | null;
  balance: number;
}) {
  const es = b.locale === "es";
  const place = POINTS[b.point];
  const day = es
    ? { today: "hoy", tomorrow: "mañana", later: `el ${b.dateLabel}` }[b.when]
    : { today: "today", tomorrow: "tomorrow", later: `on ${b.dateLabel}` }[b.when];
  const lines = es
    ? [
        `¡Hola ${b.firstName}! Soy Dani, de Buggy Rentals. Nos vemos ${day}.`,
        b.point === "unsure"
          ? "¿Me confirmas el nombre de tu barco? Con eso te digo el punto de encuentro exacto."
          : b.point === "hotel"
          ? `Te llevamos el vehículo a ${b.hotelName ?? "tu hotel"}.`
          : `Punto de encuentro: ${place.directions.es}`,
        place.mapsUrl ?? "",
        b.balance > 0 ? `Saldo al recoger: $${b.balance} USD.` : "",
        "Trae tu licencia de conducir.",
      ]
    : [
        `Hi ${b.firstName}! This is Dani from Buggy Rentals. See you ${day}.`,
        b.point === "unsure"
          ? "Could you confirm the name of your ship? With that I can tell you the exact meeting point."
          : b.point === "hotel"
          ? `We'll bring the vehicle to ${b.hotelName ?? "your hotel"}.`
          : `Meeting point: ${place.directions.en}`,
        place.mapsUrl ?? "",
        b.balance > 0 ? `Balance at pickup: $${b.balance} USD.` : "",
        "Please bring your driver's license.",
      ];
  return lines.filter(Boolean).join("\n\n");
}
