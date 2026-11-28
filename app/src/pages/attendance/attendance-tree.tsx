import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { Pill } from "@/components/common/badges";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSite, type SiteId } from "@/config/sites";
import { isRostered } from "@/data/attendance";
import type { AttendanceRecord, AttendanceStatus, Person } from "@/data/types";
import { fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ATT_STATUS_LABEL, ATT_STATUS_TONE, CATEGORY_LABEL } from "./attendance-meta";

export interface TreeRow {
  rec: AttendanceRecord;
  person: Person;
}

interface Group {
  key: string;
  label: ReactNode;
  sub?: string;
  level: number;
  recs: AttendanceRecord[];
  children: Group[];
  /** Leaf groups list their people. */
  people?: { person: Person; recs: AttendanceRecord[] }[];
}

/**
 * The grouped "hierarchy" view, built only from Person fields:
 * Hub → Employees → Department → people, and Hub → Third party → Company → people.
 * Every count comes from the records passed in, so the totals add up to
 * whatever the caller's tiles count from the same records.
 */
export function AttendanceTree({
  rows,
  statuses,
  onPerson,
  onDeletePerson,
  showHubLevel = true,
  showTimes = false,
  footer,
}: {
  rows: readonly TreeRow[];
  /** Status columns to show, in order (Leave and Weekly off are always shown last). */
  statuses: readonly AttendanceStatus[];
  onPerson: (personId: string) => void;
  /** Shows a delete button on each person row. */
  onDeletePerson?: (person: Person) => void;
  /** Off for a single hub (Hubs detail). */
  showHubLevel?: boolean;
  /** Single-day view: show the person's check-in / check-out and status. */
  showTimes?: boolean;
  footer?: ReactNode;
}) {
  const groups = useMemo(() => buildTree(rows, showHubLevel), [rows, showHubLevel]);
  const allKeys = useMemo(() => collectKeys(groups), [groups]);
  // Collapsed group keys. Department / company groups start collapsed.
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null);
  const deepest = showHubLevel ? 2 : 1;
  const isCollapsed = (g: Group) => (collapsed ? collapsed.has(g.key) : g.level >= deepest);
  const toggle = (g: Group) => {
    const next = new Set(collapsed ?? allKeys.filter((k) => k.level >= deepest).map((k) => k.key));
    if (next.has(g.key)) next.delete(g.key);
    else next.add(g.key);
    setCollapsed(next);
  };
  const cols: readonly (AttendanceStatus | "off")[] = [...statuses.filter((s) => s !== "leave" && s !== "weekly_off"), "off"];
  const total = { recs: rows.map((r) => r.rec) };

  const countCells = (recs: readonly AttendanceRecord[], bold = false) => (
    <>
      <TableCell className={cn("py-1.5 text-right tabular-nums", bold && "font-semibold")}>{recs.filter(isRostered).length}</TableCell>
      {cols.map((s) => {
        const n = s === "off" ? recs.filter((r) => !isRostered(r)).length : recs.filter((r) => r.status === s).length;
        return (
          <TableCell key={s} className={cn("py-1.5 text-right tabular-nums", bold && "font-semibold", n === 0 && "text-muted-foreground")}>
            {n}
          </TableCell>
        );
      })}
    </>
  );

  const renderGroup = (g: Group): ReactNode[] => {
    const open = !isCollapsed(g);
    const out: ReactNode[] = [
      <TableRow key={g.key} className={cn("cursor-pointer", g.level === 0 && "bg-muted/30")} onClick={() => toggle(g)}>
        <TableCell className="py-1.5">
          <div className="flex items-center gap-1" style={{ paddingLeft: g.level * 16 }}>
            <button type="button" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} className="text-muted-foreground" onClick={(e) => (e.stopPropagation(), toggle(g))}>
              {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            <span className={cn(g.level === 0 ? "font-semibold" : "font-medium")}>{g.label}</span>
            {g.sub && <span className="text-muted-foreground text-xs">· {g.sub}</span>}
          </div>
        </TableCell>
        {showTimes && <TableCell className="py-1.5" />}
        {countCells(g.recs, g.level === 0)}
      </TableRow>,
    ];
    if (!open) return out;
    for (const c of g.children) out.push(...renderGroup(c));
    for (const p of g.people ?? []) {
      const rec = p.recs[0];
      out.push(
        <TableRow key={`${g.key}/${p.person.id}`} className="cursor-pointer" onClick={() => onPerson(p.person.id)}>
          <TableCell className="py-1.5">
            <div style={{ paddingLeft: (g.level + 1) * 16 + 20 }}>
              <span className="font-medium">{p.person.name}</span>{" "}
              <span className="text-muted-foreground font-mono text-xs">{p.person.id}</span>
              <span className="text-muted-foreground text-xs"> · {p.person.role}</span>
              {onDeletePerson && (
                <button
                  type="button"
                  className="text-status-danger hover:bg-status-danger-soft ml-2 inline-flex rounded p-0.5 align-middle"
                  aria-label={`Delete ${p.person.name}`}
                  onClick={(e) => (e.stopPropagation(), onDeletePerson(p.person))}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              )}
            </div>
          </TableCell>
          {showTimes && (
            <TableCell className="py-1.5">
              {rec && (
                <div className="flex flex-wrap items-center gap-1 text-xs whitespace-nowrap">
                  <Pill tone={ATT_STATUS_TONE[rec.status]}>{ATT_STATUS_LABEL[rec.status]}</Pill>
                  {rec.pendingSync && <Pill tone="high">Pending sync</Pill>}
                  <span className="text-muted-foreground tabular-nums">
                    {rec.checkIn !== undefined ? fmtTime(rec.checkIn) : "–"} → {rec.checkOut !== undefined ? fmtTime(rec.checkOut) : "–"}
                  </span>
                </div>
              )}
            </TableCell>
          )}
          {countCells(p.recs)}
        </TableRow>,
      );
    }
    return out;
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setCollapsed(new Set())}>
          Expand all
        </Button>
        <Button variant="outline" size="sm" onClick={() => setCollapsed(new Set(allKeys.map((k) => k.key)))}>
          Collapse all
        </Button>
      </div>
      <div className="bg-card overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="text-xs">{showHubLevel ? "Hub / category / department or company / person" : "Category / department or company / person"}</TableHead>
              {showTimes && <TableHead className="text-xs">Status · in → out</TableHead>}
              <TableHead className="text-right text-xs">Rostered</TableHead>
              {cols.map((s) => (
                <TableHead key={s} className="text-right text-xs">
                  {s === "off" ? "Leave / weekly off" : ATT_STATUS_LABEL[s]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.length === 0 ? (
              <TableRow>
                <TableCell colSpan={cols.length + 2 + (showTimes ? 1 : 0)} className="text-muted-foreground py-10 text-center text-sm">
                  No attendance records for these filters.
                </TableCell>
              </TableRow>
            ) : (
              <>
                {groups.flatMap(renderGroup)}
                <TableRow className="bg-muted/50 hover:bg-muted/50 border-t-2">
                  <TableCell className="py-1.5 font-semibold">Total</TableCell>
                  {showTimes && <TableCell />}
                  {countCells(total.recs, true)}
                </TableRow>
              </>
            )}
          </TableBody>
        </Table>
      </div>
      {footer}
    </div>
  );
}

function buildTree(rows: readonly TreeRow[], withHub: boolean): Group[] {
  const byHub = new Map<SiteId, TreeRow[]>();
  for (const r of rows) {
    const list = byHub.get(r.rec.hubId);
    if (list) list.push(r);
    else byHub.set(r.rec.hubId, [r]);
  }
  const hubIds = [...byHub.keys()].sort();
  const categoryGroups = (prefix: string, list: TreeRow[], level: number): Group[] =>
    (["employee", "third_party"] as const)
      .map((cat): Group | null => {
        const inCat = list.filter((r) => r.person.category === cat);
        if (inCat.length === 0) return null;
        const byKey = new Map<string, TreeRow[]>();
        for (const r of inCat) {
          const k = cat === "employee" ? r.person.department : r.person.company;
          const l = byKey.get(k);
          if (l) l.push(r);
          else byKey.set(k, [r]);
        }
        const children: Group[] = [...byKey.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, l]) => ({
            key: `${prefix}/${cat}/${k}`,
            label: k,
            level: level + 1,
            recs: l.map((r) => r.rec),
            children: [],
            people: groupPeople(l),
          }));
        return {
          key: `${prefix}/${cat}`,
          label: cat === "employee" ? "Employees" : CATEGORY_LABEL[cat],
          sub: cat === "employee" ? "by department" : "by company",
          level,
          recs: inCat.map((r) => r.rec),
          children,
        };
      })
      .filter((g): g is Group => g !== null);

  if (!withHub) return categoryGroups("all", [...rows], 0);
  return hubIds.map((id) => {
    const list = byHub.get(id)!;
    const s = getSite(id);
    return { key: id, label: s.name, sub: s.location, level: 0, recs: list.map((r) => r.rec), children: categoryGroups(id, list, 1) };
  });
}

function groupPeople(list: readonly TreeRow[]): { person: Person; recs: AttendanceRecord[] }[] {
  const by = new Map<string, { person: Person; recs: AttendanceRecord[] }>();
  for (const r of list) {
    const e = by.get(r.person.id);
    if (e) e.recs.push(r.rec);
    else by.set(r.person.id, { person: r.person, recs: [r.rec] });
  }
  return [...by.values()].sort((a, b) => a.person.name.localeCompare(b.person.name));
}

function collectKeys(groups: readonly Group[]): { key: string; level: number }[] {
  return groups.flatMap((g) => [{ key: g.key, level: g.level }, ...collectKeys(g.children)]);
}
