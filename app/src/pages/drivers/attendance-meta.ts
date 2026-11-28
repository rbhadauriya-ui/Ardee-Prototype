import type { Tone } from "@/components/common/stat-card";
import type { AttendanceStatus } from "@/data/types";

export const ATT_LABEL: Record<AttendanceStatus, string> = {
  present: "Present",
  checked_in: "Checked in",
  checked_out: "Checked out",
  yet_to_check_in: "Yet to check in",
  missed_check_in: "Missed check-in",
  missed_check_out: "Missed check-out",
  absent: "Absent",
  leave: "Leave",
  weekly_off: "Weekly off",
};

export const ATT_TONE: Record<AttendanceStatus, Tone> = {
  present: "success",
  checked_in: "success",
  checked_out: "info",
  yet_to_check_in: "warning",
  missed_check_in: "warning",
  missed_check_out: "warning",
  absent: "danger",
  leave: "neutral",
  weekly_off: "neutral",
};

/** Today's buckets on the Drivers page. "Other" = absent, leave or weekly off, so the tiles add up to the total. */
export type TodayBucket = "checked_in" | "checked_out" | "yet_to_check_in" | "other";

export function todayBucket(status: AttendanceStatus | undefined): TodayBucket {
  if (status === "checked_in" || status === "checked_out" || status === "yet_to_check_in") return status;
  return "other";
}
