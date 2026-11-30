import { Package } from "lucide-react";
import { getNavItem } from "@/config/nav";
import { useFilters } from "@/store/filters";
import { StockBookProvider } from "@/pages/workshop/stock-book";
import { StockTab } from "@/pages/workshop/stock-tab";

/**
 * Inventory (side menu): plant and site supplies at the hubs, issued to
 * departments. Same stock screens as Workshop Stores, on the operations book.
 */
export function InventoryPage() {
  const { siteText, rangeText, role } = useFilters();
  const item = getNavItem("inventory");
  return (
    <>
      <div className="flex flex-wrap items-start gap-4 border-b px-6 py-4">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Package className="size-5" aria-hidden /> {item.label}
          </h1>
          <p className="text-muted-foreground text-sm">{item.purpose}</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Ardee Engineering · {siteText} · {rangeText} · {role.label} view
          </p>
        </div>
      </div>
      <div className="p-6">
        <StockBookProvider kind="operations">
          <StockTab />
        </StockBookProvider>
      </div>
    </>
  );
}
