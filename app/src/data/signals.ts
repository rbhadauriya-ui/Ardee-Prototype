import { format } from "date-fns";
import type { Thresholds } from "@/config/thresholds";
import { getSite } from "@/config/sites";
import { formatPlate } from "./plates";
import { DAY, MINUTE } from "./time";
import type {
  AttendanceRecord,
  Device,
  FuelDay,
  FuelEvent,
  Person,
  Signal,
  SignalHistoryEntry,
  SignalStatus,
  Trip,
  Vehicle,
} from "./types";
import { CLASS_LABEL, type WeighbridgeView } from "./weighbridge";

/*
 * The unified inbox (doc 5.7), derived from every module's records, so the
 * Signals page always agrees with Fuel, Weighbridge, Attendance and the map.
 *
 * Status before anyone acts:
 * - Informational events (plate recognised, weighment completed, checked
 *   in/out, ignition on) are made for today only and are closed already.
 * - Alerts from today and yesterday are open; older ones were closed in review.
 * - "Device offline" and "sensor offline" describe now, so they're open.
 */

export interface SignalInputs {
  /** When the data was generated: decides "today" and "yesterday". */
  generatedAt: number;
  todayStart: number;
  vehicles: readonly Vehicle[];
  people: readonly Person[];
  devices: readonly Device[];
  trips: readonly Trip[];
  attendance: readonly AttendanceRecord[];
  fuelEvents: readonly FuelEvent[];
  fuelDays: readonly FuelDay[];
  wb: WeighbridgeView;
  th: Thresholds;
}

const hhmm = (t: number) => format(t, "HH:mm");
const dt = (t: number) => format(t, "d MMM, HH:mm");

function duration(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;
  return `${Math.round(min / 60 / 24)} days`;
}

