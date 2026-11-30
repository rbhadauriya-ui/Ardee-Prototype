import type { Tone } from "@/components/common/stat-card";
import type { Bunk, BunkView, FuelMove } from "@/data/inventory";
import { BARREL_L, barrelsOf, issueVariance } from "@/data/inventory";
import { fmtL, fmtNum } from "@/lib/format";

/** Shared bits for the Bunk stock tab (Fuel & Energy): the site fuel stores, tanks or barrels. */

export const BUNK_STATUS: Record<BunkView["status"], { label: string; tone: Tone }> = {
  ok: { label: "OK", tone: "success" },
  reorder: { label: "Reorder", tone: "warning" },
  critical: { label: "Critical", tone: "danger" },
};

/** Bar colour for a stock level: red below half the reorder level, amber below it. */
export function stockBarClass(pct: number, reorderPct: number): string {
  return pct < reorderPct / 2 ? "bg-status-danger" : pct < reorderPct ? "bg-status-warning" : "bg-[var(--chart-1)]";
}

/** Bunk stock after each move (opening + receipts − issues), keyed by move id. Moves are in time order. */
export function runningBalances(opening: Readonly<Record<string, number>>, moves: readonly FuelMove[]): Map<string, number> {
  const stock = new Map<string, number>();
  const out = new Map<string, number>();
  for (const m of moves) {
    const s = (stock.get(m.bunkId) ?? opening[m.bunkId] ?? 0) + (m.kind === "receipt" ? m.litres : -m.litres);
    stock.set(m.bunkId, s);
    out.set(m.id, Math.round(s * 10) / 10);
  }
  return out;
}

/** Variance as a share of what the sensor saw, in % (undefined without a sensor). */
export function variancePct(m: FuelMove): number | undefined {
  const v = issueVariance(m);
  return v === undefined ? undefined : Math.round((v / Math.max(1, m.sensorL!)) * 1000) / 10;
}

export const receiptValue = (m: FuelMove) => (m.kind === "receipt" && m.ratePerL ? m.litres * m.ratePerL : 0);

export const fmtRs = (n: number) => `₹${fmtNum(Math.round(n))}`;

/** "Tank" / "Barrels · 200 L each". */
export function storageLabel(b: Pick<Bunk, "storage" | "barrelL">): string {
  return b.storage === "barrels" ? `Barrels · ${fmtNum(b.barrelL ?? BARREL_L)} L each` : "Tank";
}

/** "≈ 6 of 10 barrels" for a barrel store, undefined for a tank. */
export function barrelStockText(b: Pick<Bunk, "storage" | "barrelL" | "capacityL">, litres: number): string | undefined {
  const n = barrelsOf(b, litres);
  return n === undefined ? undefined : `≈ ${fmtNum(n)} of ${fmtNum(barrelsOf(b, b.capacityL) ?? 0)} barrels`;
}

/** A delivery: "10 barrels · 2,000 L" into a barrel store, "2,000 L" into a tank. */
export function deliveryText(b: Pick<Bunk, "storage" | "barrelL"> | undefined, litres: number): string {
  if (!b || b.storage !== "barrels") return fmtL(litres);
  const n = Math.round(litres / (b.barrelL ?? BARREL_L));
  return `${fmtNum(n)} barrel${n === 1 ? "" : "s"} · ${fmtL(litres)}`;
}

/** Whole barrels in a delivery to a barrel store (CSV), or undefined. */
export function deliveryBarrels(b: Pick<Bunk, "storage" | "barrelL"> | undefined, m: FuelMove): number | undefined {
  return b?.storage === "barrels" && m.kind === "receipt" ? Math.round(m.litres / (b.barrelL ?? BARREL_L)) : undefined;
}

export const fmtSigned = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmtNum(Math.abs(n), digits)}`;
