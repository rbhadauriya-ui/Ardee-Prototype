import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { effectiveSite, getRole } from "@/config/roles";
import { siteLabel } from "@/config/sites";
import { rangeLabel, resolveRange } from "@/lib/date-range";
import { useUi } from "./ui";

/** Current time, refreshed every `intervalMs` so "today" ranges keep moving. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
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
  const custom =
    customFrom && customTo ? { from: new Date(customFrom), to: new Date(customTo) } : undefined;
  const range = resolveRange(datePreset, now, custom);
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
