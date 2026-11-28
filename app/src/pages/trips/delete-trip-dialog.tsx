import { toast } from "sonner";
import { ConfirmDelete } from "@/components/common/confirm-delete";
import { formatPlate } from "@/data/plates";
import { kmSoFar } from "@/data/trips";
import type { Trip } from "@/data/types";
import { fmtKm } from "@/lib/format";
import { useDemo } from "@/store/demo";

/** Confirm deleting one trip. */
export function DeleteTripDialog({ trip, now, onClose, onDeleted }: { trip: Trip | null; now: number; onClose: () => void; onDeleted?: () => void }) {
  const deleteTrip = useDemo((s) => s.deleteTrip);
  const confirm = () => {
    if (!trip) return;
    deleteTrip(trip.id);
    toast.success(`Trip ${trip.id} deleted`, { description: "Reset demo data brings it back." });
    onClose();
    onDeleted?.();
  };
  const points = trip
    ? [
        `${fmtKm(kmSoFar(trip, now))} by ${formatPlate(trip.vehicleId)} leave the Trips and Overview totals, which still match each other.`,
        "Fuel readings and weighbridge tickets are not changed.",
        trip.status === "in_progress" ? "The trip is in progress: the vehicle stays where it is on the Live Map." : "",
      ].filter(Boolean)
    : [];
  return <ConfirmDelete open={Boolean(trip)} onClose={onClose} onConfirm={confirm} title={trip ? `Delete trip ${trip.id}?` : ""} points={points} />;
}
