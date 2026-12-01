import { describe, expect, it } from "vitest";
import { buildMaster } from "@/data/master";
import type { Person } from "@/data/types";
import { HEAD_OFFICE, hubText, isHeadOffice } from "./head-office";
import { buildOrgTree, hubInCharges, managerOf, pathTo, siteTree, visibleTree, type OrgNode } from "./org-tree";
import { allowedViewers, defaultViewer, resolveViewer, WHOLE_ORG } from "./viewing-as";

const { people } = buildMaster();
const tree = buildOrgTree(people);
const everyone = people.length + HEAD_OFFICE.length;

const allNodes = (n: OrgNode): OrgNode[] => [n, ...n.children.flatMap(allNodes)];
const personsIn = (n: OrgNode) => allNodes(n).filter((x) => x.kind === "person");
const node = (id: string) => tree.byPerson.get(id)!;
const ops = node("HO-0002");
const inCharges = hubInCharges(tree);

const RANK = ["Site Admin", "Production Supervisor", "Fabrication Supervisor", "HR Executive", "QC Inspector", "Storekeeper", "NDT Technician", "Accounts Assistant", "Electrician", "Maintenance Fitter", "CNC Operator", "Machine Operator", "Welder", "Fitter", "Stores Assistant"];
const r = (p: Person) => (RANK.indexOf(p.role) === -1 ? RANK.length : RANK.indexOf(p.role));
const isStaff = (p: Person) => p.category === "employee" && !p.isDriver;

describe("head office", () => {
  it("has six sample people that are not in the dataset", () => {
    expect(HEAD_OFFICE.map((p) => p.id)).toEqual(["HO-0001", "HO-0002", "HO-0003", "HO-0004", "HO-0005", "HO-0006"]);
    for (const p of HEAD_OFFICE) {
      expect(p.category).toBe("employee");
      expect(isHeadOffice(p.id)).toBe(true);
      expect(hubText(p).name).toBe("Head office");
      expect(people.some((q) => q.name === p.name)).toBe(false);
    }
    expect(people.some((p) => isHeadOffice(p.id))).toBe(false);
    // The requirements' counts are untouched.
    expect(people).toHaveLength(115);
    expect(people.filter((p) => p.category === "employee")).toHaveLength(80);
    expect(people.filter((p) => p.category === "third_party")).toHaveLength(35);
  });
});

