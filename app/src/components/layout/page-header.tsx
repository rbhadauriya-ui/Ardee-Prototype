import type { ReactNode } from "react";
import { getNavItem, type PageId } from "@/config/nav";
import { useFilters } from "@/store/filters";

/**
 * Page title, the doc's purpose line, and the date/context line the
 * requirements ask for (doc section 4): tenant · site · range · role.
 */
export function PageHeader({ page, actions }: { page: PageId; actions?: ReactNode }) {
  const item = getNavItem(page);
  const { siteText, rangeText, role } = useFilters();
  return (
    <div className="flex flex-wrap items-start gap-4 border-b px-6 py-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight">{item.label}</h1>
        <p className="text-muted-foreground text-sm">{item.purpose}</p>
        <p className="text-muted-foreground mt-1 text-xs">
          Ardee Engineering · {siteText} · {rangeText} · {role.label} view
        </p>
      </div>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}
