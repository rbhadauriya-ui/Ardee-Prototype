import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BARREL_L, FUEL_SUPPLIERS, bunkStockAt, type Bunk } from "@/data/inventory";
import { fmtL, fmtNum } from "@/lib/format";
import { useInventory, useInventoryEdits } from "@/store/inventory";

/**
 * Receive fuel: log a tanker (or barrel) delivery into a store. A barrel
 * store takes whole barrels; nothing may overfill the store. Saved in this
 * browser like other demo edits, until Reset demo data. Management only.
 */
export function ReceiveFuelDialog({ open, onOpenChange, stores, defaultStoreId }: { open: boolean; onOpenChange: (o: boolean) => void; stores: readonly Bunk[]; defaultStoreId?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Receive fuel</DialogTitle>
          <DialogDescription>Log a diesel delivery into a fuel store. Sample data: kept in this browser until Reset demo data.</DialogDescription>
        </DialogHeader>
        {open && <ReceiveForm stores={stores} defaultStoreId={defaultStoreId} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ReceiveForm({ stores, defaultStoreId, onDone }: { stores: readonly Bunk[]; defaultStoreId?: string; onDone: () => void }) {
  const inv = useInventory();
  const addFuelMove = useInventoryEdits((s) => s.addFuelMove);
  const [storeId, setStoreId] = useState(defaultStoreId ?? stores[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const [supplier, setSupplier] = useState<string>(FUEL_SUPPLIERS[0]);
  const [invoice, setInvoice] = useState("");
  const [rate, setRate] = useState("90.50");
  const [tried, setTried] = useState(false);

  const store = stores.find((b) => b.id === storeId);
  const barrels = store?.storage === "barrels";
  const perBarrel = store?.barrelL ?? BARREL_L;
  const now = Date.now();
  const stock = store ? bunkStockAt(store, inv.openingFuel[store.id] ?? 0, inv.fuelMoves, now) : 0;
  const room = store ? Math.max(0, store.capacityL - stock) : 0;
  const n = Number(qty);
  const litres = barrels ? n * perBarrel : n;
  const rateN = Number(rate);

  const error = !store
    ? "Pick a store."
    : !(n > 0)
      ? barrels
        ? "Enter the number of barrels."
        : "Enter the litres delivered."
      : barrels && !Number.isInteger(n)
        ? "Barrels must be a whole number."
        : litres > room
          ? `Only ${fmtL(room)} of room left${barrels ? ` (${Math.floor(room / perBarrel)} barrels)` : ""}.`
          : !(rateN >= 50 && rateN <= 150)
            ? "Rate must be between ₹50 and ₹150 per litre."
            : undefined;

  const submit = () => {
    setTried(true);
    if (error || !store) return;
    const inv = invoice.trim() || `INV-${store.id.slice(4)}-M${String(now).slice(-5)}`;
    addFuelMove({ id: `FR-${store.id}-${now}`, bunkId: store.id, kind: "receipt", time: now, litres, supplier, invoice: inv, ratePerL: Math.round(rateN * 100) / 100 });
    toast.success(`${barrels ? `${n} barrels · ` : ""}${fmtL(litres)} received at ${store.name}`, { description: `${supplier} · ${inv} · ₹${fmtNum(Math.round(litres * rateN))}` });
    onDone();
  };

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="Store">
        <Select value={storeId} onValueChange={(v) => (setStoreId(v), setQty(""))}>
          <SelectTrigger className="w-full" aria-label="Store">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {stores.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name} ({b.storage === "barrels" ? "barrels" : "tank"})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {store && (
          <p className="text-muted-foreground text-xs">
            Now {fmtL(stock)} of {fmtL(store.capacityL)} · room for {fmtL(room)}
            {barrels && ` (${Math.floor(room / perBarrel)} barrels of ${perBarrel} L)`}
          </p>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={barrels ? `Barrels (${perBarrel} L each)` : "Litres"} htmlFor="rf-qty">
          <Input id="rf-qty" type="number" min={1} step={barrels ? 1 : "any"} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="tabular-nums" />
          {barrels && n > 0 && <p className="text-muted-foreground text-xs">= {fmtL(litres)}</p>}
        </Field>
        <Field label="Rate (₹ per litre)" htmlFor="rf-rate">
          <Input id="rf-rate" type="number" min={50} max={150} step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} className="tabular-nums" />
        </Field>
      </div>
      <Field label="Supplier">
        <Select value={supplier} onValueChange={setSupplier}>
          <SelectTrigger className="w-full" aria-label="Supplier">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FUEL_SUPPLIERS.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Invoice number (optional)" htmlFor="rf-inv">
        <Input id="rf-inv" value={invoice} onChange={(e) => setInvoice(e.target.value)} placeholder="Generated if left empty" />
      </Field>
      {n > 0 && rateN > 0 && !error && (
        <p className="text-sm">
          Value: <span className="font-semibold tabular-nums">₹{fmtNum(Math.round(litres * rateN))}</span>
        </p>
      )}
      {tried && error && <p className="text-status-danger text-xs">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">Receive fuel</Button>
      </DialogFooter>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}
