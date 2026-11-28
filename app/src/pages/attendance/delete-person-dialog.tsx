import { useMemo } from "react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/common/confirm-delete";
import { formatPlate } from "@/data/plates";
import type { Person } from "@/data/types";
import { useDemo } from "@/store/demo";
import { useAttendance, useVehicles } from "@/store/selectors";

/** Confirm deleting a person, saying what goes with them. Used on Drivers and Configuration. */
export function DeletePersonDialog({ person, onClose, onDeleted }: { person: Person | null | undefined; onClose: () => void; onDeleted?: () => void }) {
  const attendance = useAttendance();
  const vehicles = useVehicles();
  const added = useDemo((s) => s.addedPeople);
  const deletePerson = useDemo((s) => s.deletePerson);
  const days = useMemo(() => (person ? attendance.filter((r) => r.personId === person.id).length : 0), [attendance, person]);
  const vehicle = person ? vehicles.find((v) => v.driverId === person.id || v.id === person.vehicleId) : undefined;
  const confirm = () => {
    if (!person) return;
    deletePerson(person.id);
    toast.success(`${person.name} deleted`, { description: "Reset demo data brings them back." });
    onClose();
    onDeleted?.();
  };
  const fromDemo = person ? added.some((p) => p.id === person.id) : false;
  const points = person
    ? [
        `Their ${days} attendance record${days === 1 ? "" : "s"} go with them, so attendance totals drop.`,
        vehicle ? `${formatPlate(vehicle.id)} is left without a driver. Past trips keep their driver ID.` : "No vehicle is assigned.",
        fromDemo
          ? "They were added during the demo."
          : `They are part of the generated sample data, so the requirements' counts (115 people${person.isDriver ? ", 45 drivers" : ""}) change until Reset demo data.`,
      ]
    : [];
  return <ConfirmDelete open={Boolean(person)} onClose={onClose} onConfirm={confirm} title={person ? `Delete ${person.name} (${person.id})?` : ""} points={points} />;
}
