import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { effectiveSite, getRole } from "@/config/roles";
import { siteLabel } from "@/config/sites";
import { rangeLabel, resolveRange } from "@/lib/date-range";
import { useClock } from "./clock";
import { useUi } from "./ui";

/** Current time from the shared clock (ticks every 30 s). */
export function useNow(): Date {
  const now = useClock((s) => s.now);
  return useMemo(() => new Date(now), [now]);
}

/**
 * The filters every page uses: the role, the site in force (a locked role's
 * site wins) and the resolved date range, plus labels for the context line.
 */
export function useFilters() {
  const { role, site, datePreset, customFrom, customTo } = useUi(
    useShallow((s) => ({
      role: s.role,
      site: s.site,
      datePreset: s.datePreset,
      customFrom: s.customFrom,
      customTo: s.customTo,
    })),
  );
  const now = useNow();
  const range = useMemo(() => {
    const custom = customFrom && customTo ? { from: new Date(customFrom), to: new Date(customTo) } : undefined;
    return resolveRange(datePreset, now, custom);
  }, [datePreset, now, customFrom, customTo]);
  const siteInForce = effectiveSite(role, site);
  return {
    now,
    role: getRole(role),
    site: siteInForce,
    siteText: siteLabel(siteInForce),
    datePreset,
    range,
    rangeText: rangeLabel(datePreset, range),
  };
}