describe("reporting tree (head office → hub in-charge → department → people)", () => {
  it("has the Managing Director at the top, with the other five reporting to them", () => {
    expect(tree.root.id).toBe("HO-0001");
    expect(tree.root.person!.role).toBe("Managing Director");
    expect(tree.root.parent).toBeUndefined();
    expect(tree.root.children.map((n) => n.id)).toEqual(["HO-0002", "HO-0003", "HO-0004", "HO-0005", "HO-0006"]);
    for (const n of tree.root.children) {
      expect(n.office).toBe("HO");
      expect(managerOf(n)).toBe(tree.root);
    }
  });

  it("contains everyone (115 + 6 head office) exactly once", () => {
    const persons = personsIn(tree.root);
    expect(persons).toHaveLength(everyone);
    expect(new Set(persons.map((n) => n.person!.id)).size).toBe(everyone);
    expect(tree.byPerson.size).toBe(everyone);
  });

  it("counts everyone below each node", () => {
    expect(tree.root.total).toBe(everyone - 1);
    for (const n of allNodes(tree.root)) expect(n.total).toBe(personsIn(n).filter((x) => x !== n).length);
  });

  it("has one in-charge per hub, each reporting to the Director – Operations", () => {
    expect(inCharges).toHaveLength(7);
    expect(ops.children).toEqual(inCharges);
    for (const head of inCharges) {
      expect(head.parent).toBe(ops);
      expect(head.person!.hubId).toBe(head.inChargeOf);
    }
  });

  it("rule: the most senior employee at a hub (by role) is its in-charge", () => {
    for (const head of inCharges) {
      const staff = people.filter((p) => p.hubId === head.inChargeOf && isStaff(p));
      expect(staff.map((p) => p.id)).toContain(head.id);
      expect(r(head.person!)).toBe(Math.min(...staff.map(r)));
    }
    expect(inCharges.find((n) => n.inChargeOf === "unit-1")!.person!.role).toBe("Site Admin");
    expect(inCharges.find((n) => n.inChargeOf === "unit-2")!.person!.role).toBe("Production Supervisor");
  });

  it("puts only department groups under each in-charge", () => {
    for (const head of inCharges) {
      expect(head.children.length).toBeGreaterThan(0);
      for (const g of head.children) {
        expect(g.kind).toBe("group");
        expect(g.hubId).toBe(head.inChargeOf);
      }
    }
  });

  it("rule: each department's most senior employee leads it, and the rest report to them", () => {
    for (const head of inCharges) {
      const staff = people.filter((p) => p.hubId === head.inChargeOf && isStaff(p) && p.id !== head.id);
      for (const dept of new Set(staff.map((p) => p.department))) {
        const members = staff.filter((p) => p.department === dept);
        const group = head.children.find((g) => g.label === dept)!;
        expect(group).toBeDefined();
        if (dept === head.person!.department) {
          // The in-charge's own department: members sit straight under the group.
          expect(group.children.map((c) => c.id).sort()).toEqual(members.map((m) => m.id).sort());
          for (const m of members) expect(managerOf(node(m.id))).toBe(head);
          continue;
        }
        expect(group.children).toHaveLength(1);
        const lead = group.children[0].person!;
        expect(r(lead)).toBe(Math.min(...members.map(r)));
        expect(managerOf(node(lead.id))).toBe(head);
        for (const m of members) if (m !== lead) expect(managerOf(node(m.id))!.id).toBe(lead.id);
      }
    }
  });

  it("rule: Ardee drivers sit under Logistics", () => {
    for (const d of people.filter((p) => p.category === "employee" && p.isDriver)) {
      const n = node(d.id);
      if (n.inChargeOf) continue; // a hub with only drivers: one of them is in-charge
      expect(n.parent!.kind).toBe("group");
      expect(n.parent!.label).toBe("Logistics");
      expect(n.parent!.parent!.inChargeOf).toBe(d.hubId);
    }
  });

  it("rule: third-party staff sit under their department, company on the card", () => {
    for (const t of people.filter((p) => p.category === "third_party")) {
      const n = node(t.id);
      expect(n.parent!.kind).toBe("group");
      expect(n.parent!.label).toBe(t.department);
      expect(n.parent!.parent!.inChargeOf).toBe(t.hubId);
      expect(n.sub).toContain(t.company);
    }
  });

  it("no reporting line crosses hubs below head office", () => {
    for (const n of allNodes(tree.root)) {
      if (!n.person || n.office) continue;
      const m = managerOf(n)!;
      if (m.office) expect(n.inChargeOf).toBeDefined();
      else expect(m.person!.hubId).toBe(n.person.hubId);
    }
  });

  it("gives a path from the Managing Director to anyone", () => {
    const p = people[people.length - 1];
    const path = pathTo(node(p.id));
    expect(path[0]).toBe(tree.root);
    expect(path[1]).toBe(ops);
    expect(path[path.length - 1].person!.id).toBe(p.id);
  });

  it("is the same every time and follows added people", () => {
    expect(allNodes(buildOrgTree(people).root).map((n) => n.id)).toEqual(allNodes(tree.root).map((n) => n.id));
    const extra: Person = { ...people.find((p) => p.hubId === "unit-3" && isStaff(p))!, id: "EMP-0999", name: "New Person", role: "Welder" };
    const t2 = buildOrgTree([...people, extra]);
    expect(t2.byPerson.get("EMP-0999")).toBeDefined();
    expect(t2.root.total).toBe(everyone);
  });
});

