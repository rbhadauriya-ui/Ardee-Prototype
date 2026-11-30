import { useMemo } from "react";
import { format } from "date-fns";
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { bunkStockAt, type Bunk, type FuelMove } from "@/data/inventory";
import { formatPlate } from "@/data/plates";
import { fmtDateTime, fmtNum, fmtTime } from "@/lib/format";

/*
 * Bunk stock over the selected range: a step line of the running balance
 * (stock only changes at a delivery or a refuel), delivery markers in the
 * success colour, and the reorder level as a dashed line. The ledger table
 * under it in the sheet is the table view.
 */

interface Row {
  t: number;
  litres: number;
  receipt?: number;
  move?: FuelMove;
}

const RECEIPT_COLOR = "var(--status-success)";

export function BunkStockChart({ bunk, opening, moves, from, to }: { bunk: Bunk; opening: number; moves: readonly FuelMove[]; from: number; to: number }) {
  const rows = useMemo(() => {
    if (to <= from) return [];
    const mine = moves.filter((m) => m.bunkId === bunk.id);
    let s = bunkStockAt(bunk, opening, mine, from);
    const out: Row[] = [{ t: from, litres: s }];
    for (const m of mine) {
      if (m.time <= from || m.time > to) continue;
      s = Math.round((s + (m.kind === "receipt" ? m.litres : -m.litres)) * 10) / 10;
      out.push(m.kind === "receipt" ? { t: m.time, litres: s, receipt: s, move: m } : { t: m.time, litres: s, move: m });
    }
    out.push({ t: to, litres: s });
    return out;
  }, [bunk, opening, moves, from, to]);

  if (rows.length === 0) {
    return <div className="text-muted-foreground flex h-[240px] items-center justify-center text-sm">No stock data in this range.</div>;
  }
  const short = to - from <= 30 * 3_600_000;
  const reorderL = (bunk.capacityL * bunk.reorderPct) / 100;
  const top = Math.max(bunk.capacityL, ...rows.map((r) => r.litres));

  return (
    <div>
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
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
              domain={[0, top]}
              tickFormatter={(v: number) => `${fmtNum(v)} L`}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={64}
            />
            <ReferenceLine
              y={reorderL}
              stroke="var(--status-warning)"
              strokeDasharray="4 4"
              label={{ value: `Reorder ${bunk.reorderPct}%`, position: "insideBottomRight", fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <Tooltip content={<StockTooltip capacity={bunk.capacityL} />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            <Line type="stepAfter" dataKey="litres" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} isAnimationActive={false} />
            <Line
              dataKey="receipt"
              stroke="none"
              connectNulls={false}
              isAnimationActive={false}
              activeDot={false}
              dot={(props: { cx?: number; cy?: number; value?: number | null; index?: number }) =>
                props.value == null || props.cx == null || props.cy == null ? (
                  <g key={`r-${props.index}`} />
                ) : (
                  <circle key={`r-${props.index}`} cx={props.cx} cy={props.cy} r={5} fill={RECEIPT_COLOR} stroke="var(--card)" strokeWidth={2} />
                )
              }
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-4 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-[var(--chart-1)]" aria-hidden /> Stock
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full" style={{ background: RECEIPT_COLOR }} aria-hidden /> Tanker delivery
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2 border-dashed border-[var(--status-warning)]" aria-hidden /> Reorder level
        </span>
      </div>
    </div>
  );
}

function StockTooltip({ active, payload, capacity }: { active?: boolean; payload?: readonly { payload: Row }[]; capacity: number }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const m = row.move;
  return (
    <div className="bg-popover rounded-md border px-3 py-2 text-xs shadow-md">
      <div className="text-muted-foreground">{fmtDateTime(row.t)}</div>
      <div className="font-semibold tabular-nums">
        {fmtNum(row.litres, 1)} L · {Math.round((row.litres / capacity) * 100)}%
      </div>
      {m && (
        <div className="mt-1 font-medium">
          {m.kind === "receipt" ? `Delivery +${fmtNum(m.litres, 1)} L · ${m.supplier ?? ""}` : `Issue −${fmtNum(m.litres, 1)} L${m.vehicleId ? ` · ${formatPlate(m.vehicleId)}` : ""}`}
        </div>
      )}
    </div>
  );
}
