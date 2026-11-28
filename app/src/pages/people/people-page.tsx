import { useMemo, useState } from "react";
import { Navigate, Route, Routes, useParams, useSearchParams } from "react-router";
import { Network } from "lucide-react";
import { SearchInput } from "@/components/common/filters";
import { StatCard } from "@/components/common/stat-card";
import { Button } from "@/components/ui/button";
import { getSite } from "@/config/sites";
import { useFilters } from "@/store/filters";
import { inSite, usePeople } from "@/store/selectors";
import { HierarchyColumns, initials } from "./hierarchy-columns";
import { FieldsButton } from "./person-details";
import { PersonProfilePage } from "./person-profile";
import { presenceOf } from "./profile-fields";
import { usePeopleOrg } from "./use-people-org";

/**
 * People: who reports to whom, for every role. Opened from the top bar (it is
 * not one of the requirements' 12 menu items). Each person has a profile at
 * /people/:personId.
 */
export function PeoplePage() {
  return (
    <Routes>
      <Route index element={<OrgChart />} />
      <Route path=":personId" element={<PersonProfilePage />} />
      <Route path="*" element={<Navigate to="/people" replace />} />
    </Routes>
  );
}

/** Old links (/attendance/people/:id) land here. */
export function LegacyProfileRedirect() {
  const { personId = "" } = useParams();
  return <Navigate to={`/people/${personId}`} replace />;
}

function OrgChart() {
  const { site, siteText, role } = useFilters();
  const { tree, today } = usePeopleOrg(site);
  const people = usePeople();
  const [params, setParams] = useSearchParams();
  const focusId = params.get("focus") ?? undefined;
  const [q, setQ] = useState("");

  // With one site picked, start at that hub's in-charge.
  const siteHead = site === "all" ? undefined : tree.root.children.find((n) => n.hubId === site);
  const start = focusId ?? siteHead?.person?.id;

  const inScope = people.filter((p) => inSite(p.hubId, site));
  const presentToday = inScope.filter((p) => presenceOf(today.get(p.id)).present).length;
  const matches = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return [];
    return inScope.filter((p) => p.name.toLowerCase().includes(n) || p.id.toLowerCase().includes(n) || p.role.toLowerCase().includes(n)).slice(0, 8);
  }, [q, inScope]);
  const goTo = (id: string) => {
    setParams({ focus: id }, { replace: true });
    setQ("");
  };

  return (
    <>
      <div className="flex flex-wrap items-start gap-4 border-b px-6 py-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Network className="size-5" aria-hidden /> People
          </h1>
          <p className="text-muted-foreground text-sm">Who reports to whom, who is in today, and each person's profile.</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Ardee Engineering · {siteText} · Today · {role.label} view
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <FieldsButton />
        </div>
      </div>

      <div className="space-y-4 p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="People" value={inScope.length} sub={`${inScope.filter((p) => p.category === "employee").length} employees · ${inScope.filter((p) => p.category === "third_party").length} third party`} />
          <StatCard label="Present today" value={presentToday} tone="success" sub="checked in or checked out" />
          <StatCard label="Not present" value={inScope.length - presentToday} sub="not in yet, absent, leave or off" />
          <StatCard label="Hub in-charges" value={site === "all" ? tree.root.children.length : siteHead ? 1 : 0} sub="most senior at each hub" />
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder="Find a person: name, ID or role" className="w-[320px]" />
          {focusId && (
            <Button variant="ghost" size="sm" onClick={() => setParams({}, { replace: true })}>
              Show from the top
            </Button>
          )}
          {matches.length > 0 && (
            <ul className="bg-popover absolute top-9 left-0 z-20 w-[320px] rounded-md border p-1 shadow-md">
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" className="hover:bg-accent flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm" onClick={() => goTo(p.id)}>
                    <span className="bg-status-info-soft text-status-info flex size-7 items-center justify-center rounded-full text-[10px] font-bold">{initials(p.name)}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {p.role} · {getSite(p.hubId).name}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <HierarchyColumns key={start ?? "top"} tree={tree} today={today} focusId={start} markFocus={false} />
      </div>
    </>
  );
}
