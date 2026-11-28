import { useMemo } from "react";
import { startOfDay } from "date-fns";
import type { SiteFilter } from "@/config/sites";
import type { AttendanceRecord } from "@/data/types";
import { inSite, useAttendance, useGeneratedAt, usePeople } from "@/store/selectors";
import { buildOrgTree, type OrgTree } from "./org-tree";

/**
 * The reporting tree and each person's attendance record for today. With a
 * site given, the tree holds only that site's people, so a site-locked role
 * (Plant Manager) sees just their hub, matching the tiles.
 */
export function usePeopleOrg(site: SiteFilter = "all"): { tree: OrgTree; today: Map<string, AttendanceRecord> } {
  const people = usePeople();
  const attendance = useAttendance();
  const generatedAt = useGeneratedAt();
  const tree = useMemo(() => buildOrgTree(site === "all" ? people : people.filter((p) => inSite(p.hubId, site))), [people, site]);
  const today = useMemo(() => {
    const day = startOfDay(generatedAt).getTime();
    return new Map(attendance.filter((r) => r.dayStart === day).map((r) => [r.personId, r]));
  }, [attendance, generatedAt]);
  return { tree, today };
}
