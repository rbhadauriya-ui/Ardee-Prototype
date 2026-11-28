import { getSite } from "@/config/sites";
import { CLASS_LABEL } from "@/data/weighbridge";
import { PlateText } from "@/components/common/plate";
import { fmtAgo, fmtWhen } from "@/lib/format";
import { cn } from "@/lib/utils";
import { STATUS_HEX, STATUS_LABEL } from "@/map/status";
import { statusGlyph, VISIT_COLOR } from "./fleet-map";
import type { LiveVehicle, SiteVisitGroup } from "./types";

/** Side list of the live vehicles that match the filters; click to fly to one. */
export function VehicleList({ items, selectedId, now, onPick }: { items: LiveVehicle[]; selectedId?: string; now: number; onPick: (id: string) => void }) {
  if (items.length === 0) return <p className="text-muted-foreground px-3 py-6 text-center text-sm">No vehicles match these filters.</p>;
  return (
    <ul className="divide-y">
      {items.map(({ v, pos }) => (
        <li key={v.id}>
          <button
            type="button"
            onClick={() => onPick(v.id)}
            className={cn("hover:bg-accent flex w-full items-center gap-2.5 px-3 py-2 text-left", v.id === selectedId && "bg-accent")}
            aria-pressed={v.id === selectedId}
          >
            <span className="shrink-0 leading-none" aria-hidden dangerouslySetInnerHTML={{ __html: statusGlyph(v.status, 20, pos.heading) }} />
            <span className="min-w-0 flex-1">
              <PlateText plate={v.id} />
              <span className="text-muted-foreground mt-0.5 block truncate text-[11px]">
                {v.category} · {getSite(v.homeSiteId).name}
              </span>
            </span>
            <span className="shrink-0 text-right text-[11px]">
              <span className="block font-medium" style={{ color: STATUS_HEX[v.status] }}>
                {STATUS_LABEL[v.status]}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {v.status === "moving" ? `${pos.speedKmh} km/h` : v.status === "offline" ? fmtAgo(pos.at, now) : fmtWhen(pos.at, now)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const VISIT_LIST_MAX = 60;

/** The "Recent site visits" list: gate (ANPR) records only, never live GPS. */
export function SiteVisitList({ groups, now, onPick }: { groups: SiteVisitGroup[]; now: number; onPick: (g: SiteVisitGroup) => void }) {
  const rows = groups.flatMap((g) => g.detections.map((d) => ({ g, d }))).sort((a, b) => b.d.time - a.d.time);
  if (rows.length === 0) return <p className="text-muted-foreground px-3 py-4 text-center text-xs">No vendor vehicles detected at the gates in this range.</p>;
  return (
    <ul className="divide-y">
      {rows.slice(0, VISIT_LIST_MAX).map(({ g, d }) => (
        <li key={`${g.siteId}|${d.plate}`}>
          <button type="button" onClick={() => onPick(g)} className="hover:bg-accent flex w-full items-center gap-2.5 px-3 py-2 text-left">
            <span className="size-3.5 shrink-0 rounded-[2px] border-2 border-white shadow" style={{ background: VISIT_COLOR }} aria-hidden />
            <span className="min-w-0 flex-1">
              <PlateText plate={d.plate} />
              <span className="text-muted-foreground mt-0.5 block truncate text-[11px]">
                {CLASS_LABEL[d.cls]} · {getSite(d.siteId).name} gate
              </span>
            </span>
            <span className="text-muted-foreground shrink-0 text-right text-[11px]">
              <span className="block">Last detected at gate</span>
              <span className="tabular-nums">{fmtWhen(d.time, now)}</span>
            </span>
          </button>
        </li>
      ))}
      {rows.length > VISIT_LIST_MAX && <li className="text-muted-foreground px-3 py-2 text-center text-[11px]">+ {rows.length - VISIT_LIST_MAX} more on the map</li>}
    </ul>
  );
}
