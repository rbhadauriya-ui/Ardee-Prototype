import type { RoleId } from "@/config/roles";
import { useUi } from "@/store/ui";

/** Roles that see Workshop Stores (top-bar button). Plant Manager sees Unit 2 only, through the site lock. */
export const WORKSHOP_ROLES: readonly RoleId[] = ["management", "plant-manager", "fleet-manager"];

export function canOpenWorkshop(role: RoleId): boolean {
  return WORKSHOP_ROLES.includes(role);
}

/**
 * Receive / issue / adjust stock, edit a catalogue and the fuel stores'
 * settings (Workshop Stores, Inventory and Bunk stock): Management only.
 */
export function useCanEditInventory(): boolean {
  return useUi((s) => s.role) === "management";
}
