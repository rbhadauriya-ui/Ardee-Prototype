import { canAccess } from "@/config/roles";
import { SITES, getSite } from "@/config/sites";
import { barrelsOf, isVarianceFlag, issueVariance, partStock, stockKey, stockStatus, type FuelMove, type PartMove } from "@/data/inventory";
import { formatPlate } from "@/data/plates";
import { fmtDateTime } from "@/lib/format";
import type { InventoryView, StockBook } from "@/store/inventory";
import { canOpenWorkshop } from "@/pages/workshop/access";
import type { ReportCtx, ReportDef } from "./report-defs";

/*
 * Stock reports (beyond the requirements' nine): the fuel stores' ledger,
 * Workshop Stores stock and issues, and Inventory stock and issues. Each
 * shows only for roles that can open its page.
 */

const inSite = (siteId: string, f: ReportCtx["site"]) => f === "all" || f === siteId;
const inRange = (t: number, r: ReportCtx["range"]) => t >= r.from.getTime() && t <= r.to.getTime();
const STATUS = { ok: "OK", low: "Low", out: "Out of stock" } as const;

const bunkLedger: ReportDef<{ m: FuelMove; inv: InventoryView }> = {
  id: "fuel-storage",
  title: "Fuel Storage Ledger",
  description: "Diesel received into and issued from fuel storage (tanks and barrels), with meter vs sensor variance.",
  visible: (role) => canAccess(role, "fuel-energy"),
  rows: (ctx) => {
    const inv = ctx.inventory!;
    const sites = new Map(inv.bunks.map((b) => [b.id, b.siteId]));
    return inv.fuelMoves.filter((m) => inSite(sites.get(m.bunkId)!, ctx.site) && inRange(m.time, ctx.range)).map((m) => ({ m, inv }));
  },
  columns: [
    { header: "Time", value: (r) => fmtDateTime(r.m.time) },
    { header: "Store", value: (r) => r.inv.bunks.find((b) => b.id === r.m.bunkId)?.name },
    { header: "Storage", value: (r) => (r.inv.bunks.find((b) => b.id === r.m.bunkId)?.storage === "barrels" ? "Barrels" : "Tank") },
    { header: "Type", value: (r) => (r.m.kind === "receipt" ? "Received" : "Issued") },
    { header: "Litres", value: (r) => r.m.litres, numeric: true },
    {
      header: "Barrels",
      value: (r) => {
        const b = r.inv.bunks.find((x) => x.id === r.m.bunkId);
        return b && r.m.kind === "receipt" ? barrelsOf(b, r.m.litres) : undefined;
      },
      numeric: true,
    },
    { header: "Vehicle", value: (r) => (r.m.vehicleId ? formatPlate(r.m.vehicleId) : undefined) },
    { header: "Supplier", value: (r) => r.m.supplier },
    { header: "Invoice", value: (r) => r.m.invoice },
    { header: "Rate (₹/L)", value: (r) => r.m.ratePerL, numeric: true },
    { header: "Value (₹)", value: (r) => (r.m.ratePerL ? Math.round(r.m.litres * r.m.ratePerL) : undefined), numeric: true },
    { header: "Sensor litres", value: (r) => r.m.sensorL, numeric: true },
    { header: "Variance (L)", value: (r) => issueVariance(r.m), numeric: true },
    { header: "Review", value: (r) => (isVarianceFlag(r.m) ? "Variance — review needed" : undefined) },
  ],
  summary: (rows) => {
    const rec = rows.filter((r) => r.m.kind === "receipt");
    const iss = rows.filter((r) => r.m.kind === "issue");
    return [
      { label: "Received", value: `${Math.round(rec.reduce((s, r) => s + r.m.litres, 0)).toLocaleString("en-IN")} L` },
      { label: "Issued", value: `${Math.round(iss.reduce((s, r) => s + r.m.litres, 0)).toLocaleString("en-IN")} L` },
      { label: "Purchase value", value: `₹${Math.round(rec.reduce((s, r) => s + r.m.litres * (r.m.ratePerL ?? 0), 0)).toLocaleString("en-IN")}` },
      { label: "Variances to review", value: rows.filter((r) => isVarianceFlag(r.m)).length },
    ];
  },
};

interface StockRow {
  partNo: string;
  name: string;
  category: string;
  hub: string;
  qty: number;
  unit: string;
  min: number;
  status: string;
  value: number;
}

function stockRows(book: StockBook, ctx: ReportCtx): StockRow[] {
  const stock = partStock(book.openingParts, book.partMoves, Math.max(ctx.now, ...book.partMoves.map((m) => m.time)));
  const moved = new Set(book.partMoves.map((m) => stockKey(m.partId, m.siteId)));
  const out: StockRow[] = [];
  for (const p of book.parts) {
    for (const s of SITES) {
      if (!inSite(s.id, ctx.site)) continue;
      const k = stockKey(p.id, s.id);
      const qty = stock.get(k) ?? 0;
      if (qty === 0 && !moved.has(k) && !(book.openingParts[k] > 0)) continue;
      out.push({
        partNo: p.partNo,
        name: p.name,
        category: book.categories.find((c) => c.id === p.categoryId)?.name ?? "–",
        hub: s.name,
        qty,
        unit: p.unit,
        min: p.minStock,
        status: STATUS[stockStatus(qty, p.minStock)],
        value: Math.round(qty * p.unitCost),
      });
    }
  }
  return out;
}

