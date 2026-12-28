/** npm test — the rules that decide money and availability. No database, no network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { freeOnDay } from "@/lib/availability";
import { deliveryFee, zoneOf } from "@/lib/hotels";
import { balanceOf, cashAllowed, cozumelToday, depositFor, isAbandoned, isDateKey, priceItems, rentalDays } from "@/lib/rental";
import { matchShip, parseSchedule, type ShipCall } from "@/lib/ship-schedule";
import { pointOf } from "@/lib/points";
import { waDigits } from "@/lib/whatsapp";
import { settleCheckout, statusForCheckout, type CheckoutStore } from "@/lib/payments";
import type { ConfirmationBooking } from "@/lib/emails/confirmation";

test("an unplanned day is one shared fleet", () => {
  const { free, total } = freeOnDay({ stock: 10, outOfService: 0, allocated: {}, booked: { ssa: 3, unsure: 1 } });
  assert.equal(total, 6);
  assert.deepEqual(Object.values(free), [6, 6, 6, 6, 6, 6]);
});

test("setting vehicles aside caps the point and protects them from the rest", () => {
  const day = { stock: 10, outOfService: 0, allocated: { ssa: 8, punta_langosta: 1, downtown: 1 }, booked: { ssa: 2 } };
  const { free, unassigned } = freeOnDay(day);
  assert.equal(unassigned, 0);
  assert.equal(free.ssa, 6);
  assert.equal(free.punta_langosta, 1);
  assert.equal(free.downtown, 1);
  assert.equal(free.hotel, 0);
  assert.equal(free.puerta_maya, 0);
  assert.equal(free.unsure, 7);
});

test("a point at 0 is closed and the others keep the whole fleet", () => {
  const { free } = freeOnDay({ stock: 10, outOfService: 0, allocated: { hotel: 0 }, booked: {} });
  assert.equal(free.hotel, 0);
  assert.equal(free.ssa, 10);
});

test("a vehicle in the workshop is gone everywhere", () => {
  const { free, exists } = freeOnDay({ stock: 1, outOfService: 1, allocated: {}, booked: {} });
  assert.equal(exists, 0);
  assert.ok(Object.values(free).every((n) => n === 0));
});

test("guests without a pier are counted once, and never take a hotel's car", () => {
  const { free } = freeOnDay({ stock: 5, outOfService: 0, allocated: { ssa: 2, hotel: 2 }, booked: { unsure: 2 } });
  assert.equal(free.hotel, 2);
  assert.equal(free.ssa, 1);
  assert.equal(free.puerta_maya, 0);
  assert.equal(free.unsure, 1);
});

test("no sequence of bookings can sell more than exist", () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const points = ["puerta_maya", "ssa", "punta_langosta", "downtown", "hotel", "unsure"] as const;
  for (let run = 0; run < 500; run++) {
    const stock = 1 + rnd(12);
    const outOfService = rnd(3);
    const allocated: Record<string, number> = {};
    let left = Math.max(0, stock - outOfService);
    for (const p of points.slice(0, 5)) {
      if (rnd(2)) { allocated[p] = rnd(left + 1); left -= allocated[p]; }
    }
    const booked: Record<string, number> = {};
    for (let i = 0; i < 40; i++) {
      const p = points[rnd(6)];
      const { free } = freeOnDay({ stock, outOfService, allocated, booked });
      if (free[p] > 0) booked[p] = (booked[p] ?? 0) + 1;
    }
    const sold = Object.values(booked).reduce((a, b) => a + b, 0);
    assert.ok(sold <= Math.max(0, stock - outOfService), JSON.stringify({ stock, outOfService, allocated, booked }));
    for (const [p, n] of Object.entries(allocated)) assert.ok((booked[p] ?? 0) <= n);
  }
});

test("cash only today or tomorrow, on Cozumel's clock", () => {
  assert.equal(cashAllowed("2026-12-28", "2026-12-28"), true);
  assert.equal(cashAllowed("2026-12-29", "2026-12-28"), true);
  assert.equal(cashAllowed("2026-12-30", "2026-12-28"), false);
  assert.equal(cashAllowed("2026-12-27", "2026-12-28"), false);
  // 8 PM in Cozumel is already the next day in UTC.
  assert.equal(cozumelToday(new Date("2026-12-28T01:00:00Z")), "2026-12-27");
});

test("prices come from the config, whatever the browser sends", () => {
  const items = priceItems([{ type: "buggy", qty: 2, unitPrice: 1, subtotal: 1 }, { type: "constructor", qty: 1 }, { type: "compact", qty: -4 }], 3);
  assert.deepEqual(items, [{ type: "buggy", qty: 2, unitPrice: 99, subtotal: 594 }]);
  assert.equal(depositFor(items), 50);
  assert.equal(rentalDays("2026-12-29", "2027-01-01"), 3);
  assert.equal(isDateKey("2026-02-30"), false);
});

test("far hotels pay, long rentals do not", () => {
  assert.equal(deliveryFee("Iberostar Cozumel", 1), 35);
  assert.equal(deliveryFee("Iberostar Cozumel", 3), 0);
  assert.equal(deliveryFee("Fiesta Americana", 1), 0);
  assert.equal(deliveryFee("the allegro resort", 1), 35);
  assert.equal(zoneOf("Casa azul, calle 5"), null);
});

test("the balance knows a deposit from a full payment", () => {
  const b = { totalAmount: 99, depositAmount: 25 };
  assert.equal(balanceOf({ ...b, paymentStatus: "deposit_paid" }), 74);
  assert.equal(balanceOf({ ...b, paymentStatus: "paid" }), 0);
  assert.equal(balanceOf({ ...b, paymentStatus: "unpaid" }), 99);
});

test("an unfinished checkout lets the car go; a cash booking does not", () => {
  const old = { status: "pending", paymentStatus: "unpaid", createdAt: new Date(Date.now() - 3_600_000) };
  assert.equal(isAbandoned({ ...old, paymentMethod: "online_deposit" }), true);
  assert.equal(isAbandoned({ ...old, paymentMethod: "online_deposit", createdAt: new Date() }), false);
  assert.equal(isAbandoned({ ...old, paymentMethod: "cash" }), false);
});

test("bookings from before the pier question still land somewhere", () => {
  assert.equal(pointOf({ deliveryType: "pickup", customerType: "cruise" }), "unsure");
  assert.equal(pointOf({ deliveryType: "pickup", customerType: "staying" }), "puerta_maya");
  assert.equal(pointOf({ deliveryType: "hotel_delivery", customerType: "staying" }), "hotel");
});

const cell = (s: string) => `<td><div>${s}</div></td>`;
const row = (...c: string[]) => `<tr class="x">${c.map(cell).join("\t")}</tr>`;

test("reads both versions of the port schedule", () => {
  const page = parseSchedule(
    `<table><tr><td colspan="8">Friday, 25</td></tr><tr></tr>` +
      row("TERMINAL SSA MEXICO", "USA", "M/V CELEBRITY SUMMIT", "24/12/2026", "19:15", "25/12/2026", "20:00", '<img src="circle_yellow.png">') +
      row("TERMINAL PUERTA MAYA", "USA", "M/S NORWEGIAN EPIC ", "25/12/2026", "06:30", "25/12/2026", "17:00", '<img src="circle_red.png">')
  );
  assert.deepEqual(page[0], { date: "2026-12-24", departDate: "2026-12-25", ship: "Celebrity Summit", point: "ssa", eta: "19:15", etd: "20:00", cancelled: false });
  assert.equal(page[1].cancelled, true);
  const query = parseSchedule(
    `<tr><td colspan="8">Friday</td><tr>` + row("TERMINAL PUNTA LANGOSTA", "SUIZA", "M/S MSC SEASCAPE", "1/01/2027", "07:30", "16:00", '<img src="circle_yellow.png">', "0")
  );
  assert.deepEqual(query, [{ date: "2027-01-01", departDate: "2027-01-01", ship: "MSC Seascape", point: "punta_langosta", eta: "07:30", etd: "16:00", cancelled: false }]);
  assert.deepEqual(parseSchedule("<html>Error 500</html>"), []);
});

test("finds the ship a guest typed, and does not guess between two", () => {
  const call = (ship: string): ShipCall => ({ ship, point: "ssa", date: "", departDate: "", eta: "", etd: "", cancelled: false });
  const day = [call("Norwegian Joy"), call("Norwegian Viva"), call("Mariner of the Seas"), call("Carnival Valor")];
  assert.equal(matchShip("mariner", day)?.ship, "Mariner of the Seas");
  assert.equal(matchShip("The NORWEGIAN  JOY", day)?.ship, "Norwegian Joy");
  assert.equal(matchShip("Carnival Valour", day)?.ship, "Carnival Valor");
  assert.equal(matchShip("Norwegian", day), null);
  assert.equal(matchShip("Royal Caribbean", day), null);
  assert.equal(matchShip("", day), null);
});

test("WhatsApp numbers", () => {
  assert.equal(waDigits("+1 (555) 010-2030", "en"), "15550102030");
  assert.equal(waDigits("555 010 2030", "en"), "15550102030");
  assert.equal(waDigits("9871234567", "es"), "529871234567");
});

/**
 * Stripe sends the same event more than once. The fake store below behaves like
 * the real conditional UPDATE: it moves the row only while it is still
 * "unpaid", which is what keeps a repeat delivery from undoing a balance Dani
 * already collected.
 */
