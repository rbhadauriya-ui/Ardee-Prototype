import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { ExternalLink, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { getSite } from "@/config/sites";
import type { AttendanceRecord } from "@/data/types";
import { cn } from "@/lib/utils";
import { pathTo, type OrgNode, type OrgTree } from "./org-tree";
import { PersonPopupCard } from "./person-details";
import { presenceOf, useProfileFields } from "./profile-fields";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const DOT: Record<string, string> = {
  success: "bg-status-success",
  info: "bg-status-info",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
  neutral: "bg-status-neutral",
  high: "bg-status-high",
};

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  on: boolean;
}

/**
 * The reporting tree as columns, one per level (like an HR "Employee tree"):
 * the chain from the Managing Director down to the selected person, each level listing
 * the people at that level, and the selected person's reports on the right.
 * Lines join each parent to all its children; the selected branch is
 * highlighted. Click anyone to select them (and open their branch).
 */
export function HierarchyColumns({
  tree,
  today,
  focusId,
  onSelect,
  markFocus = true,
}: {
  tree: OrgTree;
  today: ReadonlyMap<string, AttendanceRecord>;
  /** Person to start at (and to come back to); the top of the tree if none. */
  focusId?: string;
  onSelect?: (node: OrgNode) => void;
  /** Tag the focused person "(this profile)" (profile pages only). */
  markFocus?: boolean;
}) {
  const focus = focusId ? tree.byPerson.get(focusId) : undefined;
  const initial = useMemo(() => (focus ? pathTo(focus) : [tree.root]), [focus, tree]);
  const [path, setPath] = useState<OrgNode[]>(initial);
  const [lastKey, setLastKey] = useState(`${focusId}|${tree.root.total}`);
  const key = `${focusId}|${tree.root.total}`;
  if (lastKey !== key) {
    // Focus changed, or people were added / deleted: start again from the focus.
    setLastKey(key);
    setPath(initial);
  }
  const showPresence = useProfileFields((s) => s.fields.presence);

  // Column i lists the children of path[i - 1]; column 0 is the top (the Managing Director).
  const columns: { items: OrgNode[]; selected?: OrgNode }[] = path.map((n, i) => ({ items: i === 0 ? [tree.root] : path[i - 1].children, selected: n }));
  const last = path[path.length - 1];
  if (last.children.length) columns.push({ items: last.children });

  const select = (level: number, n: OrgNode) => {
    setPath([...path.slice(0, level), n]);
    onSelect?.(n);
  };
  const explored = focus && last.id !== focus.id;

  // Connector lines, measured from the rendered cards.
  const wrap = useRef<HTMLDivElement>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const measure = useCallback(() => {
    const root = wrap.current;
    if (!root) return;
    const base = root.getBoundingClientRect();
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left - base.left, right: r.right - base.left, cy: r.top - base.top + r.height / 2 };
    };
    const segs: Segment[] = [];
    const cols = [...root.querySelectorAll<HTMLElement>("[data-col]")];
    for (let c = 1; c < cols.length; c++) {
      const parentEl = cols[c - 1].querySelector("[data-selected=true] [data-anchor=out]");
      const kids = [...cols[c].querySelectorAll("[data-anchor=in]")];
      if (!parentEl || kids.length === 0) continue;
      const p = rect(parentEl);
      const ks = kids.map((k) => ({ ...rect(k), on: k.closest("[data-selected=true]") !== null }));
      const spineX = (p.right + ks[0].left) / 2;
      const top = Math.min(p.cy, ...ks.map((k) => k.cy));
      const bottom = Math.max(p.cy, ...ks.map((k) => k.cy));
      const chosen = ks.find((k) => k.on);
      segs.push({ x1: p.right, y1: p.cy, x2: spineX, y2: p.cy, on: true });
      segs.push({ x1: spineX, y1: top, x2: spineX, y2: bottom, on: false });
      if (chosen) segs.push({ x1: spineX, y1: p.cy, x2: spineX, y2: chosen.cy, on: true });
      for (const k of ks) segs.push({ x1: spineX, y1: k.cy, x2: k.left, y2: k.cy, on: k.on });
    }
    setSegments(segs);
    setSize({ w: root.scrollWidth, h: root.scrollHeight });
  }, []);
  useLayoutEffect(() => {
    measure();
  }, [measure, path, tree, showPresence]);
  useLayoutEffect(() => {
    const root = wrap.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div className="space-y-2">
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
        <span>Hover over anyone (or tap) to see their profile card; click to open their branch. The number is everyone below them.</span>
        {explored && focus && (
          <Button variant="outline" size="sm" className="h-7" onClick={() => (setPath(initial), onSelect?.(focus))}>
            Back to {focus.label}
          </Button>
        )}
      </div>
      <div className="overflow-x-auto pb-2">
        <div ref={wrap} className="relative flex min-w-max items-start gap-12">
          <svg className="pointer-events-none absolute top-0 left-0" width={size.w} height={size.h} aria-hidden>
            {segments
              .filter((s) => !s.on)
              .map((s, i) => (
                <line key={`off${i}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="var(--border)" strokeWidth={1.5} />
              ))}
            {segments
              .filter((s) => s.on)
              .map((s, i) => (
                <line key={`on${i}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="var(--primary)" strokeWidth={2} />
              ))}
          </svg>
          {columns.map((col, level) => (
            <div key={level} data-col={level} className="relative flex w-[300px] flex-col gap-3">
              {col.items.map((n) => (
                <NodeCard
                  key={n.id}
                  node={n}
                  selected={col.selected?.id === n.id}
                  focus={markFocus && Boolean(focusId) && n.person?.id === focusId}
                  today={n.person ? today.get(n.person.id) : undefined}
                  showPresence={showPresence}
                  onSelect={() => select(level, n)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        Reporting lines are derived for the demo (the sample data has no reporting field). Head office is at the top: the Managing Director, with the Director – Operations and four department heads reporting to them (sample people, not counted in headcount or attendance). Each hub's in-charge, its most senior employee by role, reports to the Director – Operations. Under the in-charge, people are grouped by department: each department's most senior employee leads it and the rest report to them (the in-charge's own department reports to the in-charge directly); Ardee drivers sit under Logistics; third-party staff sit under their department (Security, Housekeeping, Labour, Vendor transport), with their company on each card. You see the reporting line of the person you are viewing as.
      </p>
    </div>
  );
}

function NodeCard({
  node,
  selected,
  focus,
  today,
  showPresence,
  onSelect,
}: {
  node: OrgNode;
  selected: boolean;
  focus: boolean;
  today?: AttendanceRecord;
  showPresence: boolean;
  onSelect: () => void;
}) {
  // Head office has no hub attendance device: no presence dot.
  const presence = node.person && node.office !== "HO" ? presenceOf(today) : undefined;
  // Profile popup: opens on hover (after a short delay) or on tap / click,
  // stays open while the pointer is on the card or the popup.
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const clear = () => window.clearTimeout(timer.current);
  const openSoon = () => (clear(), (timer.current = window.setTimeout(() => setOpen(true), 350)));
  const closeSoon = () => (clear(), (timer.current = window.setTimeout(() => setOpen(false), 200)));
  useEffect(() => clear, []);
  // A click on the card itself is not "outside": without this the hover-opened
  // popup is dismissed on pointer-down and the click can't keep it open.
  const anchor = useRef<HTMLDivElement>(null);
  const keepIfOnCard = (e: { target: EventTarget | null; preventDefault: () => void }) => {
    if (e.target instanceof Node && anchor.current?.contains(e.target)) e.preventDefault();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={anchor} className="flex items-center gap-2" data-selected={selected}>
          <button
            type="button"
            onMouseEnter={openSoon}
            onMouseLeave={closeSoon}
            onFocus={openSoon}
            onBlur={closeSoon}
            onClick={() => {
              clear();
              setOpen(true);
              onSelect();
            }}
            aria-pressed={selected}
            data-anchor="in"
            className={cn(
              "bg-card hover:border-ring/60 relative flex min-w-0 flex-1 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors",
              selected && "border-ring ring-ring/30 ring-2",
              focus && "bg-accent",
            )}
          >
            <span className="relative shrink-0">
              <Avatar node={node} />
              {presence && showPresence && (
                <span className={cn("ring-card absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2", DOT[presence.tone])} title={presence.label} aria-label={presence.label} />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {node.label}
                {focus && <span className="text-status-info ml-1 text-xs font-medium">(this profile)</span>}
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {node.sub}
                {node.kind === "person" && (node.office === "HO" ? " · Head office" : node.hubId && ` · ${getSite(node.hubId).name}`)}
              </span>
              {presence && showPresence && <span className="text-muted-foreground block truncate text-[11px]">{presence.label}</span>}
            </span>
            {node.person && (
              <Link
                to={`/people/${node.person.id}`}
                onClick={(e) => e.stopPropagation()}
                className="text-muted-foreground hover:text-foreground shrink-0"
                aria-label={`Open ${node.label}'s profile`}
                title="Open profile"
              >
                <ExternalLink className="size-3.5" />
              </Link>
            )}
          </button>
          <span
            data-anchor="out"
            className={cn("w-9 shrink-0 rounded border text-center text-xs tabular-nums", node.total ? (selected ? "bg-primary text-primary-foreground border-primary" : "bg-card") : "invisible")}
          >
            {node.total || 0}
          </span>
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={12}
        className="w-80"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={keepIfOnCard}
        onMouseEnter={clear}
        onMouseLeave={closeSoon}
        data-testid="profile-popup"
      >
        {node.person ? (
          <PersonPopupCard person={node.person} node={node} today={today} />
        ) : (
          <div className="space-y-1 text-sm">
            <div className="font-bold">{node.label}</div>
            <div className="text-muted-foreground">{node.sub}</div>
            <div>{node.total === 1 ? "1 person below" : `${node.total} people below`}</div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Avatar({ node }: { node: OrgNode }) {
  if (node.office === "HO")
    return (
      <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-full text-xs font-bold" title="Head office">
        {initials(node.label)}
      </span>
    );
  if (node.kind === "group")
    return (
      <span className="bg-muted text-muted-foreground flex size-9 items-center justify-center rounded-full">
        <Users className="size-4" aria-hidden />
      </span>
    );
  const tp = node.person?.category === "third_party";
  return (
    <span className={cn("flex size-9 items-center justify-center rounded-full text-xs font-bold", tp ? "bg-status-warning-soft text-[oklch(0.45_0.1_80)]" : "bg-status-info-soft text-status-info")}>
      {initials(node.label)}
    </span>
  );
}
