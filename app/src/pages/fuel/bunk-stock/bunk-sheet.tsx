import { Fuel } from "lucide-react";
import { ReceiveFuelDialog } from "./receive-fuel-dialog";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Pill } from "@/components/common/badges";
import { PlateText } from "@/components/common/plate";
import { SimpleTable } from "@/components/common/simple-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSite } from "@/config/sites";
import { BARREL_L, bunkViews, storeName, type BunkView, type FuelMove, type FuelStorage } from "@/data/inventory";
import { fmtL, fmtNum, fmtWhen } from "@/lib/format";
import { useFilters } from "@/store/filters";
import { useInventory, useInventoryEdits } from "@/store/inventory";
import { inRange } from "@/store/selectors";
import { useCanEditInventory } from "@/pages/workshop/access";
import { BUNK_STATUS, barrelStockText, deliveryText, fmtRs, runningBalances, stockBarClass, storageLabel } from "./bunk-shared";
import { BunkStockChart } from "./bunk-stock-chart";

/** Fuel store drill-down (tank or barrels): stock chart over the range, the store's ledger, and (Management) its settings. */
export function BunkSheet({ bunkId, onClose }: { bunkId: string | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(bunkId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">{bunkId && <Body key={bunkId} bunkId={bunkId} />}</SheetContent>
    </Sheet>
  );
}

function Body({ bunkId }: { bunkId: string }) {
  const { range, rangeText, now } = useFilters();
  const nowMs = now.getTime();
  const inv = useInventory();
  const canEdit = useCanEditInventory();
  const [receiving, setReceiving] = useState(false);
  const view = useMemo(() => {
    const b = inv.bunks.find((x) => x.id === bunkId);
    return b ? bunkViews([b], inv.openingFuel, inv.fuelMoves, nowMs)[0] : undefined;
  }, [inv, bunkId, nowMs]);
  const balances = useMemo(() => runningBalances(inv.openingFuel, inv.fuelMoves), [inv.openingFuel, inv.fuelMoves]);
  const ledger = useMemo(
    () => inv.fuelMoves.filter((m) => m.bunkId === bunkId && inRange(m.time, range)).reverse(),
    [inv.fuelMoves, bunkId, range],
  );

  if (!view) return <div className="p-6 text-sm">This fuel store is not in the data.</div>;
  const from = range.from.getTime();
  const to = Math.min(range.to.getTime(), nowMs);
  const st = BUNK_STATUS[view.status];

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex items-center gap-2 text-lg">
          {view.name} <Pill tone={st.tone}>{st.label}</Pill>
        </SheetTitle>
        <SheetDescription>
          {view.id} · {getSite(view.siteId).name}, {getSite(view.siteId).location} · {storageLabel(view)} · {rangeText}
        </SheetDescription>
        {canEdit && (
          <div>
            <Button size="sm" onClick={() => setReceiving(true)}>
              <Fuel className="size-4" aria-hidden /> Receive fuel
            </Button>
          </div>
        )}
        <ReceiveFuelDialog open={receiving} onOpenChange={setReceiving} stores={[view]} defaultStoreId={view.id} />
      </SheetHeader>
      <div className="space-y-5 p-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact
            label="Stock now"
            value={
              <span className="flex items-center gap-2">
                {fmtL(view.stockL)} · {view.pct}%
                <span className="bg-muted h-1.5 w-12 overflow-hidden rounded-full" aria-hidden>
                  <span className={`block h-full rounded-full ${stockBarClass(view.pct, view.reorderPct)}`} style={{ width: `${Math.min(100, view.pct)}%` }} />
                </span>
                {view.storage === "barrels" && <span className="text-muted-foreground text-xs font-normal">{barrelStockText(view, view.stockL)}</span>}
              </span>
            }
          />
          <Fact label="Storage" value={storageLabel(view)} />
          <Fact label="Capacity" value={view.storage === "barrels" ? `${fmtL(view.capacityL)} · ${fmtNum(Math.floor(view.capacityL / (view.barrelL ?? BARREL_L)))} barrels` : fmtL(view.capacityL)} />
          <Fact label="Reorder below" value={`${fmtL((view.capacityL * view.reorderPct) / 100)} · ${view.reorderPct}%`} />
          <Fact label="Days of cover" value={Number.isFinite(view.daysCover) ? `${fmtNum(view.daysCover, 1)} days` : "–"} />
        </div>

        <section>
          <h3 className="mb-2 text-sm font-bold">Stock level (litres)</h3>
          <BunkStockChart bunk={view} opening={inv.openingFuel[view.id] ?? 0} moves={inv.fuelMoves} from={from} to={to} />
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold">Ledger ({ledger.length})</h3>
          <SimpleTable<FuelMove>
            dense
            pageSize={30}
            rows={ledger}
            rowKey={(m) => m.id}
            empty="No deliveries or refuels in this range."
            columns={[
              { key: "t", header: "Time", cell: (m) => <span className="whitespace-nowrap tabular-nums">{fmtWhen(m.time, nowMs)}</span> },
              { key: "k", header: "Type", cell: (m) => <Pill tone={m.kind === "receipt" ? "success" : "info"}>{m.kind === "receipt" ? "Receipt" : "Issue"}</Pill> },
              {
                key: "l",
                header: "Litres",
                numeric: true,
                cell: (m) => <span className={m.kind === "receipt" ? "text-status-success" : undefined}>{m.kind === "receipt" ? "+" : "−"}{fmtNum(m.litres, 1)}</span>,
              },
              {
                key: "who",
                header: "Vehicle / supplier",
                cell: (m) =>
                  m.kind === "issue" && m.vehicleId ? (
                    <Link to={`/vehicles/${m.vehicleId}`} className="hover:opacity-80">
                      <PlateText plate={m.vehicleId} />
                    </Link>
                  ) : (
                    <div className="text-xs">
                      <div>
                        {m.supplier}
                        {view.storage === "barrels" && m.kind === "receipt" && <span className="text-muted-foreground"> · {deliveryText(view, m.litres)}</span>}
                      </div>
                      <div className="text-muted-foreground">
                        {m.invoice}
                        {m.ratePerL ? ` · ${fmtRs(m.litres * m.ratePerL)}` : ""}
                      </div>
                    </div>
                  ),
              },
              { key: "bal", header: "Balance", numeric: true, cell: (m) => fmtNum(balances.get(m.id) ?? 0, 1) },
            ]}
          />
          <p className="text-muted-foreground mt-2 text-xs">
            Litres. Opening stock + receipts − issues = balance. Issues are what the store&apos;s meter dispensed.
            {view.storage === "barrels" ? " Deliveries come as whole barrels." : ""}
          </p>
        </section>

        {canEdit && <SettingsForm view={view} />}
      </div>
    </>
  );
}

