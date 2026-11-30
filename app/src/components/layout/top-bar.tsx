import { useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { subMonths } from "date-fns";
import type { DateRange as DayPickerRange } from "react-day-picker";
import { Building2, CalendarDays, Lock, MapPin, Network, UserRound, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getNavItem } from "@/config/nav";
import { ROLES, getRole, type RoleId } from "@/config/roles";
import { SITES, type SiteFilter } from "@/config/sites";
import { QUICK_PRESETS, historyStart } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { useFilters } from "@/store/filters";
import { canOpenWorkshop } from "@/pages/workshop/access";
import { useUi } from "@/store/ui";

/** Requirements doc 4.1: tenant, site filter, date selector and role selector. */
export function TopBar() {
  return (
    <header className="bg-card flex h-14 shrink-0 items-center gap-3 border-b px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Building2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <span className="truncate font-bold">Ardee Engineering</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <SiteSelect />
        <DateRangeButton />
        <WorkshopLink />
        <PeopleLink />
        <RoleSelect />
      </div>
    </header>
  );
}

/** Workshop Stores: vehicle spares at the hubs, for the roles that may see it. */
function WorkshopLink() {
  const role = useUi((s) => s.role);
  if (!canOpenWorkshop(role)) return null;
  return (
    <NavLink
      to="/workshop"
      className={({ isActive }) =>
        cn("hover:bg-accent inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm", isActive && "border-ring bg-accent font-medium")
      }
      title="Vehicle spares at the hubs and the parts catalogue"
    >
      <Wrench className="size-3.5" aria-hidden /> Workshop
    </NavLink>
  );
}

/** People: reporting tree and profiles, open to every role. */
function PeopleLink() {
  return (
    <NavLink
      to="/people"
      className={({ isActive }) =>
        cn("hover:bg-accent inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm", isActive && "border-ring bg-accent font-medium")
      }
      title="Who reports to whom, and each person's profile"
    >
      <Network className="size-3.5" aria-hidden /> People
    </NavLink>
  );
}

function SiteSelect() {
  const { role, site } = useFilters();
  const setSite = useUi((s) => s.setSite);
  const locked = Boolean(role.lockedSite);
  return (
    <Select value={site} onValueChange={(v) => setSite(v as SiteFilter)} disabled={locked}>
      <SelectTrigger
        className="h-8 w-[240px]"
        aria-label="Site"
        title={locked ? `Locked to this site for ${role.label}` : undefined}
      >
        <span className="flex min-w-0 items-center gap-2">
          {locked ? (
            <Lock className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <MapPin className="size-3.5 shrink-0" aria-hidden />
          )}
          <span className="truncate">
            <SelectValue />
          </span>
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Sites</SelectItem>
        {SITES.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name} · {s.location}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function DateRangeButton() {
  const { now, datePreset, range, rangeText } = useFilters();
  const setDatePreset = useUi((s) => s.setDatePreset);
  const setCustomRange = useUi((s) => s.setCustomRange);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DayPickerRange | undefined>();

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft({ from: range.from, to: range.to });
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="font-normal" aria-label="Date range">
          <CalendarDays className="size-4" aria-hidden />
          {rangeText}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <div className="flex">
          <div className="flex w-32 flex-col gap-0.5 border-r p-2">
            {QUICK_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={cn(
                  "hover:bg-accent rounded-md px-2 py-1.5 text-left text-sm",
                  datePreset === p.id && "bg-accent font-medium",
                )}
                onClick={() => {
                  setDatePreset(p.id);
                  setOpen(false);
                }}
              >
                {p.label}
              </button>
            ))}
            <div
              className={cn(
                "text-muted-foreground mt-1 rounded-md px-2 py-1.5 text-sm",
                datePreset === "custom" && "bg-accent text-foreground font-medium",
              )}
            >
              Custom →
            </div>
          </div>
          <div className="p-2">
            <Calendar
              mode="range"
              numberOfMonths={2}
              selected={draft}
              onSelect={setDraft}
              defaultMonth={subMonths(now, 1)}
              disabled={[{ before: historyStart(now) }, { after: now }]}
            />
            <div className="flex items-center gap-2 border-t px-3 pt-2">
              <span className="text-muted-foreground mr-auto text-xs">
                Sample data covers the last 90 days.
              </span>
              <Button
                size="sm"
                disabled={!draft?.from}
                onClick={() => {
                  if (!draft?.from) return;
                  setCustomRange(draft.from, draft.to ?? draft.from);
                  setOpen(false);
                }}
              >
                Apply
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RoleSelect() {
  const role = useUi((s) => s.role);
  const setRole = useUi((s) => s.setRole);
  const navigate = useNavigate();
  return (
    <Select
      value={role}
      onValueChange={(v) => {
        const next = v as RoleId;
        setRole(next);
        navigate(getNavItem(getRole(next).landing).path);
      }}
    >
      <SelectTrigger className="h-8 w-[230px]" aria-label="View as role">
        <span className="flex min-w-0 items-center gap-2">
          <UserRound className="size-3.5 shrink-0" aria-hidden />
          <span className="text-muted-foreground shrink-0">View as</span>
          <span className="truncate">
            <SelectValue />
          </span>
        </span>
      </SelectTrigger>
      <SelectContent align="end">
        {ROLES.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
