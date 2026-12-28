"use client";
import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { type BookingData } from "./BookingWizard";
import { Button } from "@/components/ui/Button";
import { formatCurrency, formatDate, VEHICLES } from "@/lib/utils";
import { ChevronLeft, CreditCard, Banknote, AlertCircle, ShieldCheck, Ship } from "lucide-react";
import { cn } from "@/lib/utils";
import { cashAllowed, rentalDays } from "@/lib/rental";
import { deliveryFee } from "@/lib/hotels";
import { pointLabel } from "@/lib/points";

interface Props {
  data: BookingData;
  update: (p: Partial<BookingData>) => void;
  onBack: () => void;
  onSubmit: () => void;
  loading: boolean;
  error: string;
}

/**
 * The rental agreement shown here is the one at /[locale]/terms, read from the
 * same translation file.
 *
 * It used to be a second copy, hard-coded in English, and the two had drifted:
 * the copy here never mentioned the full refund when a cruise ship fails to
 * dock, said only that "a fueling fee will apply" where the real terms name
 * the amount, and offered optional collision coverage that the terms do not
 * describe at all. It also rendered in English on /es, so a Spanish-speaking
 * guest ticked "I have read and agree" on a contract they could not read.
 *
 * One source, both languages, no drift.
 */

export function Step3Payment({ data, update, onBack, onSubmit, loading, error }: Props) {
  const t = useTranslations("booking");
  const terms = useTranslations("terms");
  const sections = terms.raw("sections") as Array<{ heading: string; body: string }>;
  const locale = useLocale();
  const es = locale === "es";

  const fee = data.meetingPoint === "hotel" ? deliveryFee(data.hotelName, rentalDays(data.rentalDate, data.returnDate)) : 0;
  const total = data.totalAmount + fee;
  const canPayCash = cashAllowed(data.rentalDate);
  // Cash can be a leftover from a draft with a closer date.
  const selected = data.paymentMethod === "cash" && !canPayCash ? "online_deposit" : data.paymentMethod;
  useEffect(() => {
    if (selected !== data.paymentMethod) update({ paymentMethod: selected });
  });

  const payMethods: Array<{
    id: BookingData["paymentMethod"];
    label: string;
    desc: string;
    icon: React.ReactNode;
    amount: number;
    main?: boolean;
  }> = [
    {
      id: "online_deposit",
      label: t("payDeposit"),
      desc: es ? `Paga ${formatCurrency(data.depositAmount)} ahora y ${formatCurrency(total - data.depositAmount)} al recoger` : `Pay ${formatCurrency(data.depositAmount)} now, ${formatCurrency(total - data.depositAmount)} on pickup`,
      icon: <CreditCard className="w-5 h-5" />,
      amount: data.depositAmount,
      main: true,
    },
    {
      id: "online_full",
      label: t("payOnline"),
      desc: es ? `Paga el total de ${formatCurrency(total)} ahora con tarjeta` : `Pay full ${formatCurrency(total)} now via card`,
      icon: <CreditCard className="w-5 h-5" />,
      amount: total,
    },
    // Last-minute only: see cashAllowed().
    ...(canPayCash
      ? [
          {
            id: "cash" as const,
            label: t("payCash"),
            desc: es ? `Paga ${formatCurrency(total)} en efectivo al recoger. Solo para rentas de hoy o mañana.` : `Pay ${formatCurrency(total)} in cash at pickup. Only for rentals today or tomorrow.`,
            icon: <Banknote className="w-5 h-5" />,
            amount: 0,
          },
        ]
      : []),
  ];

  const canSubmit = data.waiverAccepted && selected;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-[#1B4F72] mb-1">{t("step3")}</h2>
        <p className="text-[#5A616B] text-sm">{es ? "Revisa tu reserva y elige cómo pagar" : "Review your booking and choose how to pay"}</p>
      </div>

      {/* Booking summary */}
      <div className="bg-[#F5F0EB] rounded-xl p-4 space-y-2 text-sm">
        <div className="font-bold text-[#1B4F72] text-base mb-3">{es ? "Resumen de tu reserva" : "Booking Summary"}</div>
        <Row
          label={es ? "Fecha" : "Date"}
          value={data.returnDate ? `${formatDate(data.rentalDate, locale)} → ${formatDate(data.returnDate, locale)}` : formatDate(data.rentalDate, locale)}
        />
        {data.items.filter((i) => i.qty > 0).map((item, idx) => (
          <Row
            key={idx}
            label={`${item.qty}× ${es ? VEHICLES[item.type].labelEs : VEHICLES[item.type].label}`}
            value={formatCurrency(item.subtotal)}
          />
        ))}
        {fee > 0 && <Row label={es ? "Entrega en hotel" : "Hotel delivery"} value={formatCurrency(fee)} />}
        {data.meetingPoint && (
          <Row
            label={es ? "Lugar" : "Pickup"}
            value={data.meetingPoint === "hotel" ? `Hotel: ${data.hotelName}` : pointLabel(data.meetingPoint, locale)}
          />
        )}
        <Row label={es ? "Nombre" : "Name"} value={data.guestName} />
        <Row label={es ? "Contacto" : "Contact"} value={data.guestPhone} />
        {data.cruiseShip && <Row label={es ? "Barco" : "Ship"} value={data.cruiseShip} />}
        {data.cruiseArrival && <Row label={es ? "Llegada" : "Arrival"} value={data.cruiseArrival} />}
        <div className="border-t border-gray-200 pt-2 mt-2 flex justify-between font-black text-[#1B4F72]">
          <span>Total</span>
          <span className="text-[#A8411F]">{formatCurrency(total)}</span>
        </div>
      </div>

      {/* The two promises a cruise passenger actually hesitates over, at the
          moment they hesitate. Both are written policy (terms §3); the
          ship-does-not-dock refund was buried there and appeared nowhere in
          the funnel, which is the one place it changes a decision. */}
      <div className="rounded-xl border border-[#7FB5B5]/50 bg-[#7FB5B5]/10 p-4 space-y-1.5">
        <p className="flex items-start gap-2 text-sm font-semibold text-[#1B4F72]">
          <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          {t("reassureCancel")}
        </p>
        {data.customerType === "cruise" && (
          <p className="flex items-start gap-2 text-sm text-[#44505E]">
            <Ship className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            {t("reassureShip")}
          </p>
        )}
      </div>

      {/* Payment method */}
      <div>
        <label className="form-label">{t("paymentMethod")}</label>
        <div className="space-y-3">
          {payMethods.map((method) => (
            <button
              key={method.id}
              type="button"
              onClick={() => update({ paymentMethod: method.id })}
              aria-pressed={selected === method.id}
              className={cn(
                "w-full p-4 rounded-xl border-2 text-left flex items-start gap-3 transition-all",
                selected === method.id
                  ? "border-[#1B4F72] bg-[#1B4F72]/5"
                  : "border-gray-200 hover:border-gray-300"
              )}
            >
              <div className={cn(
                "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5",
                selected === method.id ? "bg-[#1B4F72] text-white" : "bg-gray-100 text-[#5A616B]"
              )}>
                {method.icon}
              </div>
              <div className="flex-1">
                <div className="font-semibold text-sm text-[#1B4F72]">
                  {method.label}
                  {method.main && (
                    <span className="ml-2 inline-block rounded-full bg-[#C05232] px-2 py-0.5 text-[0.65rem] font-bold text-white align-middle">
                      {es ? "Recomendado" : "Recommended"}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#5A616B] mt-0.5">{method.desc}</div>
              </div>
              {method.amount > 0 && (
                <div className="font-bold text-[#A8411F] text-sm shrink-0">
                  {formatCurrency(method.amount)}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Waiver */}
      <div>
        <label className="form-label">{t("waiver")}</label>
        <div className="border-2 border-gray-200 rounded-xl p-4 h-48 overflow-y-auto text-xs text-[#44505E] leading-relaxed mb-3 whitespace-pre-line">
          {sections.map((sec, i) => (
            <div key={i} className={i > 0 ? "mt-3" : undefined}>
              <p className="font-semibold text-[#1B4F72]">{sec.heading}</p>
              <p>{sec.body}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-[#5A616B] mb-3">
          <a
            href={`/${es ? "es" : "en"}/terms`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-[#1B4F72]"
          >
            {t("readFullTerms")} ↗
          </a>
        </p>
        <label
          className={cn(
            "flex items-start gap-3 cursor-pointer rounded-xl p-3 -m-1 border-2 transition-colors",
            data.waiverAccepted ? "border-transparent" : "border-[#E8836A]/40 bg-[#E8836A]/5"
          )}
        >
          <input
            type="checkbox"
            checked={data.waiverAccepted}
            onChange={(e) => update({ waiverAccepted: e.target.checked })}
            className="mt-0.5 w-5 h-5 shrink-0 accent-[#1B4F72]"
          />
          <span className="text-sm text-gray-700 font-medium">{t("waiverAccept")}</span>
        </label>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-[#dc2626] rounded-xl p-3 text-[#b91c1c] text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {!data.waiverAccepted && (
        <p className="text-xs text-[#5A616B] text-center">
          {t("waiverHint")}
        </p>
      )}

      {/* Navigation */}
      <div className="flex gap-3">
        <Button variant="outline" size="lg" onClick={onBack} disabled={loading} className="flex items-center gap-1">
          <ChevronLeft className="w-4 h-4" /> {t("back")}
        </Button>
        <Button
          onClick={onSubmit}
          disabled={!canSubmit}
          loading={loading}
          size="lg"
          className="flex-1"
        >
          {loading
            ? t("processing")
            : selected !== "cash"
            ? (es ? "Continuar al pago →" : "Continue to Payment →")
            : t("confirm")}
        </Button>
      </div>

      <p className="text-xs text-center text-[#5A616B]">
        {es ? "🔒 Pago seguro con Stripe. Tus datos van encriptados." : "🔒 Secure payment via Stripe. Your data is encrypted."}
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-[#5A616B]">{label}</span>
      <span className="font-medium text-gray-800 text-right">{value}</span>
    </div>
  );
}
