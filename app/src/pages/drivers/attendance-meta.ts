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

