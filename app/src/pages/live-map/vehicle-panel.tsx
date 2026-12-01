import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ExternalLink, Pause, Play, RotateCcw, Route, Trash2, X } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { useCanDelete } from "@/components/common/confirm-delete";
import { PlateText } from "@/components/common/plate";
import { Button } from "@/components/ui/button";
import { getSite } from "@/config/sites";
import type { Device, Person } from "@/data/types";
import { fmtAgo, fmtDateTime, fmtDuration, fmtKm, fmtL, fmtWhen } from "@/lib/format";
import { STATUS_LABEL, STATUS_TONE } from "@/map/status";
import { DeleteVehicleDialog } from "../vehicles/delete-vehicle-dialog";
import { SPEED_STEPS, type Playback, type PlaybackTimeline } from "./playback";
import type { LiveVehicle } from "./types";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-sm">
      <span className="text-muted-foreground shrink-0 text-xs">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

function DeviceState({ device, label }: { device?: Device; label: string }) {
  if (!device) return <span className="text-muted-foreground text-xs">Not fitted</span>;
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <Pill tone={device.status === "online" ? "success" : "danger"}>
        {label} {device.status === "online" ? "online" : "offline"}
      </Pill>
      <span className="text-muted-foreground text-[11px]">{device.id}</span>
    </span>
  );
}

export interface FuelInfo {
  litres: number;
  tankL: number;
  at: number;
}

/** Doc 5.1 "On marker selection": the selected vehicle's details, plus route playback. */
export function VehiclePanel({
  item,
  now,
  driver,
  gpsDevice,
  fuelSensor,
  fuel,
  timeline,
  playback,
  rangeText,
  onClose,
}: {
  item: LiveVehicle;
  now: number;
  driver?: Person;
  gpsDevice?: Device;
  fuelSensor?: Device;
  fuel?: FuelInfo;
  timeline: PlaybackTimeline;
  playback: Playback;
  rangeText: string;
  onClose: () => void;
}) {
  const { v, pos } = item;
  const [deleting, setDeleting] = useState(false);
  const canDelete = useCanDelete();
  const site = getSite(v.homeSiteId);
  const frame = playback.frame;
  const tripCount = timeline.segments.length;
  const drivenKm = timeline.segments.reduce((s, seg) => s + (seg.trip.status === "in_progress" ? seg.trip.km * ((seg.to - seg.from) / (seg.trip.end - seg.trip.start)) : seg.trip.km), 0);

  return (
    <div className="bg-card flex max-h-full w-[320px] flex-col overflow-hidden rounded-lg border shadow-lg">
      <div className="flex items-start gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <PlateText plate={v.id} className="text-sm" />
          <div className="text-muted-foreground mt-1 text-xs">
            {v.category} · {v.model}
          </div>
        </div>
        <Pill tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</Pill>
        <Button variant="ghost" size="icon" className="size-7" onClick={onClose} aria-label="Close details">
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
        <Row label="Vehicle type">{v.category}</Row>
        <Row label="Assigned driver">
          {driver ? (
            <span>
              {driver.name}
              <span className="text-muted-foreground block text-[11px]">{driver.id}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Not assigned</span>
          )}
        </Row>
        <Row label="Site">
          {site.name} · {site.location}
        </Row>
        <Row label="Speed">{v.status === "offline" ? <span className="text-muted-foreground">– (no signal)</span> : `${pos.speedKmh} km/h`}</Row>
        <Row label="Ignition">
          <Pill tone={pos.ignition === "on" ? "success" : "neutral"}>{pos.ignition === "on" ? "On" : "Off"}</Pill>
        </Row>
        <Row label="Last update">
          <span className="tabular-nums">
            {fmtWhen(pos.at, now)}
            {v.status === "offline" && <span className="text-status-danger block text-[11px]">{fmtAgo(pos.at, now)}</span>}
          </span>
        </Row>
        {pos.trip && (
          <Row label={pos.trip.status === "in_progress" && v.status === "moving" ? "On trip" : "Last trip"}>
            <span className="text-xs">
              {pos.trip.from.label} → {pos.trip.to.label}
            </span>
          </Row>
        )}
        <Row label="Fuel level">
          {fuel ? (
            <span className="tabular-nums">
              {fmtL(fuel.litres)} <span className="text-muted-foreground">/ {fmtL(fuel.tankL)} ({Math.round((fuel.litres / fuel.tankL) * 100)}%)</span>
            </span>
          ) : (
            <span className="text-muted-foreground text-xs">No fuel sensor</span>
          )}
        </Row>
        <Row label="GPS tracker">
          <DeviceState device={gpsDevice} label="GPS tracker" />
        </Row>
        {fuelSensor && (
          <Row label="Fuel sensor">
            <DeviceState device={fuelSensor} label="Sensor" />
          </Row>
        )}

        <div className="mt-2 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`/vehicles/${v.id}`}>
              <ExternalLink /> Vehicle details
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to={`/trips?vehicle=${v.id}`}>
              <Route /> Trips
            </Link>
          </Button>
          {canDelete && (
            <Button variant="outline" size="sm" className="text-status-danger" onClick={() => setDeleting(true)}>
              <Trash2 /> Delete
            </Button>
          )}
        </div>
        <DeleteVehicleDialog vehicle={deleting ? v : null} onClose={() => setDeleting(false)} onDeleted={onClose} />

        <div className="mt-4 border-t pt-3">
          <div className="text-sm font-semibold">Route playback</div>
          <div className="text-muted-foreground text-xs">
            {rangeText}: {tripCount} {tripCount === 1 ? "trip" : "trips"}, {fmtKm(drivenKm)}, {fmtDuration(timeline.total / 60_000)} driving
          </div>
          {tripCount === 0 ? (
            <p className="text-muted-foreground mt-2 text-xs">No trips in the selected date range. Pick a longer range in the top bar.</p>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={playback.toggle} aria-label={playback.playing ? "Pause playback" : "Play route"}>
                  {playback.playing ? <Pause /> : <Play />}
                  {playback.playing ? "Pause" : "Play"}
                </Button>
                <Button variant="ghost" size="icon" className="size-8" onClick={playback.restart} aria-label="Back to start">
                  <RotateCcw />
                </Button>
                <label className="text-muted-foreground ml-auto flex items-center gap-1.5 text-xs">
                  Speed
                  <input
                    type="range"
                    min={0}
                    max={SPEED_STEPS.length - 1}
                    step={1}
                    value={playback.speedIdx}
                    onChange={(e) => playback.setSpeedIdx(Number(e.target.value))}
                    className="w-20 accent-[#3156c9]"
                    aria-label="Playback speed"
                  />
                  <span className="w-12 tabular-nums">{playback.speed} min/s</span>
                </label>
              </div>
              <input
                type="range"
                min={0}
                max={timeline.total}
                step={60_000}
                value={playback.at}
                onChange={(e) => playback.seek(Number(e.target.value))}
                className="w-full accent-[#3156c9]"
                aria-label="Playback position"
              />
              {frame && (
                <div className="bg-muted/50 rounded-md px-2 py-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium tabular-nums">{fmtDateTime(frame.time)}</span>
                    <span className="text-muted-foreground">
                      Trip {frame.index + 1} of {tripCount}
                    </span>
                  </div>
                  <div className="text-muted-foreground mt-0.5">
                    {frame.segment.trip.from.label} → {frame.segment.trip.to.label}
                  </div>
                </div>
              )}
              <p className="text-muted-foreground text-[11px]">Sample route points, drawn between trip start and end. Time between trips is skipped.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
