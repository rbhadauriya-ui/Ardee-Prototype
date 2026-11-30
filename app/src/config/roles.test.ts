import { describe, expect, it } from "vitest";
import { NAV_ITEMS, pageForPath } from "./nav";
import { ROLES, canAccess, effectiveSite, getRole, siteAfterRoleChange } from "./roles";
import { SITES } from "./sites";

describe("navigation", () => {
  it("has the doc's 12 items in the doc's order, plus Inventory before Reports", () => {
    expect(NAV_ITEMS.map((n) => n.label)).toEqual([
      "Overview",
      "Live Map",
      "Vehicles",
      "Drivers",
      "Trips",
      "Hubs",
      "Attendance",
      "Signals",
      "Fuel & Energy",
      "Weighbridge",
      "Inventory",
      "Reports",
      "Configuration",
    ]);
  });

  it("maps paths, including detail paths, to their page", () => {
    expect(pageForPath("/vehicles")?.id).toBe("vehicles");
    expect(pageForPath("/vehicles/TS09UC5336")?.id).toBe("vehicles");
    expect(pageForPath("/")).toBeUndefined();
    expect(pageForPath("/vehiclesx")).toBeUndefined();
    expect(pageForPath("/inventory")?.id).toBe("inventory");
  });
});

describe("sites", () => {
  it("has the doc's 7 hubs and 3 weighbridges at Units 1, 2 and 5", () => {
    expect(SITES.map((s) => s.name)).toEqual([
      "Unit 1",
      "Unit 2",
      "Unit 3",
      "Unit 4",
      "Unit 5",
      "Unit 6",
      "Unit 7",
    ]);
    expect(SITES.filter((s) => s.weighbridge).map((s) => s.id)).toEqual(["unit-1", "unit-2", "unit-5"]);
  });
});

describe("roles", () => {
  it("every role can open its own landing page and the Overview", () => {
    for (const r of ROLES) {
      expect(canAccess(r.id, r.landing)).toBe(true);
      expect(canAccess(r.id, "overview")).toBe(true);
    }
  });

  it("management sees all 13 pages and every signal category", () => {
    expect(getRole("management").pages).toHaveLength(13);
    expect(getRole("management").signalCategories).toEqual(["fuel", "gps", "anpr", "attendance", "inventory"]);
  });

  it("security lands on Weighbridge and can't open fleet pages", () => {
    expect(getRole("security").landing).toBe("weighbridge");
    expect(canAccess("security", "vehicles")).toBe(false);
    expect(canAccess("security", "configuration")).toBe(false);
  });

  it("only management and the plant manager can open Configuration", () => {
    const allowed = ROLES.filter((r) => canAccess(r.id, "configuration")).map((r) => r.id);
    expect(allowed).toEqual(["management", "plant-manager"]);
  });

  it("Inventory is for management, the plant manager and HR / Operations", () => {
    const allowed = ROLES.filter((r) => canAccess(r.id, "inventory")).map((r) => r.id);
    expect(allowed).toEqual(["management", "plant-manager", "hr-ops"]);
  });

  it("the plant manager is locked to Unit 2 whatever site is picked", () => {
    expect(effectiveSite("plant-manager", "all")).toBe("unit-2");
    expect(effectiveSite("plant-manager", "unit-5")).toBe("unit-2");
    expect(effectiveSite("management", "unit-5")).toBe("unit-5");
  });

  it("switching roles pins a locked site and releases it on the way out", () => {
    expect(siteAfterRoleChange("unit-5", "management", "plant-manager")).toBe("unit-2");
    expect(siteAfterRoleChange("unit-2", "plant-manager", "management")).toBe("all");
    expect(siteAfterRoleChange("unit-5", "management", "fleet-manager")).toBe("unit-5");
  });
});
