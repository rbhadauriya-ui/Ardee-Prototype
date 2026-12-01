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

// ------------------------------------------------------------ KPI panel --

/** Status keys the KPI panel can filter by: a status, or the exceptions. */
export type KpiKey = AttendanceStatus | "exceptions";

export interface AttendanceKpis extends StatusCounts {
  /** People in scope, and the split into own (Ardee employees) and contractual (third party). */
  people: number;
  own: number;
  contract: number;
  /** Checked in or out, present, or present without a check-out. */
  present: number;
  exceptions: number;
  rosteredPct: number;
  presentPct: number;
  /** Own / contractual split of the total (all records), rostered, present and absent. */
  totalSplit: Split;
  rosteredSplit: Split;
  presentSplit: Split;
  absentSplit: Split;
  /** Contract staff present ÷ contract staff rostered (how many we are using), in %. */
  contractUtilisationPct: number;
  ownUtilisationPct: number;
}

/** Own (Ardee employees) and contractual (third party) parts of one count. */
export interface Split {
  own: number;
  contract: number;
}

/**
 * The numbers behind the attendance KPI panel (Attendance and Drivers pages),
 * from the records in scope and the people they belong to.
 */
export function attendanceKpis(records: readonly AttendanceRecord[], people: readonly { id: string; category: PersonCategory }[]): AttendanceKpis {
  const c = countStatuses(records);
  const own = people.filter((p) => p.category === "employee").length;
  const isPresent = (r: AttendanceRecord) => r.status === "checked_in" || r.status === "checked_out" || r.status === "present" || r.status === "missed_check_out";
  const present = records.filter(isPresent).length;
  const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
  const contractIds = new Set(people.filter((p) => p.category === "third_party").map((p) => p.id));
  const split = (keep: (r: AttendanceRecord) => boolean): Split => {
    let o = 0;
    let t = 0;
    for (const r of records) if (keep(r)) contractIds.has(r.personId) ? t++ : o++;
    return { own: o, contract: t };
  };
  const totalSplit = split(() => true);
  const rosteredSplit = split(isRostered);
  const presentSplit = split(isPresent);
  const absentSplit = split((r) => r.status === "absent");
  return {
    ...c,
    people: people.length,
    own,
    contract: people.length - own,
    present,
    exceptions: c.missedIn + c.missedOut + c.pendingSync,
    rosteredPct: pctOf(c.rostered, c.total),
    presentPct: pctOf(present, c.rostered),
    totalSplit,
    rosteredSplit,
    presentSplit,
    absentSplit,
    contractUtilisationPct: pctOf(presentSplit.contract, rosteredSplit.contract),
    ownUtilisationPct: pctOf(presentSplit.own, rosteredSplit.own),
  };
}

export interface KpiItem {
  key: KpiKey;
  label: string;
  value: number;
  caption: string;
  tone: Tone;
  /** What the number means (shown on the "i"). */
  info: string;
}

/** Definitions shown on each status box's "i". */
export const KPI_INFO: Record<KpiKey, string> = {
  checked_in: "Punched in at the hub's attendance device and not punched out yet: on site now.",
  "checked_out": "Punched in and out today: their shift is done.",
  "yet_to_check_in": "Rostered for today but no punch yet (their shift may not have started).",
  "present": "Past days where they punched in and out (a full day). Part of the Present total above.",
  "missed_check_out": "Punched in but no punch out was recorded that day. Counted as present.",
  "missed_check_in": "Punched out but no punch in was recorded that day.",
  "absent": "Rostered, the shift is over, and there was no punch at all. Split into own and contract staff.",
  "leave": "On approved leave. Not counted as rostered.",
  "weekly_off": "Their weekly day off. Not counted as rostered.",
  "exceptions": "Records to check: a missed check-in, a missed check-out, or punches held on an offline attendance device (pending sync).",
};

/**
 * The "Attendance status" grid: today's live statuses, past days' final
 * statuses, or both for a range that includes today; then leave, weekly off
 * and exceptions.
 */
export function kpiStatusItems(k: AttendanceKpis, { today, past }: { today: boolean; past: boolean }): KpiItem[] {
  const items: KpiItem[] = [];
  if (today) {
    items.push({ info: "", key: "checked_in", label: "Checked in", value: k.byStatus.checked_in, caption: "", tone: "info" });
    items.push({ info: "", key: "checked_out", label: "Checked out", value: k.byStatus.checked_out, caption: "", tone: "success" });
    items.push({ info: "", key: "yet_to_check_in", label: "Pending", value: k.byStatus.yet_to_check_in, caption: "", tone: "neutral" });
  }
  if (past) {
    items.push({ info: "", key: "present", label: "Full day", value: k.byStatus.present, caption: "", tone: "success" });
    items.push({ info: "", key: "missed_check_out", label: "Missed check-out", value: k.byStatus.missed_check_out, caption: "", tone: "warning" });
    items.push({ info: "", key: "missed_check_in", label: "Missed check-in", value: k.byStatus.missed_check_in, caption: "", tone: "warning" });
  }
  items.push({ info: "", key: "absent", label: "Absent", value: k.byStatus.absent, caption: `${k.absentSplit.own} own · ${k.absentSplit.contract} contract`, tone: "danger" });
  items.push({ info: "", key: "leave", label: "On leave", value: k.byStatus.leave, caption: "", tone: "neutral" });
  items.push({ info: "", key: "weekly_off", label: "Weekly off", value: k.byStatus.weekly_off, caption: "", tone: "neutral" });
  const exceptionCaption =
    k.exceptions === 0 ? "None" : [k.pendingSync && `${k.pendingSync} pending sync`, k.missedIn && `${k.missedIn} missed in`, k.missedOut && `${k.missedOut} missed out`].filter(Boolean).join(" · ");
  items.push({ info: "", key: "exceptions", label: "Exceptions", value: k.exceptions, caption: exceptionCaption, tone: k.exceptions ? "warning" : "neutral" });
  return items.map((it) => ({ ...it, info: KPI_INFO[it.key] }));
}
