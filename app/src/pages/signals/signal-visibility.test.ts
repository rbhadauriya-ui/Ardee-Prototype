import { describe, expect, it } from "vitest";
import { getRole } from "@/config/roles";
import { canSeeSignal } from "./signal-meta";

const sig = (category: "inventory" | "fuel", link?: string) => ({ category, link });

describe("who sees which signal", () => {
  it("Fleet Manager sees fuel store and workshop signals, not Inventory (operations) ones", () => {
    const fm = getRole("fleet-manager");
    expect(canSeeSignal(fm, sig("inventory", "/fuel-energy?tab=bunks"))).toBe(true);
    expect(canSeeSignal(fm, sig("inventory", "/workshop"))).toBe(true);
    expect(canSeeSignal(fm, sig("inventory", "/inventory"))).toBe(false);
  });

  it("HR / Operations sees Inventory signals but not fuel store or workshop ones", () => {
    const hr = getRole("hr-ops");
    expect(canSeeSignal(hr, sig("inventory", "/inventory"))).toBe(true);
    expect(canSeeSignal(hr, sig("inventory", "/workshop"))).toBe(false);
    expect(canSeeSignal(hr, sig("inventory", "/fuel-energy?tab=bunks"))).toBe(false);
    expect(canSeeSignal(hr, sig("fuel", "/fuel-energy"))).toBe(false);
  });

  it("Management sees all of them; Security none of the inventory ones", () => {
    for (const link of ["/inventory", "/workshop", "/fuel-energy?tab=bunks"]) {
      expect(canSeeSignal(getRole("management"), sig("inventory", link))).toBe(true);
      expect(canSeeSignal(getRole("security"), sig("inventory", link))).toBe(false);
    }
  });
});
