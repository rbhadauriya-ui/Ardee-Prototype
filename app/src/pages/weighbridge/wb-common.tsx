import { useState } from "react";
import { toast } from "sonner";
import { CLASS_TONE, Pill } from "@/components/common/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPlate, isValidPlate, normalizePlate } from "@/data/plates";
import type { PlateClass, Vendor } from "@/data/types";
import { CLASS_LABEL, EXCEPTION_LABEL, type WeighmentException, type WeighmentView } from "@/data/weighbridge";

export function ClassPill({ cls, vendor, rental }: { cls: PlateClass | "unread"; vendor?: Vendor; rental?: "monthly" | "per_trip" }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Pill tone={CLASS_TONE[cls]}>{CLASS_LABEL[cls]}</Pill>
      {vendor && (
        <span className="text-muted-foreground text-xs whitespace-nowrap">
          {vendor.name}
          {rental ? ` · ${rental === "monthly" ? "monthly" : "per trip"}` : ""}
        </span>
      )}
    </span>
  );
}

const EXCEPTION_TONE: Record<WeighmentException, "danger" | "high" | "warning"> = {
  open_too_long: "danger",
  overload: "high",
  no_anpr: "high",
  tare_mismatch: "warning",
  unregistered: "warning",
};

export function ExceptionPills({ exceptions }: { exceptions: readonly WeighmentException[] }) {
  if (exceptions.length === 0) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {exceptions.map((e) => (
        <Pill key={e} tone={EXCEPTION_TONE[e]}>
          {EXCEPTION_LABEL[e]}
        </Pill>
      ))}
    </span>
  );
}

export function StatusPill({ w }: { w: WeighmentView }) {
  return w.status === "completed" ? <Pill tone="success">Completed</Pill> : <Pill tone="info">In progress</Pill>;
}

/** Tare / gross for the first and second weights, by direction. */
export function weightRole(w: WeighmentView, which: "first" | "second"): "Tare" | "Gross" {
  const firstIsTare = w.direction === "outward";
  return (which === "first") === firstIsTare ? "Tare" : "Gross";
}

/** Type a plate in: checks the Indian format before saving. */
export function PlateInput({ initial = "", onSave, cta = "Save plate" }: { initial?: string; onSave: (plate: string) => void; cta?: string }) {
  const [value, setValue] = useState(initial ? formatPlate(initial) : "");
  const valid = isValidPlate(value);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) {
          toast.error("That doesn't look like an Indian plate", { description: "For example TS 09 UC 5336 or 22 BH 1234 AB." });
          return;
        }
        onSave(normalizePlate(value));
      }}
    >
      <Input value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder="TS 09 UC 5336" className="h-8 w-40 font-mono uppercase" aria-label="Plate" />
      <Button type="submit" size="sm" variant={valid ? "default" : "outline"}>
        {cta}
      </Button>
    </form>
  );
}