/** Store settings (Management): capacity, reorder level, tank or barrels. Also used in Configuration. */
export function SettingsForm({ view }: { view: BunkView }) {
  const [storage, setStorage] = useState<FuelStorage>(view.storage);
  const [barrel, setBarrel] = useState(String(view.barrelL ?? BARREL_L));
  const [capacity, setCapacity] = useState(String(view.capacityL));
  const [reorder, setReorder] = useState(String(view.reorderPct));
  const barrels = storage === "barrels";
  const barrelL = Number(barrel);
  const cap = Number(capacity);
  const pct = Number(reorder);
  const barrelError =
    barrels && (barrel.trim() === "" || !Number.isInteger(barrelL) || barrelL < 50 || barrelL > 250) ? "Litres per barrel must be a whole number from 50 to 250." : undefined;
  const capError =
    capacity.trim() === "" || !Number.isFinite(cap) || cap <= 0
      ? "Enter a capacity above 0 L."
      : cap < view.stockL
        ? `Capacity can't be below the current stock (${fmtL(view.stockL)}).`
        : barrels && !barrelError && cap % barrelL !== 0
          ? `A barrel store holds whole barrels: capacity must be a multiple of ${fmtNum(barrelL)} L.`
          : undefined;
  const pctError = reorder.trim() === "" || !Number.isFinite(pct) || pct < 5 || pct > 60 ? "Reorder level must be 5–60%." : undefined;
  const changed = cap !== view.capacityL || pct !== view.reorderPct || storage !== view.storage || (barrels && barrelL !== (view.barrelL ?? BARREL_L));
  const invalid = Boolean(barrelError || capError || pctError);

  const save = () => {
    if (invalid || !changed) return;
    useInventoryEdits.getState().editBunk(view.id, { capacityL: Math.round(cap), reorderPct: Math.round(pct), storage, barrelL: barrels ? barrelL : undefined });
    toast.success(`${storeName(getSite(view.siteId).name, storage)} settings saved`, { description: "Sample data: saved in this browser until Reset demo data." });
  };

  return (
    <section className="rounded-lg border p-4">
      <h3 className="text-sm font-bold">Edit store settings</h3>
      <p className="text-muted-foreground mb-3 text-xs">Management only. Sample data: changes stay in this browser until Reset demo data.</p>
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="bunk-storage">Storage</Label>
          <Select value={storage} onValueChange={(v) => setStorage(v as FuelStorage)}>
            <SelectTrigger id="bunk-storage" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="tank">Tank</SelectItem>
              <SelectItem value="barrels">Barrels</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bunk-barrel">Litres per barrel</Label>
          <Input
            id="bunk-barrel"
            type="number"
            inputMode="numeric"
            min={50}
            max={250}
            step={1}
            value={barrels ? barrel : ""}
            placeholder={barrels ? undefined : "Tank"}
            disabled={!barrels}
            onChange={(e) => setBarrel(e.target.value)}
            aria-invalid={Boolean(barrelError)}
          />
          {barrelError ? (
            <p className="text-status-danger text-xs">{barrelError}</p>
          ) : barrels && cap > 0 && barrelL > 0 ? (
            <p className="text-muted-foreground text-xs">= {fmtNum(Math.floor(cap / barrelL))} barrels</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bunk-capacity">Capacity (L)</Label>
          <Input id="bunk-capacity" type="number" inputMode="numeric" min={1} step={barrels && barrelL > 0 ? barrelL : 100} value={capacity} onChange={(e) => setCapacity(e.target.value)} aria-invalid={Boolean(capError)} />
          {capError && <p className="text-status-danger text-xs">{capError}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bunk-reorder">Reorder below (% of capacity)</Label>
          <Input id="bunk-reorder" type="number" inputMode="numeric" min={5} max={60} step={1} value={reorder} onChange={(e) => setReorder(e.target.value)} aria-invalid={Boolean(pctError)} />
          {pctError ? (
            <p className="text-status-danger text-xs">{pctError}</p>
          ) : (
            <p className="text-muted-foreground text-xs">= {fmtL((Math.max(0, cap || 0) * pct) / 100)}</p>
          )}
        </div>
        <Button type="submit" className="sm:mt-6" disabled={invalid || !changed}>
          Save
        </Button>
      </form>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
