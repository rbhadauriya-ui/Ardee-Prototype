import { useState } from "react";
import { toast } from "sonner";
import { PlateText } from "@/components/common/plate";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SiteId } from "@/config/sites";
import { formatPlate } from "@/data/plates";
import type { VehicleCategory } from "@/data/types";
import { useDemo } from "@/store/demo";
import { useVendors } from "@/store/selectors";

const CATEGORIES: readonly VehicleCategory[] = ["Truck", "Tipper", "Trailer", "DCM", "Pickup", "Crane"];

/**
 * Plan 5.1: an unregistered plate is tagged to a vendor (it becomes a
 * per-trip vendor vehicle, and is recognised from then on) or marked as a
 * visitor.
 */
export function TagDialog({
  plate,
  siteId,
  tareKg,
  onClose,
}: {
  plate: string | null;
  siteId: SiteId;
  tareKg?: number;
  onClose: () => void;
}) {
  const vendors = useVendors();
  const tag = useDemo((s) => s.tagPlate);
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [category, setCategory] = useState<VehicleCategory>("Truck");

  return (
    <Dialog open={Boolean(plate)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Unregistered vehicle {plate && <PlateText plate={plate} />}
          </DialogTitle>
          <DialogDescription>Tag it to a vendor and it is recognised as a vendor vehicle from now on, at every gate. Or mark it as a visitor.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="tag-vendor">Vendor</Label>
            <Select value={vendorId} onValueChange={setVendorId}>
              <SelectTrigger id="tag-vendor">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {vendors.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}
                    {v.dummy ? " (sample name)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="tag-category">Vehicle type</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as VehicleCategory)}>
              <SelectTrigger id="tag-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tareKg !== undefined && <p className="text-muted-foreground text-xs">Its tare is taken from this weighment: {tareKg.toLocaleString("en-IN")} kg.</p>}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="outline"
            onClick={() => {
              if (!plate) return;
              tag(plate, siteId, "visitor");
              toast.success(`${formatPlate(plate)} marked as a visitor`);
              onClose();
            }}
          >
            Mark as visitor
          </Button>
          <Button
            onClick={() => {
              if (!plate) return;
              tag(plate, siteId, { vendorId, category, tareKg });
              toast.success(`${formatPlate(plate)} is now a vendor vehicle`, { description: vendors.find((v) => v.id === vendorId)?.name });
              onClose();
            }}
          >
            Tag to vendor
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
