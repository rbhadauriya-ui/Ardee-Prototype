import { useMemo } from "react";
import { startOfDay } from "date-fns";
import type { SiteFilter } from "@/config/sites";
import type { AttendanceRecord } from "@/data/types";
import { useAttendance, useGeneratedAt, usePeople } from "@/store/selectors";
import { buildOrgTree, siteTree, visibleTree, type OrgTree } from "./org-tree";
import { useViewingAs } from "./viewing-as";

export interface PeopleOrg {
  /** Everyone, head office included (for finding people and the viewer). */
  full: OrgTree;
  /** What the current viewer may see ("Viewing as"), any site. */
  visible: OrgTree;
  /** `visible`, limited to the site given (head office stays). */
  tree: OrgTree;
  /** Each person's attendance record for today. */
  today: Map<string, AttendanceRecord>;
  viewerId: string;
  setViewer: (id: string) => void;
  canSeeAll: boolean;
  /** Whom this role may view as (undefined: anyone). */
  allowed?: Set<string>;
}

/**
 * The reporting tree as the current viewer sees it, and today's attendance.
 * With a site given, the tree holds only that site's people (plus head
 * office), so a site-locked role (Plant Manager) sees just their hub,
 * matching the tiles.
 */
export function usePeopleOrg(site: SiteFilter = "all"): PeopleOrg {
  const people = usePeople();
  const attendance = useAttendance();
  const generatedAt = useGeneratedAt();
  const full = useMemo(() => buildOrgTree(people), [people]);
  const { viewerId, setViewer, canSeeAll, allowed } = useViewingAs(full);
  const visible = useMemo(() => visibleTree(full, viewerId), [full, viewerId]);
  const tree = useMemo(() => siteTree(visible, site), [visible, site]);
  const today = useMemo(() => {
    const day = startOfDay(generatedAt).getTime();
    return new Map(attendance.filter((r) => r.dayStart === day).map((r) => [r.personId, r]));
  }, [attendance, generatedAt]);
  return { full, visible, tree, today, viewerId, setViewer, canSeeAll, allowed };
}