describe("what a viewer sees", () => {
  // A QC inspector who reports to a department lead (not straight to the in-charge).
  const qc = [...tree.byPerson.values()].find((n) => n.person!.role === "QC Inspector" && managerOf(n) && !managerOf(n)!.inChargeOf && !managerOf(n)!.office)!;

  it("shows exactly the viewer's managers, the viewer and their reports", () => {
    expect(qc).toBeDefined();
    const lead = managerOf(qc)!;
    const head = managerOf(lead)!;
    expect(head.inChargeOf).toBeDefined();
    const v = visibleTree(tree, qc.id);
    const expected = new Set([lead.id, head.id, "HO-0002", "HO-0001", qc.id, ...personsIn(qc).map((n) => n.id)]);
    expect(new Set(v.byPerson.keys())).toEqual(expected);
    // No sibling departments, other hubs or other head-office heads.
    expect(v.byPerson.get(head.id)!.children).toHaveLength(1);
    expect(v.byPerson.get("HO-0002")!.children).toHaveLength(1);
    expect(v.root.children.map((n) => n.id)).toEqual(["HO-0002"]);
    // Totals and parents are recomputed; the full tree is untouched.
    expect(v.root.total).toBe(expected.size - 1);
    expect(managerOf(v.byPerson.get(qc.id)!)!.id).toBe(lead.id);
    expect(tree.byPerson.size).toBe(everyone);
  });

  it("shows a manager's whole team", () => {
    const head = inCharges.find((n) => n.inChargeOf === "unit-2")!;
    const v = visibleTree(tree, head.id);
    for (const n of personsIn(head)) expect(v.byPerson.has(n.id)).toBe(true);
    expect(v.byPerson.size).toBe(personsIn(head).length + 2);
  });

  it("shows the whole tree for the whole organisation", () => {
    expect(visibleTree(tree, undefined)).toBe(tree);
    expect(visibleTree(tree, WHOLE_ORG)).toBe(tree);
  });

  it("limits to one hub on top, keeping head office", () => {
    const s = siteTree(tree, "unit-2");
    for (const n of s.byPerson.values()) expect(n.office === "HO" || n.person!.hubId === "unit-2").toBe(true);
    expect(s.byPerson.size).toBe(people.filter((p) => p.hubId === "unit-2").length + HEAD_OFFICE.length);
  });

  it("starts each role at its default viewer", () => {
    expect(defaultViewer("management", tree)).toBe(WHOLE_ORG);
    expect(defaultViewer("plant-manager", tree)).toBe(inCharges.find((n) => n.inChargeOf === "unit-2")!.id);
    // HR and the fleet start from Director – Operations, so they see every hub's people.
    expect(defaultViewer("hr-ops", tree)).toBe("HO-0002");
    expect(defaultViewer("fleet-manager", tree)).toBe("HO-0002");
    const guard = node(defaultViewer("security", tree)).person!;
    expect([guard.hubId, guard.department, guard.category]).toEqual(["unit-2", "Security", "third_party"]);
  });

  it("offers the whole organisation to Management only", () => {
    expect(resolveViewer("management", WHOLE_ORG, tree)).toBe(WHOLE_ORG);
    expect(resolveViewer("hr-ops", WHOLE_ORG, tree)).toBe("HO-0002");
    expect(resolveViewer("hr-ops", "EMP-9999", tree)).toBe("HO-0002");
  });

  it("lets a non-Management role only narrow its view, never widen it", () => {
    // Management may view as anyone, the MD included.
    expect(allowedViewers("management", tree)).toBeUndefined();
    expect(resolveViewer("management", "HO-0001", tree)).toBe("HO-0001");
    // Security can't pick the MD, or a QC inspector in another branch: back to its own guard.
    const guardId = defaultViewer("security", tree);
    expect(resolveViewer("security", "HO-0001", tree)).toBe(guardId);
    expect(resolveViewer("security", qc.id, tree)).toBe(guardId);
    expect([...allowedViewers("security", tree)!]).toEqual([guardId]);
    // Plant Manager: only Unit 2 (its in-charge and everyone below), never another hub.
    const pm = allowedViewers("plant-manager", tree)!;
    expect(pm.has(defaultViewer("plant-manager", tree))).toBe(true);
    for (const id of pm) expect(node(id).person!.hubId).toBe("unit-2");
    const unit1 = people.find((p) => p.hubId === "unit-1")!;
    expect(resolveViewer("plant-manager", unit1.id, tree)).toBe(defaultViewer("plant-manager", tree));
    // HR can pick anyone at the hubs (below Director – Operations) but not the MD or other HO heads.
    expect(resolveViewer("hr-ops", qc.id, tree)).toBe(qc.id);
    expect(resolveViewer("hr-ops", "HO-0001", tree)).toBe("HO-0002");
    expect(resolveViewer("hr-ops", "HO-0003", tree)).toBe("HO-0002");
  });
});
