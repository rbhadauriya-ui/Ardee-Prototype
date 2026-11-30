import { useMemo } from "react";
import type { Tone } from "@/components/common/stat-card";
import { SITES, type SiteId } from "@/config/sites";
import { partStock, stockKey, stockStatus, type Part, type PartMove, type PartMoveKind, type PartUnit, type StockStatus } from "@/data/inventory";
import type { Person, Vehicle, VehicleCategory } from "@/data/types";
import { fmtNum } from "@/lib/format";
import { useFilters } from "@/store/filters";
import type { StockBook } from "@/store/inventory";
import { inSite, usePeople, useVehicles } from "@/store/selectors";
import { useStockBook } from "./stock-book";

/*
 * Shared derivations for the stock screens (Workshop Stores and Inventory):
 * current stock per item × hub, the range window (stretched to include moves
 * added a moment ago, since the shared clock ticks every 30 s) and labels.
 * Every number comes from the stock book in useStockBook().
 */

export const STATUS_META: Record<StockStatus, { label: string; tone: Tone }> = {
  ok: { label: "OK", tone: "success" },
  low: { label: "Low", tone: "warning" },
  out: { label: "Out", tone: "danger" },
};

export const KIND_META: Record<PartMoveKind, { label: string; tone: Tone }> = {
  receipt: { label: "Receipt", tone: "success" },
  issue: { label: "Issue", tone: "info" },
  adjust: { label: "Adjust", tone: "neutral" },
};

export const UNITS: readonly PartUnit[] = ["pcs", "L", "set"];
export const VEHICLE_CATEGORIES: readonly VehicleCategory[] = ["Truck", "Trailer", "Tipper", "DCM", "Bolero", "Pickup", "Crane"];

export const fmtRs = (n: number) => `₹${fmtNum(Math.round(n))}`;

export function fmtQty(qty: number, unit: PartUnit): string {
  return `${fmtNum(qty, Number.isInteger(qty) ? 0 : 1)} ${unit}`;
}

/** Signed quantity of a move as it affects stock. */
export const moveDelta = (m: PartMove) => (m.kind === "issue" ? -m.qty : m.qty);

/** Stock of one part at one hub at time `t`. */
export function stockAtKey(opening: Record<string, number>, moves: readonly PartMove[], partId: string, siteId: SiteId, t: number): number {
  let s = opening[stockKey(partId, siteId)] ?? 0;
  for (const m of moves) if (m.partId === partId && m.siteId === siteId && m.time <= t) s += moveDelta(m);
  return s;
}

/** An item by id, deleted ones included, with a label for movements of deleted items. */
export function partInfo(inv: StockBook, partId: string): { part?: Part; name: string; partNo: string; deleted: boolean } {
  const current = inv.parts.find((p) => p.id === partId);
  const part = current ?? inv.allParts.get(partId);
  return { part, name: part?.name ?? partId, partNo: part?.partNo ?? "", deleted: !current };
}

export interface StockRow {
  key: string;
  part: Part;
  siteId: SiteId;
  qty: number;
  value: number;
  status: StockStatus;
}

/** Ardee-owned vehicles: the ones maintained from the hub stores. */
export function maintainedFleet(vehicles: readonly Vehicle[]): Vehicle[] {
  return vehicles.filter((v) => v.ownership === "ardee");
}

export function partsFitAt(part: Part, siteId: SiteId, fleet: readonly Vehicle[]): boolean {
  return fleet.some((v) => v.homeSiteId === siteId && part.fits.includes(v.category));
}

/** Departments of the people based at a hub, sorted (operations issues go to one of these). */
export function hubDepartments(people: readonly Person[], siteId: SiteId): string[] {
  return [...new Set(people.filter((p) => p.hubId === siteId).map((p) => p.department))].sort((a, b) => a.localeCompare(b));
}

export function useStockScope() {
  const { kind, book: inv, labels } = useStockBook();
  const vehicles = useVehicles();
  const people = usePeople();
  const { site, range, now, siteText, rangeText } = useFilters();
  const nowMs = now.getTime();
  const lastMove = inv.partMoves.length ? inv.partMoves[inv.partMoves.length - 1].time : 0;
  /** "Now" for stock: includes a move added since the last clock tick. */
  const asOf = Math.max(nowMs, lastMove);
  const from = range.from.getTime();
  const to = range.to.getTime() >= nowMs - 60_000 ? asOf : range.to.getTime();

  const stock = useMemo(() => partStock(inv.openingParts, inv.partMoves, asOf), [inv.openingParts, inv.partMoves, asOf]);
  const fleet = useMemo(() => maintainedFleet(vehicles), [vehicles]);
  const sites = useMemo(() => SITES.filter((s) => inSite(s.id, site)), [site]);
  const movedKeys = useMemo(() => new Set(inv.partMoves.map((m) => stockKey(m.partId, m.siteId))), [inv.partMoves]);

  const rows: StockRow[] = useMemo(() => {
    const out: StockRow[] = [];
    for (const p of inv.parts) {
      for (const s of sites) {
        const key = stockKey(p.id, s.id);
        const qty = stock.get(key) ?? 0;
        if (qty <= 0 && !partsFitAt(p, s.id, fleet) && !movedKeys.has(key)) continue;
        out.push({ key, part: p, siteId: s.id, qty, value: Math.max(0, qty) * p.unitCost, status: stockStatus(qty, p.minStock) });
      }
    }
    return out;
  }, [inv.parts, sites, stock, fleet, movedKeys]);

  /** Moves at the hubs in scope, in the range, newest first. */
  const moves = useMemo(
    () => inv.partMoves.filter((m) => inSite(m.siteId, site) && m.time >= from && m.time <= to).reverse(),
    [inv.partMoves, site, from, to],
  );

  return { kind, labels, inv, vehicles, people, fleet, site, sites, stock, rows, moves, asOf, from, to, siteText, rangeText };
}
