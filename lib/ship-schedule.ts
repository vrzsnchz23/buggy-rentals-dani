/** Reading the port's schedule and finding a guest's ship in it. No database, no network. */
import type { PointKey } from "@/lib/points";

export type ShipCall = {
  date: string;
  departDate: string;
  ship: string;
  point: PointKey | null;
  eta: string;
  etd: string;
  cancelled: boolean;
};

function terminalToPoint(terminal: string): PointKey | null {
  const t = terminal.toUpperCase();
  if (t.includes("PUERTA MAYA")) return "puerta_maya";
  if (t.includes("SSA")) return "ssa";
  if (t.includes("PUNTA LANGOSTA")) return "punta_langosta";
  return null; // Anchored offshore: the tender's pier is not published.
}

/** "M/S NORWEGIAN EPIC " → "Norwegian Epic" */
function shipName(raw: string) {
  return raw
    .replace(/^\s*(M\/?\s?[SV]|MV|MS)\.?\s+(?=\S)/i, "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) =>
      w === "msc" ? "MSC" : i > 0 && ["of", "the", "at"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)
    )
    .join(" ");
}

const ENTITIES: Record<string, string> = { amp: "&", nbsp: " ", quot: '"', apos: "'", "#39": "'" };
const textOf = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#39|\w+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/\s+/g, " ")
    .trim();

/**
 * Reads cells by position and content. The site has two versions of this table
 * (the page and the month query) with different attributes and columns, and
 * both start terminal, flag, ship, date and then hours.
 */
export function parseSchedule(html: string): ShipCall[] {
  const calls: ShipCall[] = [];
  for (const row of html.split(/<tr\b/i).slice(1)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (cells.length < 7) continue;
    const text = cells.map(textOf);
    const dates = text.filter((c) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c)).map((c) => {
      const [d, m, y] = c.split("/");
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    });
    const times = text.filter((c) => /^\d{1,2}:\d{2}$/.test(c));
    const ship = shipName(text[2]);
    if (!dates.length || !times.length || !ship || !/TERMINAL|FONDEO/i.test(text[0])) continue;
    calls.push({
      date: dates[0],
      departDate: dates.at(-1)!,
      ship,
      point: terminalToPoint(text[0]),
      eta: times[0],
      etd: times.at(-1)!,
      cancelled: /circle_red/i.test(row),
    });
  }
  return calls;
}

/* ── Matching what a guest typed ── */

const words = (s: string) =>
  shipName(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !["the", "of", "at", "ship", "cruise", "cruises", "line", "lines"].includes(w));

function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The one ship of the day that fits, or null. "Symphony" is enough if only one
 * ship has that word; "Norwegian" with two Norwegian ships in port is not.
 */
export function matchShip(typed: string | null | undefined, calls: ShipCall[]): ShipCall | null {
  const t = words(typed ?? "");
  if (!t.length) return null;
  const joined = t.join("");
  const exact = calls.filter((c) => words(c.ship).join("") === joined);
  if (exact.length === 1) return exact[0];
  const contained = calls.filter((c) => {
    const s = words(c.ship);
    return t.every((w) => s.includes(w)) || s.every((w) => t.includes(w));
  });
  if (contained.length) return contained.length === 1 ? contained[0] : null;
  const close = calls.filter((c) => joined.length >= 7 && distance(words(c.ship).join(""), joined) <= 2);
  return close.length === 1 ? close[0] : null;
}
