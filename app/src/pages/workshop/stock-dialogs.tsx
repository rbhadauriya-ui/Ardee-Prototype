import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getSite, type SiteId } from "@/config/sites";
import { stockKey, type PartMove } from "@/data/inventory";
import { formatPlate } from "@/data/plates";
import { useStockBook, type StockKind } from "./stock-book";
import { fmtQty, fmtRs, hubDepartments, useStockScope } from "./stock-data";

export type StockAction = "receive" | "issue" | "adjust";

const TITLE: Record<StockKind, Record<StockAction, string>> = {
  maintenance: { receive: "Receive stock", issue: "Issue to vehicle", adjust: "Adjust count" },
  operations: { receive: "Receive stock", issue: "Issue to department", adjust: "Adjust count" },
};
const DESCRIPTION: Record<StockKind, Record<StockAction, string>> = {
  maintenance: {
    receive: "A purchase delivery into a hub store. Sample data: kept in this browser until Reset demo data.",
    issue: "Spares fitted to a vehicle at the hub, against a job card.",
    adjust: "Set the stock to what was physically counted. The difference is recorded with your note.",
  },
  operations: {
    receive: "A purchase delivery into a hub store. Sample data: kept in this browser until Reset demo data.",
    issue: "Supplies handed to a department at the hub, and to a person in it if known.",
    adjust: "Set the stock to what was physically counted. The difference is recorded with your note.",
  },
};

