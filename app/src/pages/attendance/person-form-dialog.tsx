import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SITES, type SiteId } from "@/config/sites";
import { SHIFT_HOURS } from "@/data/attendance";
import { ARDEE_COMPANY } from "@/data/master";
import { formatPlate } from "@/data/plates";
import type { Person, PersonCategory, Shift } from "@/data/types";
import { useShallow } from "zustand/react/shallow";
import { useDemo } from "@/store/demo";
import { useContractors, usePeople, useVehicles, useVendors } from "@/store/selectors";

const NONE = "__none";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const EMPLOYEE_DEPARTMENTS = ["Logistics", "Production", "Fabrication", "Quality", "Stores", "Maintenance", "Admin & HR"];

/** "+91 98xxx x4417": sample data must not carry a real-looking number. */
function maskMobile(digits: string): string {
  const d = digits.replace(/\D/g, "").slice(-10);
  return `+91 ${d.slice(0, 2)}xxx x${d.slice(-4)}`;
}

/**
 * The next free ID. Pass every ID ever used in this demo, deleted ones
 * included: a deleted generated person's ID stays hidden until Reset, so
 * reusing it would hide the new person too.
 */
export function nextPersonId(usedIds: Iterable<string>, prefix: "EMP" | "TP"): string {
  let max = 0;
  for (const id of usedIds) if (id.startsWith(`${prefix}-`)) max = Math.max(max, Number(id.slice(prefix.length + 1)) || 0);
  return `${prefix}-${String(max + 1).padStart(4, "0")}`;
}

/**
 * Add a person (employee or third party, optionally a driver) or edit one.
 * Saved through useDemo(), so every page sees it until Reset demo data.
 * A new person has no attendance history: today they are "yet to check in".
 */
