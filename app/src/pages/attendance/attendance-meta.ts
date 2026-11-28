import { startOfDay } from "date-fns";
import type { Tone } from "@/components/common/stat-card";
import { isRostered } from "@/data/attendance";
import { MINUTE } from "@/data/time";
import type { AttendanceRecord, AttendanceStatus, Device, PersonCategory } from "@/data/types";
import type { DateRange } from "@/lib/date-range";

/** Doc 5.6 status labels. Today's statuses follow the clock; past days end in one of the others. */
export const ATT_STATUS_LABEL: Record<AttendanceStatus, string> = {
  checked_in: "Checked in",
  checked_out: "Checked out",
  yet_to_check_in: "Yet to check in",
  present: "Present",
  missed_check_in: "Missed check-in",
  missed_check_out: "Missed check-out",
  absent: "Absent",
  leave: "Leave",
  weekly_off: "Weekly off",
};

export const ATT_STATUS_TONE: Record<AttendanceStatus, Tone> = {
  checked_in: "info",
  checked_out: "success",
  yet_to_check_in: "neutral",
  present: "success",
  missed_check_in: "warning",
  missed_check_out: "warning",
  absent: "danger",
  leave: "neutral",
  weekly_off: "neutral",
};

/** Display order for tiles and the status filter. */
export const ATT_STATUS_ORDER: readonly AttendanceStatus[] = [
  "checked_in",
  "checked_out",
  "yet_to_check_in",
  "present",
  "missed_check_out",
  "missed_check_in",
  "absent",
  "leave",
  "weekly_off",
];

export const TODAY_STATUSES: ReadonlySet<AttendanceStatus> = new Set(["checked_in", "checked_out", "yet_to_check_in"]);
export const PAST_STATUSES: ReadonlySet<AttendanceStatus> = new Set(["present", "missed_check_in", "missed_check_out"]);

export const CATEGORY_LABEL: Record<PersonCategory, string> = { employee: "Employee", third_party: "Third Party" };

export type ExceptionKind = "missed_check_in" | "missed_check_out" | "device_offline";

export const EXCEPTION_LABEL: Record<ExceptionKind, string> = {
  missed_check_in: "Missed check-in",
  missed_check_out: "Missed check-out",
  device_offline: "Device offline — pending sync",
};

/** The exceptions on a record (doc 5.6): missed punches and punches held on an offline device. */
export function recordExceptions(r: AttendanceRecord): ExceptionKind[] {
  const out: ExceptionKind[] = [];
  if (r.pendingSync) out.push("device_offline");
  else if (r.status === "missed_check_in") out.push("missed_check_in");
  else if (r.status === "missed_check_out") out.push("missed_check_out");
  return out;
}

/** Records whose day falls in the range (a record's day counts if its start is inside the range's days). */
export function inDayRange(r: AttendanceRecord, range: DateRange): boolean {
  return r.dayStart >= startOfDay(range.from).getTime() && r.dayStart <= range.to.getTime();
}

/**
 * Last time the device synced. An offline device stopped at a fixed moment
 * (generation − lastSeen, as Signals reports it); an online one keeps syncing,
 * so it is `lastSeenMinAgo` before now.
 */
export function deviceLastSync(d: Device, now: number, generatedAt: number): number {
  return (d.status === "online" ? now : generatedAt) - d.lastSeenMinAgo * MINUTE;
}

/** Hours between check-in and check-out, if both exist. */
export function workedHours(r: AttendanceRecord): number | undefined {
  return r.checkIn !== undefined && r.checkOut !== undefined ? (r.checkOut - r.checkIn) / 3_600_000 : undefined;
}

export interface StatusCounts {
  byStatus: Record<AttendanceStatus, number>;
  rostered: number;
  pendingSync: number;
  missedIn: number;
  missedOut: number;
  total: number;
}

export function countStatuses(records: readonly AttendanceRecord[]): StatusCounts {
  const byStatus = Object.fromEntries(ATT_STATUS_ORDER.map((s) => [s, 0])) as Record<AttendanceStatus, number>;
  let pendingSync = 0;
  for (const r of records) {
    byStatus[r.status]++;
    if (r.pendingSync) pendingSync++;
  }
  return {
    byStatus,
    rostered: records.filter(isRostered).length,
    pendingSync,
    missedIn: records.filter((r) => !r.pendingSync && r.status === "missed_check_in").length,
    missedOut: records.filter((r) => !r.pendingSync && r.status === "missed_check_out").length,
    total: records.length,
  };
}
