import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SITES, type SiteId } from "@/config/sites";
import { formatPlate, isValidPlate, normalizePlate } from "@/data/plates";
import type { Ownership, Vehicle, VehicleCategory } from "@/data/types";
import { useDemo } from "@/store/demo";
import { usePeople, useVehicles, useVendors } from "@/store/selectors";
import { CATEGORIES, CATEGORY_DEFAULTS } from "./vehicle-meta";

const NONE = "__none";

/**
 * Add Vehicle (no `vehicle`) or Edit (with one). Saved through useDemo(), so
 * it persists and every page sees it. Edit never changes ownership, fitment or
 * status: those drive the requirements' counts.
 */
export function VehicleFormDialog({
  open,
  onOpenChange,
  vehicle,
  defaultSite,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle?: Vehicle;
  defaultSite?: SiteId;
  onSaved?: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{vehicle ? `Edit ${formatPlate(vehicle.id)}` : "Add vehicle"}</DialogTitle>
          <DialogDescription>
            {vehicle ? "Ownership and device fitment can't be changed here." : "Sample data: the vehicle is kept in this browser until Reset demo data."}
          </DialogDescription>
        </DialogHeader>
        {open && <VehicleForm vehicle={vehicle} defaultSite={defaultSite} onDone={(id) => (onOpenChange(false), onSaved?.(id))} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function VehicleForm({ vehicle, defaultSite, onDone, onCancel }: { vehicle?: Vehicle; defaultSite?: SiteId; onDone: (id: string) => void; onCancel: () => void }) {
  const vehicles = useVehicles();
  const vendors = useVendors();
  const people = usePeople();
  const addVehicle = useDemo((s) => s.addVehicle);
  const editVehicle = useDemo((s) => s.editVehicle);
  const editPerson = useDemo((s) => s.editPerson);
  // A deleted generated vehicle keeps its id hidden until Reset, so its plate can't be added again.
  const deletedVehicles = useDemo((s) => s.deletedVehicles);

  const [plate, setPlate] = useState(vehicle ? formatPlate(vehicle.id) : "");
  const [category, setCategory] = useState<VehicleCategory>(vehicle?.category ?? "Truck");
  const [model, setModel] = useState(vehicle?.model ?? "");
  const [ownership, setOwnership] = useState<Ownership>(vehicle?.ownership ?? "ardee");
  const [vendorId, setVendorId] = useState(vehicle?.vendorId ?? vendors[0]?.id ?? "");
  const [rental, setRental] = useState<"monthly" | "per_trip">(vehicle?.rental ?? "per_trip");
  const [fitted, setFitted] = useState<"fitted" | "not_fitted">("fitted");
  const [site, setSite] = useState<SiteId>(vehicle?.homeSiteId ?? defaultSite ?? "unit-2");
  const [driverId, setDriverId] = useState(vehicle?.driverId ?? NONE);
  const [tare, setTare] = useState(String(vehicle?.tareKg ?? CATEGORY_DEFAULTS.Truck.tareKg));
  const [capacity, setCapacity] = useState(String(vehicle?.capacityKg ?? CATEGORY_DEFAULTS.Truck.capacityKg));
  const [tried, setTried] = useState(false);

  const id = normalizePlate(plate);
  const plateError = vehicle
    ? undefined
    : !plate.trim()
      ? "Enter the registration number."
      : !isValidPlate(plate)
        ? "Not an Indian plate format, e.g. TS 09 UC 5336 or 22 BH 1234 AB."
        : vehicles.some((v) => v.id === id)
          ? `${formatPlate(id)} is already registered.`
          : deletedVehicles.includes(id)
            ? `${formatPlate(id)} was deleted in this demo. Reset demo data to bring it back.`
            : undefined;
  const tareKg = Number(tare);
  const capacityKg = Number(capacity);
  const weightError = !(tareKg > 0) || !(capacityKg >= 0) ? "Tare must be above 0 kg and capacity 0 kg or more." : undefined;
  const modelError = model.trim() ? undefined : "Enter the make and model.";
  const error = plateError ?? modelError ?? weightError;

  const drivers = people.filter((p) => p.isDriver && (ownership === "ardee" ? p.category === "employee" : p.companyId === vendorId));
  const takenBy = new Map(vehicles.filter((v) => v.driverId && v.id !== vehicle?.id).map((v) => [v.driverId!, v.id]));

  const changeCategory = (c: VehicleCategory) => {
    setCategory(c);
    if (!vehicle) {
      setTare(String(CATEGORY_DEFAULTS[c].tareKg));
      setCapacity(String(CATEGORY_DEFAULTS[c].capacityKg));
    }
  };

  /** Keep the person side of the link in step: the new driver drives this vehicle, the old one doesn't. */
  const syncDriver = (vehicleId: string, driver: string | undefined, previous: string | undefined) => {
    if (previous && previous !== driver) editPerson(previous, { vehicleId: "" });
    if (driver && driver !== previous) {
      const other = vehicles.find((v) => v.driverId === driver && v.id !== vehicleId);
      if (other) editVehicle(other.id, { driverId: "" });
      editPerson(driver, { vehicleId });
    }
  };

  const submit = () => {
    setTried(true);
    if (error) return;
    const driver = driverId === NONE ? undefined : driverId;
    syncDriver(vehicle?.id ?? id, driver, vehicle?.driverId || undefined);
    if (vehicle) {
      editVehicle(vehicle.id, {
        category,
        model: model.trim(),
        homeSiteId: site,
        // "" rather than undefined: the edit is saved as JSON, which drops undefined.
        driverId: driver ?? "",
        tareKg: Math.round(tareKg),
        capacityKg: Math.round(capacityKg),
        ...(vehicle.ownership === "vendor" ? { vendorId, rental } : {}),
      });
      toast.success(`${formatPlate(vehicle.id)} updated`);
      onDone(vehicle.id);
      return;
    }
    const isVendor = ownership === "vendor";
    const fitment = isVendor ? "not_applicable" : fitted;
    const v: Vehicle = {
      id,
      plate: formatPlate(id),
      category,
      model: model.trim(),
      ownership,
      vendorId: isVendor ? vendorId : undefined,
      rental: isVendor ? rental : undefined,
      homeSiteId: site,
      fitment,
      tareKg: Math.round(tareKg),
      capacityKg: Math.round(capacityKg),
      driverId: driver,
      // A new GPS unit hasn't reported yet, so it counts as offline; without GPS it's "no GPS".
      status: fitment === "fitted" ? "offline" : "no_gps",
    };
    addVehicle(v);
    toast.success(`${formatPlate(id)} added`, { description: fitment === "fitted" ? "Its GPS dash camera shows offline until it first reports." : "Listed without GPS." });
    onDone(id);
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
        <Field label="Registration number" htmlFor="vf-plate" className="col-span-2">
          <Input
            id="vf-plate"
            value={plate}
            disabled={Boolean(vehicle)}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
            placeholder="TS 09 UC 5336"
            className="font-mono uppercase"
            aria-invalid={tried && Boolean(plateError)}
          />
          {tried && plateError && <p className="text-status-danger text-xs">{plateError}</p>}
        </Field>
        <Field label="Category">
          <Pick value={category} onChange={(v) => changeCategory(v as VehicleCategory)} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
        </Field>
        <Field label="Make and model" htmlFor="vf-model">
          <Input id="vf-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Tata LPT 2518" aria-invalid={tried && Boolean(modelError)} />
        </Field>
        <Field label="Ownership">
          <Pick
            value={ownership}
            disabled={Boolean(vehicle)}
            onChange={(v) => (setOwnership(v as Ownership), setDriverId(NONE))}
            options={[
              { value: "ardee", label: "Ardee-owned" },
              { value: "vendor", label: "Vendor / third party" },
            ]}
          />
        </Field>
        {ownership === "ardee" ? (
          <Field label="GPS / dash camera">
            <Pick
              value={vehicle ? (vehicle.fitment === "fitted" ? "fitted" : "not_fitted") : fitted}
              disabled={Boolean(vehicle)}
              onChange={(v) => setFitted(v as "fitted" | "not_fitted")}
              options={[
                { value: "fitted", label: "Installed" },
                { value: "not_fitted", label: "Not installed" },
              ]}
            />
          </Field>
        ) : (
          <Field label="Vendor">
            <Pick value={vendorId} onChange={(v) => (setVendorId(v), setDriverId(NONE))} options={vendors.map((x) => ({ value: x.id, label: x.name }))} />
          </Field>
        )}
        {ownership === "vendor" && (
          <Field label="Rental">
            <Pick
              value={rental}
              onChange={(v) => setRental(v as "monthly" | "per_trip")}
              options={[
                { value: "monthly", label: "Monthly" },
                { value: "per_trip", label: "Per trip" },
              ]}
            />
          </Field>
        )}
        <Field label="Home site / hub">
          <Pick value={site} onChange={(v) => setSite(v as SiteId)} options={SITES.map((s) => ({ value: s.id, label: `${s.name} · ${s.location}` }))} />
        </Field>
        <Field label="Assigned driver" className={ownership === "vendor" ? "col-span-2" : undefined}>
          <Pick
            value={driverId}
            onChange={setDriverId}
            options={[
              { value: NONE, label: "No driver (pool vehicle)" },
              ...drivers.map((p) => ({ value: p.id, label: `${p.name} (${p.id})${takenBy.has(p.id) ? ` · drives ${formatPlate(takenBy.get(p.id)!)}` : ""}` })),
            ]}
          />
        </Field>
        <Field label="Tare (kg)" htmlFor="vf-tare">
          <Input id="vf-tare" type="number" min={1} value={tare} onChange={(e) => setTare(e.target.value)} className="tabular-nums" />
        </Field>
        <Field label="Payload capacity (kg)" htmlFor="vf-cap">
          <Input id="vf-cap" type="number" min={0} value={capacity} onChange={(e) => setCapacity(e.target.value)} className="tabular-nums" />
        </Field>
      </div>
      {tried && !plateError && (modelError ?? weightError) && <p className="text-status-danger text-xs">{modelError ?? weightError}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">{vehicle ? "Save changes" : "Add vehicle"}</Button>
      </DialogFooter>
    </form>
  );
}

function Field({ label, htmlFor, className, children }: { label: string; htmlFor?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`grid content-start gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function Pick({ value, onChange, options, disabled }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="w-full">
        <SelectValue />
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
