import { useMemo } from "react";
import { Link } from "react-router";
import { Pill } from "@/components/common/badges";
import { getSite } from "@/config/sites";
import { bunkViews } from "@/data/inventory";
import { fmtL } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { useInventory } from "@/store/inventory";
import { SettingsForm } from "../fuel/bunk-stock/bunk-sheet";
import { BUNK_STATUS, storageLabel } from "../fuel/bunk-stock/bunk-shared";
import { useCanEditInventory } from "../workshop/access";
import { CatalogueEditor } from "../workshop/catalogue-editor";
import { StockBookProvider } from "../workshop/stock-book";

/**
 * Configuration → Stock & stores: fuel store settings (tank or barrels,
 * capacity, reorder level) and the two catalogues (Workshop parts, Inventory
 * items). The same editors as on the pages; Management edits, others read.
 */
export function StockSettingsTab() {
  const { now } = useFilters();
  const inv = useInventory();
  const canEdit = useCanEditInventory();
  const stores = useMemo(() => bunkViews(inv.bunks, inv.openingFuel, inv.fuelMoves, now.getTime()), [inv, now]);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-bold">Fuel stores</h3>
          <p className="text-muted-foreground text-xs">
            Diesel at the hubs: a tank (bunk) or a barrel store. Unit 7 refuels at an outside pump. Stock and deliveries are on{" "}
            <Link className="underline underline-offset-2" to="/fuel-energy?tab=bunks">
              Fuel &amp; Energy → Bunk stock
            </Link>
            .{!canEdit && " Only Management can change these settings."}
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {stores.map((b) => (
            <div key={b.id} className="bg-card space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{b.name}</span>
                <span className="text-muted-foreground text-xs">
                  {b.id} · {getSite(b.siteId).location}
                </span>
                <Pill tone={BUNK_STATUS[b.status].tone} className="ml-auto">
                  {BUNK_STATUS[b.status].label}
                </Pill>
              </div>
              <div className="text-muted-foreground text-sm">
                {storageLabel(b)} · capacity {fmtL(b.capacityL)} · reorder below {b.reorderPct}% · stock {fmtL(b.stockL)} ({b.pct}%)
              </div>
              {canEdit && <SettingsForm view={b} />}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-bold">Workshop parts catalogue</h3>
          <p className="text-muted-foreground text-xs">
            Vehicle spares used in{" "}
            <Link className="underline underline-offset-2" to="/workshop">
              Workshop Stores
            </Link>
            . Parts and categories can be added, renamed and deleted.
          </p>
        </div>
        <StockBookProvider kind="maintenance">
          <CatalogueEditor />
        </StockBookProvider>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-bold">Inventory item catalogue</h3>
          <p className="text-muted-foreground text-xs">
            Plant and site supplies used in{" "}
            <Link className="underline underline-offset-2" to="/inventory">
              Inventory
            </Link>
            .
          </p>
        </div>
        <StockBookProvider kind="operations">
          <CatalogueEditor />
        </StockBookProvider>
      </section>
    </div>
  );
}
