import { useMemo } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { levelAt, type FuelVehicle } from "@/data/fuel";
import type { FuelEvent, FuelEventType } from "@/data/types";
import { fmtDateTime, fmtNum, fmtTime } from "@/lib/format";
import { format } from "date-fns";

/*
 * Fuel level over the selected range: one line (no legend box; the title
 * names it), event markers in the reserved status colours with a key and a
 * tooltip, so colour is never the only cue. The daily balance table next to
 * it is the table view.
 */

export const EVENT_META: Record<FuelEventType, { label: string; color: string }> = {
  refuel: { label: "Refuel", color: "var(--status-success)" },
  drop: { label: "Drop (review)", color: "var(--status-danger)" },
  low_fuel: { label: "Low fuel", color: "var(--status-warning)" },
};

interface Row {
  t: number;
  litres: number;
  refuel?: number;
  drop?: number;
  low_fuel?: number;
  event?: FuelEvent;
}

function sampleStep(spanMs: number): number {
  const h = spanMs / 3_600_000;
  if (h <= 30) return 10 * 60_000;
  if (h <= 24 * 8) return 30 * 60_000;
  if (h <= 24 * 32) return 2 * 3_600_000;
  return 6 * 3_600_000;
}

export function FuelLevelChart({
  fuel,
  events,
  from,
  to,
  lowPct,
}: {
  fuel: FuelVehicle;
  events: readonly FuelEvent[];
  from: number;
  to: number;
  lowPct: number;
}) {
  const end = Math.min(to, fuel.reportingUntil);
  const rows = useMemo(() => {
    if (end <= from) return [];
    const times = new Set<number>([from, end]);
    for (const p of fuel.points) if (p.t > from && p.t < end) times.add(p.t);
    const step = sampleStep(end - from);
    for (let t = from; t < end; t += step) times.add(t);
    const byTime = new Map<number, FuelEvent>();
    for (const e of events) if (e.time >= from && e.time <= end) {
      times.add(e.time);
      byTime.set(e.time, e);
    }
    return [...times]
      .sort((a, b) => a - b)
      .map((t): Row => {
        const litres = Math.round(levelAt(fuel.points, t) * 10) / 10;
        const e = byTime.get(t);
        if (!e) return { t, litres };
        // Markers sit on the line: after a refuel or drop, at the threshold for low fuel.
        const y = e.type === "low_fuel" ? e.beforeL : litres;
        return { t, litres, [e.type]: y, event: e };
      });
  }, [fuel, events, from, end]);

  if (rows.length === 0) {
    return <div className="text-muted-foreground flex h-[260px] items-center justify-center text-sm">No readings in this range (the sensor was offline).</div>;
  }
  const short = end - from <= 30 * 3_600_000;
  const lowL = (fuel.tankL * lowPct) / 100;

  return (
    <div>
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[from, end]}
              tickFormatter={(t: number) => (short ? fmtTime(t) : format(t, "d MMM"))}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              minTickGap={40}
            />
            <YAxis
              domain={[0, fuel.tankL]}
              tickFormatter={(v: number) => `${v} L`}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <ReferenceLine
              y={lowL}
              stroke="var(--status-warning)"
              strokeDasharray="4 4"
              label={{ value: `Low fuel ${lowPct}%`, position: "insideBottomRight", fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <Tooltip content={<LevelTooltip tank={fuel.tankL} />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            <Line type="linear" dataKey="litres" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} isAnimationActive={false} />
            {(Object.keys(EVENT_META) as FuelEventType[]).map((k) => (
              <Line
                key={k}
                dataKey={k}
                stroke="none"
                connectNulls={false}
                isAnimationActive={false}
                activeDot={false}
                dot={(props: { cx?: number; cy?: number; value?: number | null; index?: number }) =>
                  props.value == null || props.cx == null || props.cy == null ? (
                    <g key={`${k}-${props.index}`} />
                  ) : (
                    <circle key={`${k}-${props.index}`} cx={props.cx} cy={props.cy} r={5.5} fill={EVENT_META[k].color} stroke="var(--card)" strokeWidth={2} />
                  )
                }
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-4 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-[var(--chart-1)]" aria-hidden /> Fuel level
        </span>
        {(Object.keys(EVENT_META) as FuelEventType[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full" style={{ background: EVENT_META[k].color }} aria-hidden /> {EVENT_META[k].label}
          </span>
        ))}
      </div>
    </div>
  );
}

function LevelTooltip({ active, payload, tank }: { active?: boolean; payload?: readonly { payload: Row }[]; tank: number }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const e = row.event;
  return (
    <div className="bg-popover rounded-md border px-3 py-2 text-xs shadow-md">
      <div className="text-muted-foreground">{fmtDateTime(row.t)}</div>
      <div className="font-semibold tabular-nums">
        {fmtNum(row.litres, 1)} L · {Math.round((row.litres / tank) * 100)}%
      </div>
      {e && (
        <div className="mt-1 flex items-center gap-1.5 font-medium">
          <span className="inline-block size-2 rounded-full" style={{ background: EVENT_META[e.type].color }} aria-hidden />
          {e.type === "refuel" && `Refuel +${fmtNum(e.amountL, 1)} L`}
          {e.type === "drop" && `Drop −${fmtNum(e.amountL, 1)} L, review needed`}
          {e.type === "low_fuel" && "Low fuel"}
        </div>
      )}
    </div>
  );
}
