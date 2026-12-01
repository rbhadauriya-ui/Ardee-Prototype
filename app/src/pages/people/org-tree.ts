import { SITES, type SiteId } from "@/config/sites";
import type { Person } from "@/data/types";
import { DIRECTOR_OPS_ID, HEAD_OFFICE, isHeadOffice, MD_ID } from "./head-office";

/*
 * Reporting tree for the demo. The sample data has no "reports to" field, so
 * the lines are derived from fields people already have (hub, category,
 * department, role, company), the same way every time:
 *
 *   Managing Director (head office)
 *   ├ Director – Operations
 *   │ └ Hub in-charge (the most senior employee at the hub, by role)
 *   │   ├ Department group (Production, Quality, Stores, …)
 *   │   │ └ lead (the most senior employee in it) ─ the rest of the department
 *   │   │   (the in-charge's own department lists its members straight under the group)
 *   │   ├ Logistics: Ardee drivers based at the hub
 *   │   └ Security / Housekeeping / Labour / Vendor transport: third-party staff
 *   └ Head – HR & Admin, Head – Logistics & Fleet, Head – Finance & Stores,
 *     Head – Quality & Safety
 *
 * Head-office people are sample people kept outside the dataset (see
 * head-office.ts). Shown as "derived for the demo": it is not real org data.
 */

export type OrgNodeKind = "person" | "group";

