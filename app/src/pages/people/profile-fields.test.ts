import { describe, expect, it } from "vitest";
import type { AttendanceRecord, AttendanceStatus } from "@/data/types";
import { DEFAULT_FIELDS, OFFICIAL_ROLES, PROFILE_FIELDS, presenceOf } from "./profile-fields";

const rec = (status: AttendanceStatus): AttendanceRecord => ({
  id: "x",
  personId: "p",
  day: "2026-11-28",
  dayStart: 0,
  hubId: "unit-2",
  shift: "general",
  status,
  deviceId: "AT-U2",
});

describe("profile fields", () => {
  it("has a default for every field, with mobile and licence hidden", () => {
    expect(Object.keys(DEFAULT_FIELDS).sort()).toEqual(PROFILE_FIELDS.map((f) => f.key).sort());
    expect(DEFAULT_FIELDS.mobile).toBe(false);
    expect(DEFAULT_FIELDS.licence).toBe(false);
    expect(DEFAULT_FIELDS.presence).toBe(true);
  });

  it("lets Management and HR choose them", () => {
    expect(OFFICIAL_ROLES).toEqual(["management", "hr-ops"]);
  });
});

describe("present or not", () => {
  it("counts checked in / out as present, the rest not", () => {
    expect(presenceOf(rec("checked_in")).present).toBe(true);
    expect(presenceOf(rec("checked_out")).present).toBe(true);
    for (const s of ["yet_to_check_in", "absent", "leave", "weekly_off"] as const) expect(presenceOf(rec(s)).present).toBe(false);
    expect(presenceOf(undefined)).toMatchObject({ present: false, label: "No record today" });
  });
});