export function deriveSignals(inp: SignalInputs): Signal[] {
  const { generatedAt, todayStart, th } = inp;
  const recentFrom = todayStart - DAY;
  const alertStatus = (t: number): SignalStatus => (t >= recentFrom ? "open" : "resolved");
  const vehicleById = new Map(inp.vehicles.map((v) => [v.id, v]));
  const personById = new Map(inp.people.map((p) => [p.id, p]));
  const vLabel = (id: string) => formatPlate(vehicleById.get(id)?.plate ?? id);
  const out: Signal[] = [];

  // ---------------------------------------------------------------- fuel
  for (const e of inp.fuelEvents) {
    const subject = { kind: "vehicle" as const, id: e.vehicleId, label: vLabel(e.vehicleId) };
    const link = `/fuel-energy?vehicle=${e.vehicleId}`;
    if (e.type === "refuel") {
      out.push({
        id: `fuel.refuel:${e.id}`, category: "fuel", type: "fuel.refuel", title: "Refuelling detected", time: e.time, siteId: e.siteId, severity: "low", subject, link,
        detail: `+${e.amountL} L at ${e.location} (${e.beforeL} → ${e.afterL} L). Match it with the bunk register.`,
        baseStatus: alertStatus(e.time),
      });
    } else if (e.type === "drop") {
      const night = new Date(e.time).getHours() < 5;
      out.push({
        id: `fuel.drop:${e.id}`, category: "fuel", type: "fuel.drop", title: "Fuel drop — review needed", time: e.time, siteId: e.siteId,
        severity: e.amountL >= 40 && night ? "critical" : "high", subject, link,
        detail: `${e.amountL} L fell in ${e.durationMin} min while parked with the ignition off (${e.beforeL} → ${e.afterL} L), ${e.location}. Not a confirmed theft: check with the driver and the bunk register.`,
        baseStatus: alertStatus(e.time),
      });
    } else {
      out.push({
        id: `fuel.low:${e.id}`, category: "fuel", type: "fuel.low", title: "Low fuel", time: e.time, siteId: e.siteId, severity: "medium", subject, link,
        detail: `Fuel went below ${th.lowFuelPct}% of the tank (${e.beforeL} L). ${e.location}.`,
        baseStatus: alertStatus(e.time),
      });
    }
  }
  for (const d of inp.fuelDays) {
    if (!d.abnormal || d.km < 10) continue;
    const v = vehicleById.get(d.vehicleId);
    if (!v) continue;
    out.push({
      id: `fuel.abnormal:${d.vehicleId}:${d.day}`, category: "fuel", type: "fuel.abnormal", title: "Abnormal consumption", time: d.dayStart + 22 * 60 * MINUTE,
      siteId: v.homeSiteId, severity: "medium", subject: { kind: "vehicle", id: v.id, label: vLabel(v.id) }, link: `/fuel-energy?vehicle=${v.id}`,
      detail: `${d.consumedL} L used for ${d.km} km (${Math.round((d.consumedL / d.km) * 1000) / 10} L/100 km), well above this vehicle's usual.`,
      baseStatus: alertStatus(d.dayStart),
    });
  }
  for (const dev of inp.devices) {
    if (dev.type !== "fuel_sensor" || dev.status !== "offline" || !dev.vehicleId) continue;
    const since = generatedAt - dev.lastSeenMinAgo * MINUTE;
    out.push({
      id: `fuel.sensor_offline:${dev.id}`, category: "fuel", type: "fuel.sensor_offline", title: "Fuel sensor offline", time: since, siteId: dev.siteId, severity: "medium",
      subject: { kind: "vehicle", id: dev.vehicleId, label: vLabel(dev.vehicleId) }, link: `/fuel-energy?vehicle=${dev.vehicleId}`,
      detail: `${dev.id} has sent no reading for ${duration(dev.lastSeenMinAgo)} (last at ${dt(since)}).`,
      baseStatus: "open",
    });
  }

  // ----------------------------------------------------------------- gps
  for (const dev of inp.devices) {
    if (dev.type !== "dashcam" || dev.status !== "offline" || !dev.vehicleId) continue;
    const since = generatedAt - dev.lastSeenMinAgo * MINUTE;
    out.push({
      id: `gps.device_offline:${dev.id}`, category: "gps", type: "gps.device_offline", title: "GPS device offline", time: since, siteId: dev.siteId, severity: "high",
      subject: { kind: "vehicle", id: dev.vehicleId, label: vLabel(dev.vehicleId) }, link: `/vehicles/${dev.vehicleId}`,
      detail: `Dash camera ${dev.id} has not reported for ${duration(dev.lastSeenMinAgo)} (last at ${dt(since)}).`,
      baseStatus: "open",
    });
  }
  for (const t of inp.trips) {
    const subject = { kind: "vehicle" as const, id: t.vehicleId, label: vLabel(t.vehicleId) };
    if (t.maxSpeedKmh > th.overspeedKmh) {
      out.push({
        id: `gps.overspeed:${t.id}`, category: "gps", type: "gps.overspeed", title: "Overspeed", time: t.start + Math.round((t.end - t.start) / 2), siteId: t.siteId, severity: "high", subject,
        link: `/trips?trip=${t.id}`,
        detail: `${t.maxSpeedKmh} km/h on the trip ${t.from.label} → ${t.to.label} (limit ${th.overspeedKmh} km/h).`,
        baseStatus: alertStatus(t.start),
      });
    }
    if (t.status === "in_progress") {
      out.push({
        id: `gps.ignition_on:${t.id}`, category: "gps", type: "gps.ignition_on", title: "Ignition on, trip started", time: t.start, siteId: t.siteId, severity: "low", subject,
        link: `/trips?trip=${t.id}`, detail: `Left ${t.from.label} at ${hhmm(t.start)}, heading to ${t.to.label}.`,
        baseStatus: "resolved",
      });
    }
  }

  // --------------------------------------------------- anpr / weighbridge
  const plateLabel = (p: string) => (p ? formatPlate(p) : "Unread plate");
  for (const d of inp.wb.detections) {
    const subject = { kind: "vehicle" as const, id: d.vehicleId ?? d.plate, label: plateLabel(d.plate) };
    const link = d.linkedWeighmentId ? `/weighbridge?ticket=${d.linkedWeighmentId}` : `/weighbridge?tab=detections&detection=${d.id}`;
    if (d.status === "failed") {
      out.push({
        id: `anpr.failed:${d.id}`, category: "anpr", type: "anpr.failed", title: "Recognition failed", time: d.time, siteId: d.siteId, severity: "medium",
        subject: { kind: "vehicle", id: d.id, label: "Unread plate" }, link,
        detail: `${d.cameraId} could not read the plate (confidence ${Math.round(d.confidence * 100)}%). Type the plate from the photo.`,
        baseStatus: alertStatus(d.time),
      });
      continue;
    }
    if (d.suggestion) {
      out.push({
        id: `anpr.check:${d.id}`, category: "anpr", type: "anpr.check", title: "Plate needs a check", time: d.time, siteId: d.siteId, severity: "medium", subject, link,
        detail: `Read ${formatPlate(d.plate)}: probably ${formatPlate(d.suggestion)}. Confirm or correct it.`,
        baseStatus: alertStatus(d.time),
      });
    }
    if (d.time >= todayStart) {
      out.push({
        id: `anpr.recognised:${d.id}`, category: "anpr", type: "anpr.recognised", title: "Number plate recognised", time: d.time, siteId: d.siteId, severity: "low", subject, link,
        detail: `${plateLabel(d.plate)} · ${CLASS_LABEL[d.cls]} · ${Math.round(d.confidence * 100)}% at ${d.cameraId}${d.status === "corrected" ? " (corrected by hand)" : ""}.`,
        baseStatus: "resolved",
      });
      if (!d.linkedWeighmentId) {
        out.push({
          id: `anpr.detected_only:${d.id}`, category: "anpr", type: "anpr.detected_only", title: "Vehicle detected, no weighment", time: d.time, siteId: d.siteId, severity: "low", subject, link,
          detail: `${plateLabel(d.plate)} passed ${d.cameraId} with no weighment within ±${th.anprLinkWindowMin} min.`,
          baseStatus: "resolved",
        });
      }
    }
  }
  for (const w of inp.wb.weighments) {
    const subject = { kind: "weighment" as const, id: w.id, label: `${formatPlate(w.plate)} · ${w.id}` };
    const link = `/weighbridge?ticket=${w.id}`;
    const t = w.second?.time ?? w.first.time;
    const v = w.vehicleId ? vehicleById.get(w.vehicleId) : undefined;
    if (w.status === "completed" && t >= todayStart) {
      out.push({
        id: `wb.completed:${w.id}`, category: "anpr", type: "wb.completed", title: "Weighment completed", time: t, siteId: w.siteId, severity: "low", subject, link,
        detail: `Net ${w.netKg?.toLocaleString("en-IN")} kg ${w.direction === "outward" ? "out" : "in"} (${w.material}).`,
        baseStatus: "resolved",
      });
    }
    for (const ex of w.exceptions) {
      if (ex === "unregistered") {
        out.push({
          id: `anpr.unregistered:${w.id}`, category: "anpr", type: "anpr.unregistered", title: "Unregistered vehicle", time: w.first.time, siteId: w.siteId, severity: "medium", subject, link,
          detail: `${formatPlate(w.plate)} isn't in the vehicle list. Tag it to a vendor, or mark it as a visitor.`,
          baseStatus: alertStatus(w.first.time),
        });
      } else if (ex === "no_anpr") {
        out.push({
          id: `wb.unmatched:${w.id}`, category: "anpr", type: "wb.unmatched", title: "Unmatched weighment", time: w.first.time, siteId: w.siteId, severity: "high", subject, link,
          detail: `No ANPR read of ${formatPlate(w.plate)} within ±${th.anprLinkWindowMin} min of the weighment. Check the camera and the ticket.`,
          baseStatus: alertStatus(w.first.time),
        });
      } else if (ex === "overload" && v) {
        out.push({
          id: `wb.overload:${w.id}`, category: "anpr", type: "wb.overload", title: "Overload", time: t, siteId: w.siteId, severity: "high", subject, link,
          detail: `Net ${w.netKg?.toLocaleString("en-IN")} kg against a load capacity of ${v.capacityKg.toLocaleString("en-IN")} kg.`,
          baseStatus: alertStatus(t),
        });
      } else if (ex === "tare_mismatch" && v) {
        const tare = w.direction === "outward" ? w.first.kg : (w.second?.kg ?? 0);
        out.push({
          id: `wb.tare_mismatch:${w.id}`, category: "anpr", type: "wb.tare_mismatch", title: "Tare mismatch", time: w.first.time, siteId: w.siteId, severity: "medium", subject, link,
          detail: `Tare ${tare.toLocaleString("en-IN")} kg vs registered ${v.tareKg.toLocaleString("en-IN")} kg (${Math.round(((tare - v.tareKg) / v.tareKg) * 1000) / 10}%).`,
          baseStatus: alertStatus(w.first.time),
        });
      } else if (ex === "open_too_long") {
        out.push({
          id: `wb.open_too_long:${w.id}`, category: "anpr", type: "wb.open_too_long", title: "Weighment open too long", time: w.first.time + th.openWeighmentHours * 60 * MINUTE, siteId: w.siteId,
          severity: "critical", subject, link,
          detail: `First weight at ${dt(w.first.time)}, no second weight after ${th.openWeighmentHours} h. The vehicle may have left without weighing out.`,
          baseStatus: "open",
        });
      }
    }
  }

  // ---------------------------------------------------------- attendance
  for (const a of inp.attendance) {
    const p = personById.get(a.personId);
    if (!p) continue;
    const subject = { kind: "person" as const, id: p.id, label: p.name };
    const link = `/attendance?person=${p.id}`;
    if (a.dayStart >= todayStart) {
      if (a.checkIn !== undefined) {
        out.push({
          id: `att.checked_in:${a.id}`, category: "attendance", type: "att.checked_in", title: "Checked in", time: a.checkIn, siteId: a.hubId, severity: "low", subject, link,
          detail: `${p.name} (${p.role}) checked in at ${hhmm(a.checkIn)} on ${a.deviceId}.`, baseStatus: "resolved",
        });
      }
      if (a.checkOut !== undefined) {
        out.push({
          id: `att.checked_out:${a.id}`, category: "attendance", type: "att.checked_out", title: "Checked out", time: a.checkOut, siteId: a.hubId, severity: "low", subject, link,
          detail: `${p.name} checked out at ${hhmm(a.checkOut)} on ${a.deviceId}.`, baseStatus: "resolved",
        });
      }
      continue;
    }
    if (a.pendingSync) continue; // covered by "attendance device offline"
    if (a.status === "missed_check_in" && a.checkOut !== undefined) {
      out.push({
        id: `att.missed_in:${a.id}`, category: "attendance", type: "att.missed_check_in", title: "Missed check-in", time: a.checkOut, siteId: a.hubId, severity: "medium", subject, link,
        detail: `${p.name} checked out at ${hhmm(a.checkOut)} on ${a.day} with no check-in.`, baseStatus: alertStatus(a.dayStart),
      });
    }
    if (a.status === "missed_check_out" && a.checkIn !== undefined) {
      out.push({
        id: `att.missed_out:${a.id}`, category: "attendance", type: "att.missed_check_out", title: "Missed check-out", time: a.dayStart + DAY - MINUTE, siteId: a.hubId, severity: "medium", subject, link,
        detail: `${p.name} checked in at ${hhmm(a.checkIn)} on ${a.day} and never checked out.`, baseStatus: alertStatus(a.dayStart),
      });
    }
  }
  for (const dev of inp.devices) {
    if (dev.type !== "attendance" || dev.status !== "offline") continue;
    const since = generatedAt - dev.lastSeenMinAgo * MINUTE;
    out.push({
      id: `att.device_offline:${dev.id}`, category: "attendance", type: "att.device_offline", title: "Attendance device offline", time: since, siteId: dev.siteId, severity: "high",
      subject: { kind: "device", id: dev.id, label: `${dev.id} · ${getSite(dev.siteId).name}` }, link: `/attendance?hub=${dev.siteId}`,
      detail: `Last sync ${dt(since)}. Punches since then are on the device and will appear once it reconnects.`,
      baseStatus: "open",
    });
  }

  return out.sort((a, b) => b.time - a.time);
}

/** The status history: the system's first entry, then whatever users did. */
export function signalHistory(s: Signal, actions: readonly SignalHistoryEntry[] | undefined): SignalHistoryEntry[] {
  const first: SignalHistoryEntry =
    s.baseStatus === "resolved"
      ? { at: s.time, status: "resolved", by: "System", note: s.severity === "low" ? "Informational, closed automatically." : "Closed in the daily review." }
      : { at: s.time, status: "open", by: "System" };
  return [first, ...(actions ?? [])];
}

export function signalStatus(s: Signal, actions: readonly SignalHistoryEntry[] | undefined): SignalStatus {
  return actions && actions.length > 0 ? actions[actions.length - 1].status : s.baseStatus;
}

export const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;