export interface OrgNode {
  id: string;
  kind: OrgNodeKind;
  label: string;
  sub: string;
  person?: Person;
  /** The hub, for hub people and department groups; unset for head office. */
  hubId?: SiteId;
  /** Head-office person. */
  office?: "HO";
  /** Set on a hub in-charge: the hub they run. */
  inChargeOf?: SiteId;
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
const byId = (a: Person, b: Person) => a.id.localeCompare(b.id);

function personNode(p: Person, sub?: string): OrgNode {
  const office = isHeadOffice(p.id);
  return { id: p.id, kind: "person", label: p.name, sub: sub ?? p.role, person: p, hubId: office ? undefined : p.hubId, office: office ? "HO" : undefined, children: [], total: 0 };
}

function groupNode(id: string, label: string, sub: string, hubId: SiteId, children: OrgNode[]): OrgNode {
  return { id, kind: "group", label, sub, hubId, children, total: 0 };
}

const people$ = (n: number) => (n === 1 ? "1 person" : `${n} people`);

function finish(n: OrgNode, parent?: OrgNode): number {
  n.parent = parent;
  let total = 0;
  for (const c of n.children) total += finish(c, n) + (c.kind === "person" ? 1 : 0);
  n.total = total;
  return total;
}

function indexPeople(root: OrgNode): Map<string, OrgNode> {
  const byPerson = new Map<string, OrgNode>();
  const walk = (n: OrgNode) => {
    if (n.person) byPerson.set(n.person.id, n);
    n.children.forEach(walk);
  };
  walk(root);
  return byPerson;
}

export interface OrgTree {
  /** The Managing Director. */
  root: OrgNode;
  /** Node of each person, by person id (head office included). */
  byPerson: Map<string, OrgNode>;
}

/** The hub in-charge and their department groups. */
function hubBranch(siteId: SiteId, siteName: string, here: Person[]): OrgNode {
  const staff = here.filter((p) => p.category === "employee" && !p.isDriver).sort(bySeniority);
  const drivers = here.filter((p) => p.category === "employee" && p.isDriver).sort(bySeniority);
  const thirdParty = here.filter((p) => p.category === "third_party").sort(byId);

  // The in-charge: the most senior employee; a hub with only drivers falls back to a driver.
  const headPerson = staff[0] ?? drivers[0] ?? thirdParty[0];
  const head = personNode(headPerson, `${headPerson.role} · ${siteName} in-charge`);
  head.inChargeOf = siteId;
  const others = (list: Person[]) => list.filter((p) => p !== headPerson);

  // Employee departments: lead = most senior; the rest report to the lead.
  // The in-charge's own department lists its members directly under the group.
  const departments = new Map<string, Person[]>();
  for (const p of others(staff)) departments.set(p.department, [...(departments.get(p.department) ?? []), p]);
  for (const [dept, members] of [...departments.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sub = `${siteName} · ${people$(members.length)}`;
    const id = `${siteId}:dept:${dept}`;
    if (headPerson.department === dept) {
      head.children.push(groupNode(id, dept, sub, siteId, members.map((m) => personNode(m, `${m.role} · ${dept}`))));
      continue;
    }
    const [lead, ...rest] = members;
    const leadNode = personNode(lead, `${lead.role} · ${dept} lead`);
    leadNode.children = rest.map((m) => personNode(m, `${m.role} · ${dept}`));
    head.children.push(groupNode(id, dept, sub, siteId, [leadNode]));
  }

  // Ardee drivers: Logistics.
  const fleet = others(drivers);
  if (fleet.length) head.children.push(groupNode(`${siteId}:dept:Logistics`, "Logistics", `${siteName} · Ardee drivers · ${people$(fleet.length)}`, siteId, fleet.map((p) => personNode(p, "Driver · Logistics"))));

  // Third-party staff: one group per department, company on each card.
  const tpDepts = new Map<string, Person[]>();
  for (const p of others(thirdParty)) tpDepts.set(p.department, [...(tpDepts.get(p.department) ?? []), p]);
  for (const [dept, members] of [...tpDepts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    head.children.push(groupNode(`${siteId}:tp:${dept}`, dept, `${siteName} · third party · ${people$(members.length)}`, siteId, members.map((p) => personNode(p, `${p.role} · ${p.company}`))));
  }
  return head;
}

export function buildOrgTree(people: readonly Person[]): OrgTree {
  const office = new Map(HEAD_OFFICE.map((p) => [p.id, personNode(p)]));
  const root = office.get(MD_ID)!;
  const ops = office.get(DIRECTOR_OPS_ID)!;
  root.sub = "Managing Director · Ardee Engineering";
  root.children = [ops, ...[...office.values()].filter((n) => n !== root && n !== ops)];

  for (const site of SITES) {
    const here = people.filter((p) => p.hubId === site.id && !isHeadOffice(p.id));
    if (here.length) ops.children.push(hubBranch(site.id, site.name, here));
  }

  finish(root);
  return { root, byPerson: indexPeople(root) };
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

/** Hub in-charges in the tree (or in a pruned copy of it). */
export function hubInCharges(tree: OrgTree): OrgNode[] {
  return [...tree.byPerson.values()].filter((n) => n.inChargeOf);
}

/**
 * A copy of the tree with only the nodes `keep` accepts, plus every node
 * above them. Totals, parents and byPerson are recomputed.
 */
export function pruneTree(tree: OrgTree, keep: (n: OrgNode) => boolean): OrgTree {
  const copy = (n: OrgNode): OrgNode | undefined => {
    const children = n.children.map(copy).filter((c): c is OrgNode => c !== undefined);
    if (n !== tree.root && children.length === 0 && !keep(n)) return undefined;
    return { ...n, children, total: 0, parent: undefined };
  };
  const root = copy(tree.root)!;
  finish(root);
  return { root, byPerson: indexPeople(root) };
}

/**
 * What a viewer may see: their managers up to the top, themselves and their
 * whole team below. No siblings or other branches. "all" (or no viewer, or
 * one not in the tree) is the whole tree.
 */
export function visibleTree(tree: OrgTree, viewerId: string | undefined): OrgTree {
  const viewer = viewerId && viewerId !== "all" ? tree.byPerson.get(viewerId) : undefined;
  if (!viewer) return tree;
  const shown = new Set<OrgNode>();
  const below = (n: OrgNode) => (shown.add(n), n.children.forEach(below));
  below(viewer);
  return pruneTree(tree, (n) => shown.has(n));
}

/** Only one hub's people (head office stays). */
export function siteTree(tree: OrgTree, site: SiteId | "all"): OrgTree {
  if (site === "all") return tree;
  return pruneTree(tree, (n) => n.kind === "person" && (n.office === "HO" || n.hubId === site));
}
