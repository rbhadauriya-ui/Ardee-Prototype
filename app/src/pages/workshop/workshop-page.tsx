import { Wrench } from "lucide-react";
import { useFilters } from "@/store/filters";
import { StockBookProvider } from "./stock-book";
import { StockTab } from "./stock-tab";

/**
 * Workshop Stores: vehicle spares at the hubs. Opened from the top bar (not one
 * of the side-menu items), for the roles in ./access.ts.
 */
export function WorkshopPage() {
  const { siteText, rangeText, role } = useFilters();
  return (
    <>
      <div className="flex flex-wrap items-start gap-4 border-b px-6 py-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Wrench className="size-5" aria-hidden /> Workshop Stores
          </h1>
          <p className="text-muted-foreground text-sm">Vehicle spares at the hubs: stock, issues to vehicles and the parts catalogue.</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Ardee Engineering · {siteText} · {rangeText} · {role.label} view
          </p>
        </div>
      </div>
      <div className="p-6">
        <StockBookProvider kind="maintenance">
          <StockTab />
        </StockBookProvider>
      </div>
    </>
  );
}
