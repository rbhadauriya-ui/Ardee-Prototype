import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_ROLE, getRole, siteAfterRoleChange, type RoleId } from "@/config/roles";
import type { SiteFilter } from "@/config/sites";
import type { DatePreset, QuickPreset } from "@/lib/date-range";

/**
 * Top-bar state: role, site filter and date range. Kept in localStorage so a
 * refresh during the demo doesn't reset the view. Every page reads the
 * filters through `useFilters()`, never from here directly.
 */
interface UiState {
  role: RoleId;
  site: SiteFilter;
  datePreset: DatePreset;
  /** ISO strings, set only by a custom range. */
  customFrom: string | null;
  customTo: string | null;
  setRole: (role: RoleId) => void;
  setSite: (site: SiteFilter) => void;
  setDatePreset: (preset: QuickPreset) => void;
  setCustomRange: (from: Date, to: Date) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      role: DEFAULT_ROLE,
      site: "all",
      datePreset: "today",
      customFrom: null,
      customTo: null,
      setRole: (role) => set({ role, site: siteAfterRoleChange(get().site, get().role, role) }),
      setSite: (site) => {
        if (getRole(get().role).lockedSite) return;
        set({ site });
      },
      setDatePreset: (datePreset) => set({ datePreset }),
      setCustomRange: (from, to) =>
        set({ datePreset: "custom", customFrom: from.toISOString(), customTo: to.toISOString() }),
    }),
    {
      name: "ardee-prototype-ui",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ role, site, datePreset, customFrom, customTo }) => ({
        role,
        site,
        datePreset,
        customFrom,
        customTo,
      }),
    },
  ),
);