/** Receive / issue / adjust stock (Management only; the caller hides the buttons for other roles). */
export function StockActionDialog({
  action,
  onClose,
  defaultPartId,
  defaultSite,
}: {
  action: StockAction | null;
  onClose: () => void;
  defaultPartId?: string;
  defaultSite?: SiteId;
}) {
  const { kind } = useStockBook();
  return (
    <Dialog open={Boolean(action)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {action && (
          <>
            <DialogHeader>
              <DialogTitle>{TITLE[kind][action]}</DialogTitle>
              <DialogDescription>{DESCRIPTION[kind][action]}</DialogDescription>
            </DialogHeader>
            <StockForm key={action} action={action} defaultPartId={defaultPartId} defaultSite={defaultSite} onDone={onClose} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StockForm({ action, defaultPartId, defaultSite, onDone }: { action: StockAction; defaultPartId?: string; defaultSite?: SiteId; onDone: () => void }) {
  const { kind, labels: L, inv, sites, fleet, people, stock } = useStockScope();
  const { useEdits, idPrefixes } = useStockBook();
  const addMove = useEdits((s) => s.addMove);
  const ops = kind === "operations";
  const parts = [...inv.parts].sort((a, b) => a.name.localeCompare(b.name));

  const [partId, setPartId] = useState(defaultPartId && parts.some((p) => p.id === defaultPartId) ? defaultPartId : (parts[0]?.id ?? ""));
  const [siteId, setSiteId] = useState<SiteId>(defaultSite && sites.some((s) => s.id === defaultSite) ? defaultSite : sites[0].id);
  const [qty, setQty] = useState("");
  const [vendor, setVendor] = useState("");
  const [poNo, setPoNo] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [mechanic, setMechanic] = useState("");
  const [jobCard, setJobCard] = useState("");
  const [department, setDepartment] = useState("");
  const [personId, setPersonId] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);

  const part = parts.find((p) => p.id === partId);
  const current = part ? (stock.get(stockKey(part.id, siteId)) ?? 0) : 0;
  const n = Number(qty);
  const eligible = part ? fleet.filter((v) => v.homeSiteId === siteId && part.fits.includes(v.category)).sort((a, b) => a.id.localeCompare(b.id)) : [];
  const vehicle = eligible.find((v) => v.id === vehicleId);
  const departments = ops ? hubDepartments(people, siteId) : [];
  const deptPeople = ops && department ? people.filter((p) => p.hubId === siteId && p.department === department).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const person = deptPeople.find((p) => p.id === personId);
  const wholeUnits = part?.unit !== "L";

  let error: string | undefined;
  if (!part) error = `Add ${L.itemNoun === "item" ? "an" : "a"} ${L.itemNoun} to the catalogue first.`;
  else if (qty.trim() === "" || !Number.isFinite(n)) error = action === "adjust" ? "Enter the counted quantity." : "Enter a quantity.";
  else if (action === "adjust" ? n < 0 : n <= 0) error = action === "adjust" ? "The count can't be below 0." : "The quantity must be above 0.";
  else if (wholeUnits && !Number.isInteger(n)) error = `${part.unit === "set" ? "Sets" : "Pieces"} are counted in whole numbers.`;
  else if (action === "receive" && !vendor.trim()) error = "Enter the vendor.";
  else if (action === "receive" && !poNo.trim()) error = "Enter the PO number.";
  else if (action === "issue" && ops && !departments.includes(department)) error = departments.length ? "Pick the department." : `No one is based at ${getSite(siteId).name}.`;
  else if (action === "issue" && !ops && !vehicle) error = eligible.length ? "Pick the vehicle." : `No vehicle at ${getSite(siteId).name} takes this part.`;
  else if (action === "issue" && n > current) error = `Only ${fmtQty(current, part.unit)} in stock at ${getSite(siteId).name}.`;
  else if (action === "issue" && !ops && !mechanic.trim()) error = "Enter the mechanic.";
  else if (action === "issue" && !ops && !jobCard.trim()) error = "Enter the job card number.";
  else if (action === "adjust" && n === current) error = "The count matches the stock; nothing to adjust.";
  else if (action === "adjust" && !note.trim()) error = "Say why the count differs.";

  const submit = () => {
    setTried(true);
    if (error || !part) return;
    const now = Date.now();
    const base: PartMove = { id: `${idPrefixes.liveMove}-${now}`, partId: part.id, siteId, kind: "receipt", time: now, qty: n };
    const hub = getSite(siteId).name;
    if (action === "receive") {
      addMove({ ...base, kind: "receipt", vendor: vendor.trim(), poNo: poNo.trim(), note: note.trim() || undefined });
      toast.success(`Received ${fmtQty(n, part.unit)} of ${part.name}`, { description: `${hub} · ${poNo.trim()} · ${fmtRs(n * part.unitCost)}` });
    } else if (action === "issue" && ops) {
      addMove({ ...base, kind: "issue", department, personId: person?.id, note: note.trim() || undefined });
      toast.success(`Issued ${fmtQty(n, part.unit)} of ${part.name}`, { description: `${department}${person ? ` · ${person.name}` : ""} · ${hub}` });
    } else if (action === "issue") {
      addMove({ ...base, kind: "issue", vehicleId: vehicle!.id, mechanic: mechanic.trim(), jobCard: jobCard.trim(), note: note.trim() || undefined });
      toast.success(`Issued ${fmtQty(n, part.unit)} of ${part.name}`, { description: `${formatPlate(vehicle!.id)} · ${hub} · ${jobCard.trim()}` });
    } else {
      const delta = Math.round((n - current) * 10) / 10;
      addMove({ ...base, kind: "adjust", qty: delta, note: note.trim() });
      toast.success(`${part.name} at ${hub}: count set to ${fmtQty(n, part.unit)}`, { description: `${delta > 0 ? "+" : "−"}${fmtQty(Math.abs(delta), part.unit)} adjustment` });
    }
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
      <div className="grid grid-cols-2 gap-3">
        <Field label={L.Item} className="col-span-2">
          <Pick value={partId} onChange={(v) => (setPartId(v), setVehicleId(""))} options={parts.map((p) => ({ value: p.id, label: `${p.name} · ${p.partNo}` }))} />
        </Field>
        <Field label="Hub">
          <Pick
            value={siteId}
            onChange={(v) => (setSiteId(v as SiteId), setVehicleId(""), setDepartment(""), setPersonId(""))}
            options={sites.map((s) => ({ value: s.id, label: `${s.name} · ${s.location}` }))}
          />
        </Field>
        <Field label="In stock now">
          <div className="flex h-9 items-center text-sm font-semibold tabular-nums">{part ? fmtQty(current, part.unit) : "–"}</div>
        </Field>
        {action === "issue" && ops && (
          <>
            <Field label="Department">
              {departments.length ? (
                <Pick value={department} placeholder="Pick a department" onChange={(v) => (setDepartment(v), setPersonId(""))} options={departments.map((d) => ({ value: d, label: d }))} />
              ) : (
                <p className="text-muted-foreground text-sm">No one is based at {getSite(siteId).name}.</p>
              )}
            </Field>
            <Field label="Person (optional)">
              <Pick
                value={personId}
                placeholder={department ? "Anyone in the department" : "Pick a department first"}
                disabled={!department || deptPeople.length === 0}
                onChange={setPersonId}
                options={[{ value: "none", label: "Not recorded" }, ...deptPeople.map((p) => ({ value: p.id, label: `${p.name} · ${p.role}` }))]}
              />
            </Field>
          </>
        )}
        {action === "issue" && !ops && (
          <Field label="Vehicle" className="col-span-2">
            {eligible.length ? (
              <Pick value={vehicleId} placeholder="Pick a vehicle" onChange={setVehicleId} options={eligible.map((v) => ({ value: v.id, label: `${formatPlate(v.id)} · ${v.category} · ${v.model}` }))} />
            ) : (
              <p className="text-muted-foreground text-sm">No Ardee vehicle at {getSite(siteId).name} takes this part.</p>
            )}
          </Field>
        )}
        <Field label={action === "adjust" ? `Counted quantity${part ? ` (${part.unit})` : ""}` : `Quantity${part ? ` (${part.unit})` : ""}`} htmlFor="sa-qty">
          <Input id="sa-qty" type="number" min={0} step={wholeUnits ? 1 : 0.1} value={qty} onChange={(e) => setQty(e.target.value)} className="tabular-nums" />
        </Field>
        <Field label={action === "adjust" ? "Difference" : "Value"}>
          <div className="flex h-9 items-center text-sm tabular-nums">
            {part && qty.trim() !== "" && Number.isFinite(n)
              ? action === "adjust"
                ? `${n - current > 0 ? "+" : n - current < 0 ? "−" : ""}${fmtQty(Math.abs(Math.round((n - current) * 10) / 10), part.unit)}`
                : fmtRs(n * part.unitCost)
              : "–"}
          </div>
        </Field>
        {action === "receive" && (
          <>
            <Field label="Vendor" htmlFor="sa-vendor">
              <Input id="sa-vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={L.vendorPlaceholder} />
            </Field>
            <Field label="PO number" htmlFor="sa-po">
              <Input id="sa-po" value={poNo} onChange={(e) => setPoNo(e.target.value.toUpperCase())} placeholder="PO-01234" className="font-mono" />
            </Field>
          </>
        )}
        {action === "issue" && !ops && (
          <>
            <Field label="Mechanic" htmlFor="sa-mech">
              <Input id="sa-mech" value={mechanic} onChange={(e) => setMechanic(e.target.value)} placeholder="R. Naik" />
            </Field>
            <Field label="Job card" htmlFor="sa-jc">
              <Input id="sa-jc" value={jobCard} onChange={(e) => setJobCard(e.target.value.toUpperCase())} placeholder="JC-2-0123" className="font-mono" />
            </Field>
          </>
        )}
        <Field label={action === "adjust" ? "Reason" : "Note (optional)"} htmlFor="sa-note" className="col-span-2">
          <Input id="sa-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={action === "adjust" ? "Monthly stock count" : ""} />
        </Field>
      </div>
      {tried && error && <p className="text-status-danger text-xs">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">{TITLE[kind][action]}</Button>
      </DialogFooter>
    </form>
  );
}

export function Field({ label, htmlFor, className, children }: { label: string; htmlFor?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`grid content-start gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function Pick({
  value,
  onChange,
  options,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
