import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { RoleId } from "@/config/roles";
import { useFilters } from "@/store/filters";
import type { OrgTree } from "./org-tree";

/*
 * "Viewing as": whose reporting line the People page and profiles show. You
 * see the chosen person's managers up to the Managing Director, the person
 * and their whole team below. Management can also pick the whole
 * organisation (its default). Saved in this browser, one choice per role, so
 * switching role brings back that role's own choice.
 */

export const WHOLE_ORG = "all";

/** Roles that may see the whole organisation. */
export const WHOLE_ORG_ROLES: readonly RoleId[] = ["management"];

interface ViewingAsState {
  byRole: Partial<Record<RoleId, string>>;
  setViewer: (role: RoleId, viewerId: string) => void;
}

export const useViewingAsStore = create<ViewingAsState>()(
  persist(
    (set, get) => ({
      byRole: {},
      setViewer: (role, viewerId) => set({ byRole: { ...get().byRole, [role]: viewerId } }),
    }),
    {
      name: "ardee-prototype-viewing-as",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ byRole: s.byRole }),
    },
  ),
);

/** The default viewer for a role, found in the full (unpruned) tree. */
export function defaultViewer(role: RoleId, tree: OrgTree): string {
  const nodes = [...tree.byPerson.values()];
  switch (role) {
    case "management":
      return WHOLE_ORG;
    case "plant-manager":
      return nodes.find((n) => n.inChargeOf === "unit-2")?.id ?? WHOLE_ORG;
    // HR and the fleet look after people at every hub: they start from the head of the hubs.
    case "hr-ops":
    case "fleet-manager":
      return "HO-0002";
    case "security": {
      const guards = nodes.filter((n) => n.hubId === "unit-2" && n.person?.category === "third_party" && n.person.department === "Security");
      return guards.sort((a, b) => a.id.localeCompare(b.id))[0]?.id ?? WHOLE_ORG;
    }
  }
}

/**
 * Whom a role may view as. Management: anyone (undefined = no limit). Every
 * other role: its default person and anyone below them, so picking someone
 * can only narrow the view, never widen it (no picking the MD to see all).
 */
export function allowedViewers(role: RoleId, tree: OrgTree): Set<string> | undefined {
  if (WHOLE_ORG_ROLES.includes(role)) return undefined;
  const start = tree.byPerson.get(defaultViewer(role, tree));
  const out = new Set<string>();
  const walk = (n: NonNullable<typeof start>) => {
    if (n.kind === "person") out.add(n.id);
    n.children.forEach(walk);
  };
  if (start) walk(start);
  return out;
}

/** The viewer chosen for a role, if still valid and allowed, else the role's default. */
export function resolveViewer(role: RoleId, saved: string | undefined, tree: OrgTree): string {
  if (saved === WHOLE_ORG && WHOLE_ORG_ROLES.includes(role)) return WHOLE_ORG;
  const allowed = allowedViewers(role, tree);
  if (saved && saved !== WHOLE_ORG && tree.byPerson.has(saved) && (!allowed || allowed.has(saved))) return saved;
  return defaultViewer(role, tree);
}

/** The current role's viewer (person id or "all") and a setter. `tree` must be the full tree. */
export function useViewingAs(tree: OrgTree): { viewerId: string; setViewer: (id: string) => void; canSeeAll: boolean; allowed?: Set<string> } {
  const { role } = useFilters();
  const saved = useViewingAsStore((s) => s.byRole[role.id]);
  const setViewerFor = useViewingAsStore((s) => s.setViewer);
  return {
    viewerId: resolveViewer(role.id, saved, tree),
    setViewer: (id) => setViewerFor(role.id, id),
    canSeeAll: WHOLE_ORG_ROLES.includes(role.id),
    allowed: allowedViewers(role.id, tree),
  };
}
