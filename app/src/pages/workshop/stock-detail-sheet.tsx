import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { format } from "date-fns";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pill } from "@/components/common/badges";
import { FilterSelect } from "@/components/common/filters";
import { PlateText } from "@/components/common/plate";
import { SimpleTable } from "@/components/common/simple-table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSite, type SiteId } from "@/config/sites";
import { stockKey, stockStatus, type Part, type PartMove } from "@/data/inventory";
import { fmtDateTime, fmtTime, fmtWhen } from "@/lib/format";
import { usePeople } from "@/store/selectors";
import { useStockBook } from "./stock-book";
import { KIND_META, STATUS_META, fmtQty, fmtRs, moveDelta, partInfo, stockAtKey, useStockScope } from "./stock-data";

/** One item: facts, stock per hub, stock history at a hub over the range, its movements and the vehicles / departments it went to. */
export function PartDetailSheet({ partId, siteId, onClose }: { partId: string | null; siteId?: SiteId; onClose: () => void }) {
  return (
    <Sheet open={Boolean(partId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">{partId && <Body key={partId} partId={partId} initialSite={siteId} />}</SheetContent>
    </Sheet>
  );
}

function Body({ partId, initialSite }: { partId: string; initialSite?: SiteId }) {
  const { kind, labels: L, inv, sites, stock, fleet, moves, from, to, asOf, rangeText } = useStockScope();
  const ops = kind === "operations";
  const info = partInfo(inv, partId);
  const part = info.part;
  const [hub, setHub] = useState<SiteId>(initialSite && sites.some((s) => s.id === initialSite) ? initialSite : sites[0].id);
  const mine = useMemo(() => moves.filter((m) => m.partId === partId), [moves, partId]);

  if (!part) return <div className="p-6 text-sm">This {L.itemNoun} is no longer in the catalogue.</div>;
  const category = inv.categories.find((c) => c.id === part.categoryId)?.name ?? "–";
  const perHub = sites.map((s) => {
    const qty = stock.get(stockKey(part.id, s.id)) ?? 0;
    return { siteId: s.id, qty, status: stockStatus(qty, part.minStock), fits: fleet.filter((v) => v.homeSiteId === s.id && part.fits.includes(v.category)).length };
  });
  const issues = mine.filter((m) => m.kind === "issue");
  const byVehicle = new Map<string, { vehicleId: string; qty: number; count: number; last: number }>();
  for (const m of issues) {
    if (!m.vehicleId) continue;
    const row = byVehicle.get(m.vehicleId) ?? { vehicleId: m.vehicleId, qty: 0, count: 0, last: 0 };
    row.qty += m.qty;
    row.count += 1;
    row.last = Math.max(row.last, m.time);
    byVehicle.set(m.vehicleId, row);
  }
  const vehicleRows = [...byVehicle.values()].sort((a, b) => b.qty - a.qty);
  const byDept = new Map<string, { department: string; qty: number; count: number; last: number }>();
  for (const m of issues) {
    if (!m.department) continue;
    const row = byDept.get(m.department) ?? { department: m.department, qty: 0, count: 0, last: 0 };
    row.qty += m.qty;
    row.count += 1;
    row.last = Math.max(row.last, m.time);
    byDept.set(m.department, row);
  }
  const deptRows = [...byDept.values()].sort((a, b) => b.qty - a.qty);

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="text-lg">
          {part.name}
          {info.deleted && <span className="text-muted-foreground ml-2 text-sm font-normal">(deleted {L.itemNoun})</span>}
        </SheetTitle>
        <SheetDescription>
          <span className="font-mono">{part.partNo}</span> · {category} · {rangeText}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact label={`${L.Item} no`} value={<span className="font-mono">{part.partNo}</span>} />
          <Fact label="Category" value={category} />
          <Fact label="Unit" value={part.unit} />
          <Fact label="Unit cost" value={fmtRs(part.unitCost)} />
          <Fact label="Min stock (per hub)" value={fmtQty(part.minStock, part.unit)} />
          <Fact label="Reorder qty" value={fmtQty(part.reorderQty, part.unit)} />
          {!ops && <Fact label="Fits" value={part.fits.length ? part.fits.join(", ") : "–"} className="col-span-2" />}
        </div>

        <section>
          <h3 className="mb-2 text-sm font-bold">Stock per hub</h3>
          <SimpleTable
            dense
            rows={perHub}
            rowKey={(r) => r.siteId}
            selectedKey={hub}
            onRowClick={(r) => setHub(r.siteId)}
            columns={[
              { key: "hub", header: "Hub", cell: (r) => getSite(r.siteId).name },
              { key: "qty", header: "On hand", numeric: true, cell: (r) => fmtQty(r.qty, part.unit) },
              { key: "val", header: "Value", numeric: true, cell: (r) => fmtRs(Math.max(0, r.qty) * part.unitCost) },
              ...(ops ? [] : [{ key: "fits", header: "Vehicles it fits", numeric: true, cell: (r: (typeof perHub)[number]) => r.fits || "–" }]),
              { key: "st", header: "Status", cell: (r) => <Pill tone={STATUS_META[r.status].tone}>{STATUS_META[r.status].label}</Pill> },
            ]}
          />
        </section>

        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Stock history at {getSite(hub).name}</h3>
            {sites.length > 1 && <FilterSelect label="Hub" value={hub} onChange={setHub} options={sites.map((s) => ({ value: s.id, label: s.name }))} />}
          </div>
          <StockChart part={part} siteId={hub} from={from} to={Math.min(to, asOf)} />
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold">Movements ({mine.length})</h3>
          {mine.length === 0 ? (
            <p className="text-muted-foreground text-sm">No movements in this range.</p>
          ) : (
            <SimpleTable dense pageSize={25} rows={mine} rowKey={(m) => m.id} columns={moveColumns(part, asOf)} />
          )}
        </section>

        {ops ? (
          <section>
            <h3 className="mb-2 text-sm font-bold">Departments it went to ({deptRows.length})</h3>
            {deptRows.length === 0 ? (
              <p className="text-muted-foreground text-sm">Not issued to any department in this range.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {deptRows.map((r) => (
                  <li key={r.department} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.department}</span>
                    <span className="tabular-nums">{fmtQty(r.qty, part.unit)}</span>
                    <span className="text-muted-foreground">
                      · {r.count} issue{r.count === 1 ? "" : "s"} · {fmtRs(r.qty * part.unitCost)} · last {fmtWhen(r.last, asOf)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
        <section>
          <h3 className="mb-2 text-sm font-bold">Vehicles it went to ({vehicleRows.length})</h3>
          {vehicleRows.length === 0 ? (
            <p className="text-muted-foreground text-sm">Not issued to any vehicle in this range.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {vehicleRows.map((r) => (
                <li key={r.vehicleId} className="flex flex-wrap items-center gap-2">
                  <Link to={`/vehicles/${r.vehicleId}`} className="hover:opacity-80">
                    <PlateText plate={r.vehicleId} />
                  </Link>
                  <span className="tabular-nums">{fmtQty(r.qty, part.unit)}</span>
                  <span className="text-muted-foreground">
                    · {r.count} issue{r.count === 1 ? "" : "s"} · {fmtRs(r.qty * part.unitCost)} · last {fmtWhen(r.last, asOf)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        )}
      </div>
    </>
  );
}

function moveColumns(part: Part, now: number) {
  return [
    { key: "t", header: "Time", cell: (m: PartMove) => <span className="whitespace-nowrap tabular-nums">{fmtWhen(m.time, now)}</span> },
    { key: "k", header: "Type", cell: (m: PartMove) => <Pill tone={KIND_META[m.kind].tone}>{KIND_META[m.kind].label}</Pill> },
    { key: "hub", header: "Hub", cell: (m: PartMove) => getSite(m.siteId).name },
    {
      key: "q",
      header: "Qty",
      numeric: true,
      cell: (m: PartMove) => {
        const d = moveDelta(m);
        return <span className={d < 0 ? "text-status-danger" : "text-status-success"}>{`${d > 0 ? "+" : "−"}${fmtQty(Math.abs(d), part.unit)}`}</span>;
      },
    },
    { key: "d", header: "Details", cell: (m: PartMove) => <MoveDetails m={m} /> },
  ];
}

/** Vehicle + job card + mechanic (or department + person) for an issue, PO + vendor for a receipt, and the note. */
export function MoveDetails({ m }: { m: PartMove }) {
  const people = usePeople();
  const person = m.personId ? people.find((p) => p.id === m.personId) : undefined;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
      {m.department && <span className="font-medium">{m.department}</span>}
      {m.personId && <span className="text-muted-foreground">{person?.name ?? m.personId}</span>}
      {m.vehicleId && (
        <Link to={`/vehicles/${m.vehicleId}`} onClick={(e) => e.stopPropagation()} className="hover:opacity-80">
          <PlateText plate={m.vehicleId} />
        </Link>
      )}
      {m.jobCard && <span className="font-mono">{m.jobCard}</span>}
      {m.mechanic && <span className="text-muted-foreground">{m.mechanic}</span>}
      {m.poNo && <span className="font-mono">{m.poNo}</span>}
      {m.vendor && <span className="text-muted-foreground">{m.vendor}</span>}
      {m.note && <span className="text-muted-foreground italic">{m.note}</span>}
      {m.live && <Pill tone="info" dot={false}>Added in demo</Pill>}
    </div>
  );
}

interface Point {
  t: number;
  qty: number;
}

function StockChart({ part, siteId, from, to }: { part: Part; siteId: SiteId; from: number; to: number }) {
  const { book: inv } = useStockBook();
  const rows = useMemo(() => {
    if (to <= from) return [];
    let qty = stockAtKey(inv.openingParts, inv.partMoves, part.id, siteId, from);
    const out: Point[] = [{ t: from, qty }];
    for (const m of inv.partMoves) {
      if (m.partId !== part.id || m.siteId !== siteId || m.time <= from || m.time > to) continue;
      qty += moveDelta(m);
      out.push({ t: m.time, qty });
    }
    out.push({ t: to, qty });
    return out;
  }, [inv.openingParts, inv.partMoves, part.id, siteId, from, to]);
  const short = to - from <= 36 * 3_600_000;
  const max = Math.max(part.minStock * 1.5, ...rows.map((r) => r.qty), 1);

  return (
    <div>
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[from, to]}
              tickFormatter={(t: number) => (short ? fmtTime(t) : format(t, "d MMM"))}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              minTickGap={40}
            />
            <YAxis
              domain={[0, Math.ceil(max)]}
              allowDecimals={false}
              tickFormatter={(v: number) => `${v} ${part.unit}`}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
            />
            <ReferenceLine
              y={part.minStock}
              stroke="var(--status-warning)"
              strokeDasharray="4 4"
              label={{ value: `Minimum ${part.minStock} ${part.unit}`, position: "insideBottomRight", fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <Tooltip content={<StockTooltip unit={part.unit} />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            <Line type="stepAfter" dataKey="qty" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-4 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-[var(--chart-1)]" aria-hidden /> On hand
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2 border-dashed border-[var(--status-warning)]" aria-hidden /> Minimum stock
        </span>
      </div>
    </div>
  );
}

function StockTooltip({ active, payload, unit }: { active?: boolean; payload?: readonly { payload: Point }[]; unit: Part["unit"] }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-popover rounded-md border px-3 py-2 text-xs shadow-md">
      <div className="text-muted-foreground">{fmtDateTime(row.t)}</div>
      <div className="font-semibold tabular-nums">{fmtQty(row.qty, unit)}</div>
    </div>
  );
}

function Fact({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className={`rounded-md border px-3 py-2 ${className ?? ""}`}>
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
