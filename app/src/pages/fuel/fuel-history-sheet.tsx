import { useMemo, type ReactNode } from "react";
import { startOfDay } from "date-fns";
import { Pill } from "@/components/common/badges";
import { PlateText } from "@/components/common/plate";
import { SimpleTable } from "@/components/common/simple-table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSite } from "@/config/sites";
import { levelAt } from "@/data/fuel";
import type { FuelDay } from "@/data/types";
import { fmtDate, fmtL, fmtNum, fmtWhen } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { useDevices, useFuelData, useFuelDays, useFuelEvents, useThresholds, useVehicles } from "@/store/selectors";
import { EVENT_META, FuelLevelChart } from "./fuel-level-chart";

/** Doc 5.8 "drill-down to vehicle fuel history": level chart, events and the daily balance. */
export function FuelHistorySheet({ vehicleId, onClose }: { vehicleId: string | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(vehicleId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">{vehicleId && <Body key={vehicleId} vehicleId={vehicleId} />}</SheetContent>
    </Sheet>
  );
}

function Body({ vehicleId }: { vehicleId: string }) {
  const { range, rangeText, now } = useFilters();
  const vehicle = useVehicles().find((v) => v.id === vehicleId);
  const fuel = useFuelData().byVehicle.get(vehicleId);
  const sensor = useDevices().find((d) => d.type === "fuel_sensor" && d.vehicleId === vehicleId);
  const th = useThresholds();
  const allEvents = useFuelEvents();
  const allDays = useFuelDays();
  const from = range.from.getTime();
  const to = range.to.getTime();
  const events = useMemo(() => allEvents.filter((e) => e.vehicleId === vehicleId && e.time >= from && e.time <= to), [allEvents, vehicleId, from, to]);
  const days = useMemo(
    () => allDays.filter((d) => d.vehicleId === vehicleId && d.dayStart >= startOfDay(from).getTime() && d.dayStart <= to).sort((a, b) => b.dayStart - a.dayStart),
    [allDays, vehicleId, from, to],
  );

  if (!vehicle || !fuel) {
    return <div className="p-6 text-sm">This vehicle has no fuel sensor.</div>;
  }
  const level = levelAt(fuel.points, fuel.reportingUntil);
  const pctNow = Math.round((level / fuel.tankL) * 100);

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex items-center gap-2 text-lg">
          <PlateText plate={vehicle.id} className="text-sm" /> Fuel history
        </SheetTitle>
        <SheetDescription>
          {vehicle.model} · {getSite(vehicle.homeSiteId).name} · {rangeText}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact label="Level now" value={`${fmtL(level)} · ${pctNow}%`} />
          <Fact label="Tank" value={fmtL(fuel.tankL)} />
          <Fact
            label="Sensor"
            value={<Pill tone={sensor?.status === "online" ? "success" : "danger"}>{sensor?.status === "online" ? "Online" : "Offline"}</Pill>}
          />
          <Fact label="Last reading" value={fmtWhen(fuel.reportingUntil, now.getTime())} />
        </div>

        <section>
          <h3 className="mb-2 text-sm font-bold">Fuel level (litres)</h3>
          <FuelLevelChart fuel={fuel} events={events} from={from} to={to} lowPct={th.lowFuelPct} />
        </section>

        {events.length > 0 && (
          <section>
            <h3 className="mb-2 text-sm font-bold">Events ({events.length})</h3>
            <ul className="space-y-1 text-sm">
              {events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground w-28 tabular-nums">{fmtWhen(e.time, now.getTime())}</span>
                  <span className="inline-block size-2 rounded-full" style={{ background: EVENT_META[e.type].color }} aria-hidden />
                  <span className="font-medium">{EVENT_META[e.type].label}</span>
                  <span className="text-muted-foreground">
                    {e.type === "low_fuel" ? `below ${th.lowFuelPct}%` : `${e.type === "refuel" ? "+" : "−"}${fmtNum(e.amountL, 1)} L (${e.beforeL} → ${e.afterL} L)`} · {e.location}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-sm font-bold">Daily balance</h3>
          <SimpleTable<FuelDay>
            dense
            pageSize={31}
            rows={days}
            rowKey={(d) => d.day}
            empty="No readings in this range."
            columns={[
              { key: "day", header: "Day", cell: (d) => <span className="whitespace-nowrap">{fmtDate(d.dayStart)}</span> },
              { key: "open", header: "Opening", numeric: true, cell: (d) => fmtNum(d.openingL, 1) },
              { key: "ref", header: "Refuelled", numeric: true, cell: (d) => (d.refuelledL ? `+${fmtNum(d.refuelledL, 1)}` : "–") },
              { key: "con", header: "Consumed", numeric: true, cell: (d) => fmtNum(d.consumedL, 1) },
              { key: "drop", header: "Dropped", numeric: true, cell: (d) => (d.droppedL ? <span className="text-status-danger">−{fmtNum(d.droppedL, 1)}</span> : "–") },
              { key: "close", header: "Closing", numeric: true, cell: (d) => fmtNum(d.closingL, 1) },
              { key: "km", header: "km", numeric: true, cell: (d) => fmtNum(d.km, 1) },
              { key: "flag", header: "", cell: (d) => (d.abnormal ? <Pill tone="warning">Heavy use</Pill> : null) },
            ]}
          />
          <p className="text-muted-foreground mt-2 text-xs">Litres. Opening + refuelled − consumed − dropped = closing. Distance comes from the trip records.</p>
        </section>
      </div>
    </>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