function fakeStore(paymentMethod: string, paymentStatus = "unpaid") {
  const row = { paymentMethod, paymentStatus };
  let loads = 0;
  const store: CheckoutStore = {
    paymentMethodOf: async () => row.paymentMethod,
    claimUnpaid: async (_id, next) => {
      if (row.paymentStatus !== "unpaid") return 0;
      row.paymentStatus = next;
      return 1;
    },
    load: async () => {
      loads++;
      return { id: "bk_1", paymentStatus: row.paymentStatus } as unknown as ConfirmationBooking;
    },
  };
  return { store, row, emails: () => loads };
}

test("a repeated Stripe event does not undo a balance already collected", async () => {
  const { store, row, emails } = fakeStore("online_deposit");

  const first = await settleCheckout("bk_1", store);
  assert.equal(first.settled, true);
  assert.equal(row.paymentStatus, "deposit_paid");

  // Dani collects the rest in the office and marks it paid in the panel.
  row.paymentStatus = "paid";

  const again = await settleCheckout("bk_1", store);
  assert.equal(again.settled, false);
  assert.equal(again.reason, "already-settled");
  assert.equal(row.paymentStatus, "paid");
  assert.equal(emails(), 1);
});

test("two deliveries of the same event send one email", async () => {
  const { store, emails } = fakeStore("online_deposit");
  const [a, b] = [await settleCheckout("bk_1", store), await settleCheckout("bk_1", store)];
  assert.equal(a.settled, true);
  assert.equal(b.settled, false);
  assert.equal(emails(), 1);
});

test("paying in full online skips the deposit state", async () => {
  const { store, row } = fakeStore("online_full");
  const result = await settleCheckout("bk_1", store);
  assert.equal(result.paymentStatus, "paid");
  assert.equal(row.paymentStatus, "paid");
  assert.equal(statusForCheckout("cash"), "paid");
  assert.equal(statusForCheckout("online_deposit"), "deposit_paid");
});

test("an event for a booking that no longer exists is not an error", async () => {
  const store: CheckoutStore = {
    paymentMethodOf: async () => null,
    claimUnpaid: async () => assert.fail("must not write"),
    load: async () => assert.fail("must not mail"),
  };
  const result = await settleCheckout("bk_gone", store);
  assert.equal(result.reason, "unknown-booking");
});