export function PersonFormDialog({
  open,
  onOpenChange,
  person,
  defaultDriver = false,
  defaultHub,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person?: Person;
  defaultDriver?: boolean;
  defaultHub?: SiteId;
  onSaved?: (id: string) => void;
}) {
  const title = person ? `Edit ${person.name}` : defaultDriver ? "Add driver" : "Add person";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {person ? `${person.id} · category can't be changed.` : "Sample data: kept in this browser until Reset demo data. Attendance starts today, from the hub's device."}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <PersonForm
            person={person}
            defaultDriver={defaultDriver}
            defaultHub={defaultHub}
            onDone={(id) => (onOpenChange(false), onSaved?.(id))}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PersonForm({
  person,
  defaultDriver,
  defaultHub,
  onDone,
  onCancel,
}: {
  person?: Person;
  defaultDriver: boolean;
  defaultHub?: SiteId;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const people = usePeople();
  const [generatedPeople, addedPeople, deletedPeople] = useDemo(useShallow((s) => [s.dataset.master.people, s.addedPeople, s.deletedPeople] as const));
  const vehicles = useVehicles();
  const vendors = useVendors();
  const contractors = useContractors();
  const addPerson = useDemo((s) => s.addPerson);
  const editPerson = useDemo((s) => s.editPerson);
  const editVehicle = useDemo((s) => s.editVehicle);

  const [category, setCategory] = useState<PersonCategory>(person?.category ?? "employee");
  const [name, setName] = useState(person?.name ?? "");
  const [companyId, setCompanyId] = useState(person?.companyId ?? (defaultDriver ? vendors[0]?.id : contractors[0]?.id) ?? "");
  const [department, setDepartment] = useState(person?.department ?? (defaultDriver ? "Logistics" : "Production"));
  const [role, setRole] = useState(person?.role ?? (defaultDriver ? "Driver" : ""));
  const [hub, setHub] = useState<SiteId>(person?.hubId ?? defaultHub ?? "unit-2");
  const [shift, setShift] = useState<Shift>(person?.shift ?? "general");
  const [weeklyOff, setWeeklyOff] = useState(String(person?.weeklyOff ?? 0));
  const [mobile, setMobile] = useState("");
  const [isDriver, setIsDriver] = useState(person?.isDriver ?? defaultDriver);
  const [licence, setLicence] = useState(person?.licenceNo ?? "");
  const [vehicleId, setVehicleId] = useState(person?.vehicleId || NONE);
  const [tried, setTried] = useState(false);

  const thirdParty = category === "third_party";
  const companies = [
    ...vendors.map((v) => ({ value: v.id, label: `${v.name} (transport vendor)` })),
    ...contractors.map((c) => ({ value: c.id, label: `${c.name} (${c.service.toLowerCase()})` })),
  ];
  const contractor = contractors.find((c) => c.id === companyId);
  const vendor = vendors.find((v) => v.id === companyId);
  const companyName = thirdParty ? (vendor?.name ?? contractor?.name ?? "") : ARDEE_COMPANY;
  const dept = thirdParty ? (vendor ? "Vendor transport" : (contractor?.service ?? "")) : department;

  // A driver drives an Ardee vehicle (employee) or their vendor's vehicle (third party).
  const vehicleChoices = vehicles.filter((v) => (thirdParty ? v.ownership === "vendor" && v.vendorId === companyId : v.ownership === "ardee"));
  const driverOf = new Map(vehicles.filter((v) => v.driverId).map((v) => [v.id, v.driverId!]));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  const digits = mobile.replace(/\D/g, "");
  const errors = [
    !name.trim() && "Enter the name.",
    !role.trim() && !isDriver && "Enter the role.",
    thirdParty && !companyName && "Pick the vendor or contractor.",
    !person && digits.length !== 10 && "Enter a 10-digit mobile number (it is stored masked).",
    isDriver && !licence.trim() && "Enter the driving licence number.",
    isDriver && thirdParty && !vendor && "Third-party drivers belong to a transport vendor.",
  ].filter(Boolean) as string[];

  const submit = () => {
    setTried(true);
    if (errors.length) return;
    const usedIds = [...generatedPeople, ...addedPeople].map((p) => p.id).concat(deletedPeople);
    const id = person?.id ?? nextPersonId(usedIds, thirdParty ? "TP" : "EMP");
    const vehicle = isDriver && vehicleId !== NONE ? vehicleId : undefined;
    const fields: Omit<Person, "id" | "category" | "mobile"> = {
      name: name.trim(),
      company: companyName,
      companyId: thirdParty ? companyId : undefined,
      department: isDriver && !thirdParty ? "Logistics" : dept,
      role: isDriver ? role.trim() || "Driver" : role.trim(),
      hubId: hub,
      shift,
      weeklyOff: Number(weeklyOff),
      isDriver,
      licenceNo: isDriver ? licence.trim().toUpperCase() : undefined,
      // "" rather than undefined: edits are saved as JSON, which drops undefined.
      vehicleId: vehicle ?? "",
    };

    // Keep the vehicle side of the link in step.
    const previous = person?.vehicleId || undefined;
    if (previous && previous !== vehicle) editVehicle(previous, { driverId: "" });
    if (vehicle && vehicle !== previous) {
      const oldDriver = driverOf.get(vehicle);
      if (oldDriver && oldDriver !== id) editPerson(oldDriver, { vehicleId: "" });
      editVehicle(vehicle, { driverId: id });
    }

    if (person) {
      editPerson(person.id, { ...fields, ...(digits.length === 10 ? { mobile: maskMobile(digits) } : {}) });
      toast.success(`${fields.name} updated`);
    } else {
      addPerson({ id, category, mobile: maskMobile(digits), ...fields });
      toast.success(`${fields.name} added as ${id}`, { description: "Shows as yet to check in today." });
    }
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
        <Field label="Category">
          <Pick
            value={category}
            disabled={Boolean(person)}
            onChange={(v) => {
              setCategory(v as PersonCategory);
              setVehicleId(NONE);
              setCompanyId(isDriver ? (vendors[0]?.id ?? "") : (contractors[0]?.id ?? ""));
            }}
            options={[
              { value: "employee", label: "Ardee employee" },
              { value: "third_party", label: "Third party" },
            ]}
          />
        </Field>
        <Field label="Name" htmlFor="pf-name">
          <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ravi Kumar" />
        </Field>
        {thirdParty ? (
          <Field label="Company (vendor / contractor)" className="col-span-2">
            <Pick value={companyId} onChange={(v) => (setCompanyId(v), setVehicleId(NONE))} options={companies} />
          </Field>
        ) : (
          <Field label="Department">
            <Pick value={isDriver ? "Logistics" : department} disabled={isDriver} onChange={setDepartment} options={EMPLOYEE_DEPARTMENTS.map((d) => ({ value: d, label: d }))} />
          </Field>
        )}
        <Field label="Role" htmlFor="pf-role" className={thirdParty ? "col-span-2" : undefined}>
          <Input id="pf-role" value={role} onChange={(e) => setRole(e.target.value)} placeholder={isDriver ? "Driver" : "Machine Operator"} />
        </Field>
        <Field label="Hub">
          <Pick value={hub} onChange={(v) => setHub(v as SiteId)} options={SITES.map((s) => ({ value: s.id, label: `${s.name} · ${s.location}` }))} />
        </Field>
        <Field label="Shift">
          <Pick value={shift} onChange={(v) => setShift(v as Shift)} options={(Object.keys(SHIFT_HOURS) as Shift[]).map((s) => ({ value: s, label: SHIFT_HOURS[s].label }))} />
        </Field>
        <Field label="Weekly off">
          <Pick value={weeklyOff} onChange={setWeeklyOff} options={DAYS.map((d, i) => ({ value: String(i), label: d }))} />
        </Field>
        <Field label={person ? `Mobile (now ${person.mobile})` : "Mobile number"} htmlFor="pf-mobile">
          <Input id="pf-mobile" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder={person ? "Leave empty to keep" : "98xxxxxxxx"} />
        </Field>
        <div className="col-span-2 flex items-center gap-2 rounded-md border px-3 py-2">
          <Switch id="pf-driver" checked={isDriver} onCheckedChange={(c) => (setIsDriver(c), setVehicleId(NONE))} />
          <Label htmlFor="pf-driver">Driver</Label>
          <span className="text-muted-foreground text-xs">Drivers need a licence and can be assigned a vehicle.</span>
        </div>
        {isDriver && (
          <>
            <Field label="Licence number" htmlFor="pf-lic">
              <Input id="pf-lic" value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="TS15 20180012345" className="font-mono uppercase" />
            </Field>
            <Field label="Assigned vehicle">
              <Pick
                value={vehicleId}
                onChange={setVehicleId}
                options={[
                  { value: NONE, label: "No vehicle" },
                  ...vehicleChoices.map((v) => {
                    const d = driverOf.get(v.id);
                    return { value: v.id, label: `${formatPlate(v.id)} · ${v.category}${d && d !== person?.id ? ` · now ${nameOf.get(d) ?? d}` : ""}` };
                  }),
                ]}
              />
            </Field>
          </>
        )}
      </div>
      {tried && errors.length > 0 && <p className="text-status-danger text-xs">{errors[0]}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">{person ? "Save changes" : isDriver ? "Add driver" : "Add person"}</Button>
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
