import { useMemo, useState } from "react";
import { ChevronDown, Eye, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { hubText } from "./head-office";
import type { OrgTree } from "./org-tree";
import { WHOLE_ORG } from "./viewing-as";

/**
 * "Viewing as <person>": a searchable person picker. The People page and
 * profiles then show only that person's reporting line. Management also
 * gets "Whole organisation".
 */
export function ViewingAsPicker({ full, viewerId, onChange, canSeeAll, allowed }: { full: OrgTree; viewerId: string; onChange: (id: string) => void; canSeeAll: boolean; allowed?: Set<string> }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const viewer = viewerId === WHOLE_ORG ? undefined : full.byPerson.get(viewerId);
  const label = viewer ? viewer.label : "Whole organisation";

  const options = useMemo(() => {
    const n = q.trim().toLowerCase();
    // Only people this role may view as (its own line and below).
    const all = [...full.byPerson.values()].filter((o) => !allowed || allowed.has(o.id));
    return n ? all.filter((o) => o.label.toLowerCase().includes(n) || o.id.toLowerCase().includes(n) || o.person!.role.toLowerCase().includes(n)) : all;
  }, [full, q, allowed]);
  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setQ("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-[280px]" aria-label={`Viewing as ${label}. Change`}>
          <Eye className="size-4" aria-hidden />
          <span className="text-muted-foreground">Viewing as</span>
          <span className="truncate font-semibold">{label}</span>
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2" data-testid="viewing-as">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person: name, ID or role" className="h-8 text-sm" aria-label="Find a person to view as" autoFocus />
        <p className="text-muted-foreground px-1 pt-2 pb-1 text-xs">You see this person's managers up to the top, them, and everyone under them.</p>
        <ul className="max-h-72 overflow-y-auto">
          {canSeeAll && !q.trim() && (
            <li>
              <button type="button" onClick={() => pick(WHOLE_ORG)} className={cn("hover:bg-accent flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm", !viewer && "bg-accent")}>
                <Globe className="text-muted-foreground size-4" aria-hidden />
                <span className="font-medium">Whole organisation</span>
              </button>
            </li>
          )}
          {options.map((o) => {
            const hub = hubText(o.person!);
            return (
              <li key={o.id}>
                <button type="button" onClick={() => pick(o.id)} className={cn("hover:bg-accent flex w-full flex-col rounded px-2 py-1.5 text-left text-sm", viewer?.id === o.id && "bg-accent")}>
                  <span className="truncate font-medium">{o.label}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {o.person!.role} · {hub.name}
                  </span>
                </button>
              </li>
            );
          })}
          {options.length === 0 && <li className="text-muted-foreground px-2 py-1.5 text-sm">No one matches.</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