const stockColumns = [
  { header: "Part / item no", value: (r: StockRow) => r.partNo },
  { header: "Name", value: (r: StockRow) => r.name },
  { header: "Category", value: (r: StockRow) => r.category },
  { header: "Hub", value: (r: StockRow) => r.hub },
  { header: "On hand", value: (r: StockRow) => r.qty, numeric: true },
  { header: "Unit", value: (r: StockRow) => r.unit },
  { header: "Minimum", value: (r: StockRow) => r.min, numeric: true },
  { header: "Status", value: (r: StockRow) => r.status },
  { header: "Value (₹)", value: (r: StockRow) => r.value, numeric: true },
];
const stockSummary = (rows: StockRow[]) => [
  { label: "Stock value", value: `₹${rows.reduce((s, r) => s + r.value, 0).toLocaleString("en-IN")}` },
  { label: "Below minimum", value: rows.filter((r) => r.status === "Low").length },
  { label: "Out of stock", value: rows.filter((r) => r.status === "Out of stock").length },
];

const workshopStock: ReportDef<StockRow> = {
  id: "workshop-stock",
  title: "Workshop Stock",
  description: "Vehicle spares on hand at each hub, against the minimum, with value.",
  asOfNow: true,
  visible: canOpenWorkshop,
  rows: (ctx) => stockRows(ctx.inventory!, ctx),
  columns: stockColumns,
  summary: stockSummary,
};

const inventoryStock: ReportDef<StockRow> = {
  id: "inventory-stock",
  title: "Inventory Stock",
  description: "Plant and site supplies on hand at each hub, against the minimum, with value.",
  asOfNow: true,
  visible: (role) => canAccess(role, "inventory"),
  rows: (ctx) => stockRows(ctx.opsInventory!, ctx),
  columns: stockColumns,
  summary: stockSummary,
};

type IssueRow = { m: PartMove; book: StockBook; who: string };

function issueRows(book: StockBook, ctx: ReportCtx, who: (m: PartMove) => string): IssueRow[] {
  return book.partMoves.filter((m) => m.kind === "issue" && inSite(m.siteId, ctx.site) && inRange(m.time, ctx.range)).map((m) => ({ m, book, who: who(m) }));
}

const issueColumns = (whoHeader: string) => [
  { header: "Time", value: (r: IssueRow) => fmtDateTime(r.m.time) },
  { header: "Hub", value: (r: IssueRow) => getSite(r.m.siteId).name },
  { header: "Part / item no", value: (r: IssueRow) => r.book.allParts.get(r.m.partId)?.partNo },
  { header: "Name", value: (r: IssueRow) => `${r.book.allParts.get(r.m.partId)?.name ?? r.m.partId}${r.book.parts.some((p) => p.id === r.m.partId) ? "" : " (deleted)"}` },
  { header: "Qty", value: (r: IssueRow) => r.m.qty, numeric: true },
  { header: "Unit", value: (r: IssueRow) => r.book.allParts.get(r.m.partId)?.unit },
  { header: "Cost (₹)", value: (r: IssueRow) => Math.round(r.m.qty * (r.book.allParts.get(r.m.partId)?.unitCost ?? 0)), numeric: true },
  { header: whoHeader, value: (r: IssueRow) => r.who },
  { header: "Note", value: (r: IssueRow) => r.m.note },
];
const issueSummary = (rows: IssueRow[]) => [
  { label: "Issues", value: rows.length },
  { label: "Cost", value: `₹${Math.round(rows.reduce((s, r) => s + r.m.qty * (r.book.allParts.get(r.m.partId)?.unitCost ?? 0), 0)).toLocaleString("en-IN")}` },
];

const workshopIssues: ReportDef<IssueRow> = {
  id: "workshop-issues",
  title: "Workshop Issues",
  description: "Spares issued to vehicles: part, quantity, cost, vehicle and job card.",
  visible: canOpenWorkshop,
  rows: (ctx) => issueRows(ctx.inventory!, ctx, (m) => [m.vehicleId ? formatPlate(m.vehicleId) : "", m.jobCard, m.mechanic].filter(Boolean).join(" · ")),
  columns: issueColumns("Vehicle · job card · mechanic"),
  summary: issueSummary,
};

const inventoryIssues: ReportDef<IssueRow> = {
  id: "inventory-issues",
  title: "Inventory Issues",
  description: "Supplies issued to departments and people: item, quantity and cost.",
  visible: (role) => canAccess(role, "inventory"),
  rows: (ctx) => {
    const names = new Map(ctx.people.map((p) => [p.id, p.name]));
    return issueRows(ctx.opsInventory!, ctx, (m) => [m.department, m.personId ? (names.get(m.personId) ?? m.personId) : ""].filter(Boolean).join(" · "));
  },
  columns: issueColumns("Department · person"),
  summary: issueSummary,
};

export const STOCK_REPORTS = [bunkLedger, workshopStock, workshopIssues, inventoryStock, inventoryIssues];


