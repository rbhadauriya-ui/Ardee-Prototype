import { describe, expect, it } from "vitest";
import { buildMaster } from "@/data/master";
import type { Person } from "@/data/types";
import { buildOrgTree, managerOf, pathTo, type OrgNode } from "./org-tree";

const { people } = buildMaster();
const tree = buildOrgTree(people);

const allNodes = (n: OrgNode): OrgNode[] => [n, ...n.children.flatMap(allNodes)];

describe("reporting tree (derived from hub, department, role, company)", () => {
  it("contains every person exactly once", () => {
    const persons = allNodes(tree.root).filter((n) => n.kind === "person");
    expect(persons).toHaveLength(people.length);
    expect(new Set(persons.map((n) => n.person!.id)).size).toBe(people.length);
    expect(tree.byPerson.size).toBe(people.length);
  });

  it("counts everyone below each node", () => {
    expect(tree.root.total).toBe(people.length);
    for (const n of allNodes(tree.root)) {
      const below = allNodes(n).filter((x) => x !== n && x.kind === "person").length;
      expect(n.total).toBe(below);
    }
  });

  it("has one in-charge per hub, from that hub", () => {
    expect(tree.root.children).toHaveLength(7);
    for (const head of tree.root.children) {
      expect(head.kind).toBe("person");
      for (const n of allNodes(head)) if (n.person) expect(n.person.hubId).toBe(head.person!.hubId);
    }
  });

  it("makes the Site Admin the in-charge where there is one, else the most senior role", () => {
    const u1 = tree.root.children.find((n) => n.hubId === "unit-1")!;
    expect(u1.person!.role).toBe("Site Admin");
    const u2 = tree.root.children.find((n) => n.hubId === "unit-2")!;
    expect(u2.person!.role).toBe("Production Supervisor");
  });

  it("never puts a driver or third party above an employee of the same hub", () => {
    for (const head of tree.root.children) {
      const staff = people.filter((p) => p.hubId === head.hubId && p.category === "employee" && !p.isDriver);
      if (staff.length) expect(staff.map((p) => p.id)).toContain(head.person!.id);
    }
  });

  it("groups drivers and third-party staff under the in-charge", () => {
    const tp = people.find((p) => p.category === "third_party")!;
    const node = tree.byPerson.get(tp.id)!;
    expect(node.parent!.kind).toBe("group");
    expect(node.parent!.label).toBe(tp.company);
    expect(managerOf(node)!.parent!.kind).toBe("root");
  });

  // Each rule in the note shown under the tree.
  const RANK = ["Site Admin", "Production Supervisor", "Fabrication Supervisor", "HR Executive", "QC Inspector", "Storekeeper", "NDT Technician", "Accounts Assistant", "Electrician", "Maintenance Fitter", "CNC Operator", "Machine Operator", "Welder", "Fitter", "Stores Assistant"];
  const r = (p: Person) => (RANK.indexOf(p.role) === -1 ? RANK.length : RANK.indexOf(p.role));

  it("rule: the most senior employee at a hub (by role) is its in-charge", () => {
    for (const head of tree.root.children) {
      const staff = people.filter((p) => p.hubId === head.hubId && p.category === "employee" && !p.isDriver);
      const best = Math.min(...staff.map(r));
      expect(r(head.person!)).toBe(best);
      expect(head.parent).toBe(tree.root);
    }
  });

  it("rule: each department's most senior employee leads it, and the rest report to them", () => {
    for (const head of tree.root.children) {
      const staff = people.filter((p) => p.hubId === head.hubId && p.category === "employee" && !p.isDriver && p.id !== head.person!.id);
      for (const dept of new Set(staff.map((p) => p.department))) {
        const members = staff.filter((p) => p.department === dept);
        if (dept === head.person!.department) {
          // The in-charge leads their own department: its members report to them.
          for (const m of members) expect(managerOf(tree.byPerson.get(m.id)!)).toBe(head);
          continue;
        }
        const leads = members.filter((m) => tree.byPerson.get(m.id)!.parent === head);
        expect(leads).toHaveLength(1);
        expect(r(leads[0])).toBe(Math.min(...members.map(r)));
        for (const m of members) if (m !== leads[0]) expect(managerOf(tree.byPerson.get(m.id)!)!.person!.id).toBe(leads[0].id);
      }
    }
  });

  it("rule: Ardee drivers are grouped under the in-charge as Fleet drivers", () => {
    for (const d of people.filter((p) => p.category === "employee" && p.isDriver)) {
      const n = tree.byPerson.get(d.id)!;
      if (n.parent === tree.root) continue; // a hub with only drivers: one of them is in-charge
      expect(n.parent!.label).toBe("Fleet drivers");
      expect(n.parent!.parent!.parent).toBe(tree.root);
    }
  });

  it("rule: third-party staff are grouped by company under the in-charge", () => {
    for (const t of people.filter((p) => p.category === "third_party")) {
      const n = tree.byPerson.get(t.id)!;
      expect(n.parent!.kind).toBe("group");
      expect(n.parent!.label).toBe(t.company);
      expect(n.parent!.parent!.parent).toBe(tree.root);
    }
  });

  it("every line joins a person to someone at the same hub (no cross-hub lines)", () => {
    for (const n of allNodes(tree.root)) {
      if (!n.person) continue;
      const m = managerOf(n);
      if (m) expect(m.person!.hubId).toBe(n.person.hubId);
    }
  });

  it("gives a path from the company to anyone", () => {
    const p = people[people.length - 1];
    const path = pathTo(tree.byPerson.get(p.id)!);
    expect(path[0]).toBe(tree.root);
    expect(path[path.length - 1].person!.id).toBe(p.id);
  });

  it("is the same every time and follows added people", () => {
    expect(buildOrgTree(people).root.children.map((n) => n.id)).toEqual(tree.root.children.map((n) => n.id));
    const extra: Person = { ...people.find((p) => p.hubId === "unit-3" && p.category === "employee" && !p.isDriver)!, id: "EMP-0999", name: "New Person", role: "Welder" };
    const t2 = buildOrgTree([...people, extra]);
    expect(t2.byPerson.get("EMP-0999")).toBeDefined();
    expect(t2.root.total).toBe(people.length + 1);
  });
});
