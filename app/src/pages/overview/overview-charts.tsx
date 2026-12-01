import type { ReactNode } from "react";
import { format } from "date-fns";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtL, fmtNum, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
 * The Overview's visual row: vehicle status split, fleet attendance trend and
 * fuel trend. Each has a tooltip on hover; the two-series chart has a legend,
 * the single-series one is named by its title. Colours: vehicle states use the
 * status tokens (as everywhere else in the app), series use the chart ramp
 * (chart-1 and chart-4 pass the palette validator's colour-blind checks).
 */

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };
const CHART_H = "h-[200px]";

// ------------------------------------------------------------ vehicle status --

export interface StatusPart {
  label: string;
  value: number;
  color: string;
  /** "No GPS" is drawn lighter, so it reads as "not tracked" next to the red of Offline. */
  opacity?: number;
}

export function VehicleStatusPie({ parts }: { parts: readonly StatusPart[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative size-[176px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={shown}
              dataKey="value"
              nameKey="label"
              innerRadius={56}
              outerRadius={86}
              startAngle={90}
              endAngle={-270}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {shown.map((p) => (
                <Cell key={p.label} fill={p.color} fillOpacity={p.opacity ?? 1} />
              ))}
            </Pie>
            <Tooltip content={<PieTip total={total} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tabular-nums">{fmtNum(total)}</span>
          <span className="text-muted-foreground text-xs">vehicles</span>
        </div>
      </div>
      <ul className="min-w-[136px] flex-1 space-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color, opacity: p.opacity ?? 1 }} aria-hidden />
            <span>{p.label}</span>
            <span className="text-muted-foreground ml-auto text-xs tabular-nums">{pct(p.value, total)}%</span>
            <span className="w-7 text-right font-medium tabular-nums">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PieTip({ active, payload, total }: { active?: boolean; payload?: readonly { payload: StatusPart }[]; total: number }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <TipBox>
      <div className="font-medium">{p.label}</div>
      <div className="tabular-nums">
        {p.value} vehicles · {pct(p.value, total)}%
      </div>
    </TipBox>
  );
}

// -------------------------------------------------------- attendance trend --

export interface AttendanceDay {
  day: number;
  isToday: boolean;
  /** % present of scheduled; null when nobody was scheduled. */
  fixed: number | null;
  contract: number | null;
  fixedOf: [number, number];
  contractOf: [number, number];
}

const ATT_SERIES = [
  { key: "fixed", of: "fixedOf", label: "Fixed drivers", color: "var(--chart-1)" },
  { key: "contract", of: "contractOf", label: "Contractual drivers", color: "var(--chart-4)" },
] as const;

export function AttendanceTrend({ rows }: { rows: readonly AttendanceDay[] }) {
  const values = rows.flatMap((r) => [r.fixed, r.contract]).filter((v): v is number => v !== null);
  if (values.length === 0) return <Empty>No attendance records in this period.</Empty>;
  // Round ticks: 10s down to 50%, or quarters from 0 when attendance fell lower than that.
  const low10 = Math.max(0, Math.floor((Math.min(...values) - 5) / 10) * 10);
  const [low, step] = low10 >= 50 ? [low10, 10] : [0, 25];
  const ticks = Array.from({ length: (100 - low) / step + 1 }, (_, i) => low + i * step);
  return (
    <div>
      <div className={cn(CHART_H, "w-full")}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tickFormatter={(d: number) => format(d, "d MMM")} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={24} />
            <YAxis domain={[low, 100]} ticks={ticks} tickFormatter={(v: number) => `${v}%`} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
            <Tooltip content={<AttendanceTip />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
            {ATT_SERIES.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                type="linear"
                stroke={s.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend items={ATT_SERIES.map((s) => ({ label: s.label, color: s.color, line: true }))} note="% present of scheduled · today so far" />
    </div>
  );
}

function AttendanceTip({ active, payload }: { active?: boolean; payload?: readonly { payload: AttendanceDay }[] }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <TipBox>
      <div className="text-muted-foreground">
        {format(r.day, "EEE d MMM")}
        {r.isToday && " · so far"}
      </div>
      {ATT_SERIES.map((s) => {
        const v = r[s.key];
        const [present, scheduled] = r[s.of];
        return (
          <div key={s.key} className="flex items-center gap-1.5 tabular-nums">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: s.color }} aria-hidden />
            <span>{s.label}</span>
            <span className="ml-auto pl-3 font-semibold">{v === null ? "–" : `${v}%`}</span>
            <span className="text-muted-foreground">
              ({present}/{scheduled})
            </span>
          </div>
        );
      })}
    </TipBox>
  );
}

// -------------------------------------------------------------- fuel trend --

export interface FuelTrendDay {
  day: number;
  isToday: boolean;
  consumedL: number;
  km: number;
}

export function FuelTrend({ rows, vehicles }: { rows: readonly FuelTrendDay[]; vehicles: number }) {
  if (rows.every((r) => r.consumedL === 0)) return <Empty>No fuel-sensor readings in this period.</Empty>;
  return (
    <div>
      <div className={cn(CHART_H, "w-full")}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tickFormatter={(d: number) => format(d, "d MMM")} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={24} />
            <YAxis tickFormatter={(v: number) => fmtNum(v)} tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
            <Tooltip content={<FuelTip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
            <Bar dataKey="consumedL" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.day} fill="var(--chart-1)" fillOpacity={r.isToday ? 0.45 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend items={[]} note={`Litres per day, ${vehicles} fuel-sensor vehicles · lighter bar = today so far`} />
    </div>
  );
}

function FuelTip({ active, payload }: { active?: boolean; payload?: readonly { payload: FuelTrendDay }[] }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <TipBox>
      <div className="text-muted-foreground">
        {format(r.day, "EEE d MMM")}
        {r.isToday && " · so far"}
      </div>
      <div className="font-semibold tabular-nums">{fmtL(r.consumedL)}</div>
      {r.consumedL > 0 && (
        <div className="text-muted-foreground tabular-nums">
          {fmtNum(r.km)} km · {fmtNum(r.km / r.consumedL, 2)} km/L
        </div>
      )}
    </TipBox>
  );
}

// ------------------------------------------------------------------ shared --

function TipBox({ children }: { children: ReactNode }) {
  return <div className="bg-popover min-w-[150px] space-y-0.5 rounded-md border px-3 py-2 text-xs shadow-md">{children}</div>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className={cn(CHART_H, "text-muted-foreground flex items-center justify-center text-sm")}>{children}</div>;
}

function Legend({ items, note }: { items: readonly { label: string; color: string; line?: boolean }[]; note?: string }) {
  return (
    <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          <span className={cn("inline-block rounded", it.line ? "h-0.5 w-4" : "size-2.5")} style={{ background: it.color }} aria-hidden />
          {it.label}
        </span>
      ))}
      {note && <span>{note}</span>}
    </div>
  );
}
