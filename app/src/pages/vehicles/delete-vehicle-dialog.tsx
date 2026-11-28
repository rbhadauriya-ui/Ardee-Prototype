import { useMemo } from "react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/common/confirm-delete";
import { formatPlate } from "@/data/plates";
import type { Vehicle } from "@/data/types";
import { useDemo } from "@/store/demo";
import { usePeople, useTrips } from "@/store/selectors";

/** Confirm deleting a vehicle, saying what goes with it. Used on Vehicles and Configuration. */
export function DeleteVehicleDialog({ vehicle, onClose, onDeleted }: { vehicle: Vehicle | null | undefined; onClose: () => void; onDeleted?: () => void }) {
  const trips = useTrips();
  const people = usePeople();
  const deleteVehicle = useDemo((s) => s.deleteVehicle);
  const tripCount = useMemo(() => (vehicle ? trips.filter((t) => t.vehicleId === vehicle.id).length : 0), [trips, vehicle]);
  const driver = vehicle ? people.find((p) => p.id === vehicle.driverId || p.vehicleId === vehicle.id) : undefined;
  const confirm = () => {
    if (!vehicle) return;
    deleteVehicle(vehicle.id);
    toast.success(`${formatPlate(vehicle.id)} deleted`, { description: "Reset demo data brings it back." });
    onClose();
    onDeleted?.();
  };
  const points = vehicle
    ? [
        tripCount ? `Its ${tripCount.toLocaleString("en-IN")} trips and its fuel events go with it, so trip and distance totals drop.` : "It has no trips.",
        driver ? `${driver.name} stays on the roster without a vehicle.` : "No driver is assigned.",
        "Weighbridge tickets stay as history; its plate then shows as unregistered.",
        vehicle.addedInDemo ? "It was added during the demo." : "It is part of the generated sample data, so the requirements' counts (50 vehicles) change until Reset demo data.",
      ]
    : [];
  return <ConfirmDelete open={Boolean(vehicle)} onClose={onClose} onConfirm={confirm} title={vehicle ? `Delete ${formatPlate(vehicle.id)}?` : ""} points={points} />;
}
