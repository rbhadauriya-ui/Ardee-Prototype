import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Tone } from "@/components/common/stat-card";
import type { RoleId } from "@/config/roles";
import type { AttendanceRecord } from "@/data/types";

/*
 * Which details people see about each other on the People page and in
 * profiles (like an HR system's "fields shown in the employee card").
 * Officials (Management, HR / Operations) choose them; everyone else sees
 * what was chosen. Saved in this browser, until Reset demo data.
 */

export type ProfileField =
  | "id"
  | "category"
  | "company"
  | "department"
  | "hub"
  | "presence"
  | "times"
  | "shift"
  | "weeklyOff"
  | "reportsTo"
  | "directReports"
  | "vehicle"
  | "mobile"
  | "licence";

export const PROFILE_FIELDS: readonly { key: ProfileField; label: string; hint?: string }[] = [
  { key: "presence", label: "Present today", hint: "From the hub's attendance device" },
  { key: "times", label: "Check-in / check-out time" },
  { key: "id", label: "Employee / vendor ID" },
  { key: "category", label: "Employee or third party" },
  { key: "company", label: "Company / vendor" },
  { key: "department", label: "Department" },
  { key: "hub", label: "Hub" },
  { key: "shift", label: "Shift" },
  { key: "weeklyOff", label: "Weekly off" },
  { key: "reportsTo", label: "Reports to" },
  { key: "directReports", label: "Direct reports" },
  { key: "vehicle", label: "Assigned vehicle" },
  { key: "mobile", label: "Mobile number", hint: "Masked in the sample data" },
  { key: "licence", label: "Driving licence", hint: "Drivers only" },
];

export const DEFAULT_FIELDS: Record<ProfileField, boolean> = {
  presence: true,
  times: true,
  id: true,
  category: true,
  company: true,
  department: true,
  hub: true,
  shift: true,
  weeklyOff: false,
  reportsTo: true,
  directReports: true,
  vehicle: true,
  mobile: false,
  licence: false,
};

/** Roles that choose the fields: the "officials". */
export const OFFICIAL_ROLES: readonly RoleId[] = ["management", "hr-ops"];

interface FieldsState {
  fields: Record<ProfileField, boolean>;
  setFields: (f: Record<ProfileField, boolean>) => void;
}

export const useProfileFields = create<FieldsState>()(
  persist(
    (set) => ({
      fields: DEFAULT_FIELDS,
      setFields: (fields) => set({ fields }),
    }),
    {
      name: "ardee-prototype-profile-fields",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ fields: s.fields }),
      merge: (persisted, current) => ({ ...current, fields: { ...DEFAULT_FIELDS, ...(persisted as Partial<FieldsState>)?.fields } }),
    },
  ),
);

// ------------------------------------------------------------- presence --

export interface Presence {
  label: string;
  tone: Tone;
  /** Counts as present today. */
  present: boolean;
}

/** "Present or not" for today's attendance record. */
export function presenceOf(rec: AttendanceRecord | undefined): Presence {
  if (!rec) return { label: "No record today", tone: "neutral", present: false };
  switch (rec.status) {
    case "checked_in":
      return { label: "Present", tone: "success", present: true };
    case "checked_out":
      return { label: "Present · left", tone: "info", present: true };
    case "present":
      return { label: "Present", tone: "success", present: true };
    case "missed_check_out":
      return { label: "Present · no check-out", tone: "warning", present: true };
    case "yet_to_check_in":
      return { label: "Not in yet", tone: "warning", present: false };
    case "missed_check_in":
      return { label: "No check-in", tone: "warning", present: false };
    case "absent":
      return { label: "Absent", tone: "danger", present: false };
    case "leave":
      return { label: "On leave", tone: "neutral", present: false };
    case "weekly_off":
      return { label: "Weekly off", tone: "neutral", present: false };
  }
}
