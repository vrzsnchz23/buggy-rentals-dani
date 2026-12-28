import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { db } from "@/lib/db";
import { formatCurrency, formatDate, parseItems, VEHICLES } from "@/lib/utils";
import { CheckCircle, MessageCircle } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { dateToKey } from "@/lib/rental";
import { POINTS, pointLabel, pointOf } from "@/lib/points";
import { PurchaseEvent } from "@/components/PurchaseEvent";

/**
 * Never index this. The page renders a real guest’s name, contact and
 * itinerary from a URL that only needs a booking id, and it carries no
 * value in search. It is not in the sitemap, but nothing stopped a crawler
 * that found the URL some other way — a shared link, a referrer header —
 * from indexing someone’s reservation.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

interface Props {
  searchParams: Promise<{ id?: string; session_id?: string }>;
}

/**
 * The page every paying guest lands on — and, until this pass, the only public
 * page with no translations at all. It called `getLocale()` and used the result
 * for one link href while every visible word stayed in English, so a guest who
 * booked in Spanish was thanked in English. Its summary labels were
 * `text-gray-400` on the cream card: 2.30:1, against the 4.5:1 minimum, which
 * made the receipt itself the hardest thing on the site to read.
 */
export default async function ConfirmationPage({ searchParams }: Props) {
  const { id } = await searchParams;
  const locale = await getLocale();
  const t = await getTranslations("booking");
  const whatsapp = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "+529872743477";
  const waDigits = whatsapp.replace(/\D/g, "");
  const es = locale === "es";

  const booking = id ? await db.booking.findUnique({ where: { id } }) : null;

  // A missing or unknown id used to render one grey sentence on a blank page:
  // no navbar, no footer, no way to reach anyone. That is the worst possible
  // dead end, because the most likely visitor is someone who just paid and
  // whose return link lost its id. Give them the one thing they need.
  if (!booking) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-[#F5F0EB] pt-24 pb-16">
          <div className="max-w-md mx-auto px-4 sm:px-6">
            <div className="bg-white rounded-2xl shadow-xl p-8 text-center">
              <h1 className="text-2xl font-black text-[#1B4F72] mb-3">{t("notFoundTitle")}</h1>
              <p className="text-sm text-[#44505E] mb-6">{t("notFoundBody")}</p>
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 bg-[#157038] hover:bg-[#0F5F2B] text-white font-bold py-3 px-4 rounded-xl transition-colors min-h-11"
              >
                <MessageCircle className="w-4 h-4 fill-current stroke-none" aria-hidden="true" />
                {t("whatsappUs")}
              </a>
              <Link
                href={`/${locale}`}
                className="mt-3 flex items-center justify-center gap-2 bg-[#F5F0EB] hover:bg-gray-200 text-[#1B4F72] font-bold py-3 px-4 rounded-xl transition-colors min-h-11"
              >
                {t("backHome")}
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const code = booking.id.slice(-8).toUpperCase();
  const waMsg = encodeURIComponent(t("confirmWhatsappPrefill", { code }));

  const paymentLabel =
    booking.paymentMethod === "cash"
      ? t("confirmPaidCash")
      : booking.paymentMethod === "online_deposit"
      ? `${t("confirmPaidDeposit")} (${formatCurrency(booking.depositAmount)})`
      : t("confirmPaidFull");

  const arrival = booking.cruiseArrival
    ? new Date(booking.cruiseArrival).toLocaleTimeString(es ? "es-MX" : "en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : null;
  const point = pointOf(booking);
  const place = POINTS[point];

  return (
    <>
      {/* Booking value, not deposit: GA should report what the sale is worth. */}
      <PurchaseEvent transactionId={booking.id} value={booking.totalAmount} />
      <Navbar />
      <main className="min-h-screen bg-[#F5F0EB] pt-24 pb-16">
        <div className="max-w-xl mx-auto px-4 sm:px-6">
          <div className="bg-white rounded-2xl shadow-xl p-8 text-center">
            {/* Success icon. green-500 on green-100 measured 2.07:1, under the
                3:1 a non-text indicator needs; #157038 is the green the rest
                of the site settled on. */}
            <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-10 h-10 text-[#157038]" aria-hidden="true" />
            </div>

            <h1 className="text-3xl font-black text-[#1B4F72] mb-2">{t("successTitle")}</h1>
            <p className="text-[#5A616B] mb-6">
              {t("confirmSentTo")} <strong className="text-[#44505E]">{booking.guestEmail}</strong>
            </p>

            {/* Confirmation number */}
            <div className="bg-[#1B4F72] text-white rounded-xl p-4 mb-6">
              <div className="text-xs text-gray-300 mb-1">{t("confirmationNumber")}</div>
              <div className="text-2xl font-black tracking-widest">#{code}</div>
            </div>

            {/* Booking details */}
            <div className="bg-[#F5F0EB] rounded-xl p-4 text-sm text-left space-y-2 mb-6">
              <Detail
                label={t("date")}
                value={
                  booking.returnDate
                    ? `${formatDate(dateToKey(booking.rentalDate), locale)} → ${formatDate(dateToKey(booking.returnDate), locale)}`
                    : formatDate(dateToKey(booking.rentalDate), locale)
                }
              />
              {parseItems(booking.items)
                .filter((i) => i.qty > 0)
                .map((item, idx) => (
                  <Detail
                    key={idx}
                    label={`${item.qty}× ${es ? VEHICLES[item.type].labelEs : VEHICLES[item.type].label}`}
                    value={formatCurrency(item.subtotal)}
                  />
                ))}
              <Detail
                label={t("confirmPickup")}
                value={
                  point === "hotel" ? `Hotel: ${booking.hotelName}` : pointLabel(point, locale)
                }
              />
              {booking.deliveryFee > 0 && (
                <Detail label={es ? "Entrega en hotel" : "Hotel delivery"} value={formatCurrency(booking.deliveryFee)} />
              )}
              <Detail label={t("totalPrice")} value={formatCurrency(booking.totalAmount)} />
              <Detail label={t("confirmPayment")} value={paymentLabel} />
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <a
                href={`https://wa.me/${waDigits}?text=${waMsg}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-2 bg-[#157038] hover:bg-[#0F5F2B] text-white font-bold py-3 px-4 rounded-xl transition-colors min-h-11"
              >
                <MessageCircle className="w-4 h-4 fill-current stroke-none" aria-hidden="true" />
                {t("whatsappUs")}
              </a>
              <Link
                href={`/${locale}`}
                className="flex-1 flex items-center justify-center gap-2 bg-[#F5F0EB] hover:bg-gray-200 text-[#1B4F72] font-bold py-3 px-4 rounded-xl transition-colors min-h-11"
              >
                {t("backHome")}
              </Link>
            </div>
          </div>

          {/* Info box */}
          <div className="mt-6 bg-[#1B4F72]/5 border border-[#1B4F72]/10 rounded-xl p-4 text-sm text-[#44505E]">
            <strong className="text-[#1B4F72]">{t("whatsNext")}</strong>
            <ul className="mt-2 space-y-1">
              <li>📧 {t("nextEmail")}</li>
              <li>📱 {t("nextWhatsapp")}</li>
              {point === "hotel" ? (
                <li>🏨 {t("nextDeliver", { hotel: booking.hotelName ?? "" })}</li>
              ) : (
                <li>
                  📍{" "}
                  {place.directions[es ? "es" : "en"]}{" "}
                  {place.mapsUrl && (
                    <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer" className="underline text-[#1B4F72]">
                      {es ? "Ver en Google Maps" : "Open in Google Maps"}
                    </a>
                  )}
                  {arrival && booking.customerType === "cruise" ? ` (${t("nextShipArrives", { time: arrival })})` : ""}
                </li>
              )}
              <li>🪪 {t("nextLicense")}</li>
            </ul>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      {/* text-gray-400 measured 2.30:1 on this cream card. */}
      <span className="text-[#5A616B]">{label}</span>
      <span className="font-medium text-[#1f2937] text-right">{value}</span>
    </div>
  );
}
