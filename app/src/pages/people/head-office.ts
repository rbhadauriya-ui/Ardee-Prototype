import { getSite } from "@/config/sites";
import { ARDEE_COMPANY } from "@/data/master";
import type { Person } from "@/data/types";

/*
 * Head office (HO): six made-up people at the top of the reporting tree.
 * They live only here, not in the demo dataset, so headcount, attendance,
 * Drivers and the requirements' counts (115 / 80 / 35) are unchanged.
 *
 * `Person.hubId` must be a hub, but HO people have none: the value below only
 * satisfies the type. Never show it; use `hubText()` / `isHeadOffice()`.
 */

const HO_PLACEHOLDER_HUB = "unit-1" as const;

function ho(n: number, name: string, role: string, mobileEnd: string): Person {
  return {
    id: `HO-${String(n).padStart(4, "0")}`,
    name,
    category: "employee",
    company: ARDEE_COMPANY,
    department: "Head office",
    role,
    hubId: HO_PLACEHOLDER_HUB,
    shift: "general",
    weeklyOff: 0,
    mobile: `+91 98xxx x${mobileEnd}`,
    isDriver: false,
  };
}

export const HEAD_OFFICE: readonly Person[] = [
  ho(1, "Venugopal Iyer", "Managing Director", "1234"),
  ho(2, "Arvind Menon", "Director – Operations", "2861"),
  ho(3, "Meenakshi Subramanian", "Head – HR & Admin", "3946"),
  ho(4, "Sanjay Kulkarni", "Head – Logistics & Fleet", "5093"),
  ho(5, "Farhan Siddiqui", "Head – Finance & Stores", "6728"),
  ho(6, "Geetha Krishnan", "Head – Quality & Safety", "7350"),
];

export const MD_ID = "HO-0001";
export const DIRECTOR_OPS_ID = "HO-0002";

export function isHeadOffice(id: string): boolean {
  return id.startsWith("HO-");
}

export function headOfficePerson(id: string): Person | undefined {
  return HEAD_OFFICE.find((p) => p.id === id);
}

/** Where a person sits: their hub, or "Head office" for HO people. */
export function hubText(p: Person): { name: string; location: string; hubId?: Person["hubId"] } {
  if (isHeadOffice(p.id)) return { name: "Head office", location: "no hub attendance device" };
  const s = getSite(p.hubId);
  return { name: s.name, location: s.location, hubId: s.id };
}
