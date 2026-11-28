import { SITES, type SiteId } from "@/config/sites";
import type { Person } from "@/data/types";

/*
 * Reporting tree for the demo. The sample data has no "reports to" field, so
 * the lines are derived from fields people already have (hub, category,
 * department, role, company), the same way every time:
 *
 *   Ardee Engineering
 *   └ Hub in-charge (the most senior employee at the hub, by role)
 *     ├ Department lead (the most senior employee in that department)
 *     │ └ the rest of the department
 *     ├ Fleet drivers (Ardee drivers based at the hub)
 *     └ one group per contractor / transport vendor (third-party staff)
 *
 * Shown as "derived for the demo": it is not real org data.
 */

export type OrgNodeKind = "root" | "person" | "group";

export interface OrgNode {
  id: string;
  kind: OrgNodeKind;
  label: string;
  sub: string;
  person?: Person;
  hubId?: SiteId;
  children: OrgNode[];
  /** People below this node (all levels). */
  total: number;
  parent?: OrgNode;
}

/** Role seniority, most senior first. Roles not listed come after, drivers last. */
const ROLE_RANK = [
  "Site Admin",
  "Production Supervisor",
  "Fabrication Supervisor",
  "HR Executive",
  "QC Inspector",
  "Storekeeper",
  "NDT Technician",
  "Accounts Assistant",
  "Electrician",
  "Maintenance Fitter",
  "CNC Operator",
  "Machine Operator",
  "Welder",
  "Fitter",
  "Stores Assistant",
];

function rank(p: Person): number {
  if (p.isDriver) return 1000;
  const i = ROLE_RANK.indexOf(p.role);
  return i === -1 ? ROLE_RANK.length : i;
}

const bySeniority = (a: Person, b: Person) => rank(a) - rank(b) || a.id.localeCompare(b.id);

function personNode(p: Person, sub?: string): OrgNode {
  return { id: p.id, kind: "person", label: p.name, sub: sub ?? p.role, person: p, hubId: p.hubId, children: [], total: 0 };
}

function finish(n: OrgNode, parent?: OrgNode): number {
  n.parent = parent;
  let total = 0;
  for (const c of n.children) total += finish(c, n) + (c.kind === "person" ? 1 : 0);
  n.total = total;
  return total;
}

export interface OrgTree {
  root: OrgNode;
  /** Node of each person, by person id. */
  byPerson: Map<string, OrgNode>;
}

export function buildOrgTree(people: readonly Person[]): OrgTree {
  const root: OrgNode = { id: "root", kind: "root", label: "Ardee Engineering", sub: "Company · management not in the sample data", children: [], total: 0 };

  for (const site of SITES) {
    const here = people.filter((p) => p.hubId === site.id);
    if (here.length === 0) continue;
    const staff = here.filter((p) => p.category === "employee" && !p.isDriver).sort(bySeniority);
    const drivers = here.filter((p) => p.category === "employee" && p.isDriver).sort(bySeniority);
    const thirdParty = here.filter((p) => p.category === "third_party");

    // The hub in-charge: the most senior employee; a hub with only drivers falls back to a driver.
    const headPerson = staff[0] ?? drivers[0] ?? thirdParty[0];
    const head = personNode(headPerson, `${headPerson.role} · ${site.name} in-charge`);
    root.children.push(head);

    // Departments: lead = most senior in the department; the rest report to the lead.
    const departments = new Map<string, Person[]>();
    for (const p of staff) if (p !== headPerson) departments.set(p.department, [...(departments.get(p.department) ?? []), p]);
    for (const [dept, members] of [...departments.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const headInDept = headPerson.department === dept && headPerson.category === "employee" && !headPerson.isDriver;
      if (headInDept) {
        // The in-charge leads their own department too.
        for (const m of members) head.children.push(personNode(m, `${m.role} · ${dept}`));
        continue;
      }
      const [lead, ...rest] = members;
      const leadNode = personNode(lead, `${lead.role} · ${dept} lead`);
      leadNode.children = rest.map((m) => personNode(m, `${m.role} · ${dept}`));
      head.children.push(leadNode);
    }

    const fleet = drivers.filter((p) => p !== headPerson);
    if (fleet.length) {
      head.children.push({
        id: `${site.id}:fleet`,
        kind: "group",
        label: "Fleet drivers",
        sub: `Ardee drivers · ${site.name}`,
        hubId: site.id,
        children: fleet.map((p) => personNode(p, "Driver · Logistics")),
        total: 0,
      });
    }

    const companies = new Map<string, Person[]>();
    for (const p of thirdParty) if (p !== headPerson) companies.set(p.company, [...(companies.get(p.company) ?? []), p]);
    for (const [company, members] of [...companies.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      head.children.push({
        id: `${site.id}:tp:${company}`,
        kind: "group",
        label: company,
        sub: `Third party · ${members[0].department}`,
        hubId: site.id,
        children: members.sort((a, b) => a.id.localeCompare(b.id)).map((p) => personNode(p, `${p.role} · third party`)),
        total: 0,
      });
    }
  }

  finish(root);
  const byPerson = new Map<string, OrgNode>();
  const walk = (n: OrgNode) => {
    if (n.person) byPerson.set(n.person.id, n);
    n.children.forEach(walk);
  };
  walk(root);
  return { root, byPerson };
}

/** Root → … → node. */
export function pathTo(node: OrgNode): OrgNode[] {
  const out: OrgNode[] = [];
  for (let n: OrgNode | undefined = node; n; n = n.parent) out.unshift(n);
  return out;
}

/** The nearest person above (skipping group nodes), i.e. who they report to. */
export function managerOf(node: OrgNode): OrgNode | undefined {
  for (let n = node.parent; n; n = n.parent) if (n.kind === "person") return n;
  return undefined;
}
