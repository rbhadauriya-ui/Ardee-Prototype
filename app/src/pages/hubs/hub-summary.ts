import { useMemo } from "react";
import { startOfDay } from "date-fns";
import { SITES, type Site, type SiteId } from "@/config/sites";
import { isRostered } from "@/data/attendance";
import type { AttendanceRecord, Device, LiveStatus, Person, Vehicle } from "@/data/types";
import { useAttendance, useDevices, useGeneratedAt, usePeople, useVehicles } from "@/store/selectors";

/**
 * Hub status (doc 5.5). The requirements list all 7 hubs as active, and the
 * site master has no inactive flag, so every configured hub is active. An
 * offline attendance device does not make a hub inactive.
 */
export function hubActive(_site: Site): boolean {
  return true;
}

export interface HubSummary {
  site: Site;
  active: boolean;
  vehicles: Vehicle[];
  fitted: number;
  notFitted: number;
  vendor: number;
  byStatus: Record<LiveStatus, number>;
  people: Person[];
  employees: number;
  thirdParty: number;
  /** Today's attendance records at this hub. */
  today: AttendanceRecord[];
  rostered: number;
  checkedIn: number;
  checkedOut: number;
  yetToCheckIn: number;
  absent: number;
  pendingSync: number;
  attendanceDevice?: Device;
  anpr?: Device;
  weighbridge?: Device;
}

const STATUSES: readonly LiveStatus[] = ["moving", "stopped", "idle", "offline", "no_gps"];

export function emptyStatusCounts(): Record<LiveStatus, number> {
  return Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<LiveStatus, number>;
}

/** One summary per configured hub, from the shared hooks. */
export function useHubSummaries(): HubSummary[] {
  const vehicles = useVehicles();
  const people = usePeople();
  const attendance = useAttendance();
  const devices = useDevices();
  const generatedAt = useGeneratedAt();
  return useMemo(() => {
    const todayStart = startOfDay(generatedAt).getTime();
    const today = attendance.filter((r) => r.dayStart === todayStart);
    return SITES.map((site) => {
      const vs = vehicles.filter((v) => v.homeSiteId === site.id);
      const byStatus = emptyStatusCounts();
      for (const v of vs) byStatus[v.status]++;
      const ps = people.filter((p) => p.hubId === site.id);
      const t = today.filter((r) => r.hubId === site.id);
      const dev = (type: Device["type"]) => devices.find((d) => d.type === type && d.siteId === site.id);
      return {
        site,
        active: hubActive(site),
        vehicles: vs,
        fitted: vs.filter((v) => v.fitment === "fitted").length,
        notFitted: vs.filter((v) => v.fitment === "not_fitted").length,
        vendor: vs.filter((v) => v.ownership === "vendor").length,
        byStatus,
        people: ps,
        employees: ps.filter((p) => p.category === "employee").length,
        thirdParty: ps.filter((p) => p.category === "third_party").length,
        today: t,
        rostered: t.filter(isRostered).length,
        checkedIn: t.filter((r) => r.status === "checked_in").length,
        checkedOut: t.filter((r) => r.status === "checked_out").length,
        yetToCheckIn: t.filter((r) => r.status === "yet_to_check_in").length,
        absent: t.filter((r) => r.status === "absent").length,
        pendingSync: t.filter((r) => r.pendingSync).length,
        attendanceDevice: dev("attendance"),
        anpr: dev("anpr_camera"),
        weighbridge: dev("weighbridge"),
      };
    });
  }, [vehicles, people, attendance, devices, generatedAt]);
}

export function useHubSummary(id: SiteId): HubSummary | undefined {
  return useHubSummaries().find((h) => h.site.id === id);
}

export const LIVE_STATUS_LABEL: Record<LiveStatus, string> = {
  moving: "Moving",
  stopped: "Stopped",
  idle: "Idle",
  offline: "Offline",
  no_gps: "No GPS",
};
