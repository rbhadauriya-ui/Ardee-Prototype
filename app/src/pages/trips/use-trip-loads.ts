import { useMemo } from "react";
import { getSite } from "@/config/sites";
import { hubPlace } from "@/data/places";
import { useTrips, useWeighbridge } from "@/store/selectors";
import { tripLoads, type TripLoad } from "./trip-load";

/** Loaded / empty / not weighed for every trip, from the weighbridge tickets. */
export function useTripLoads(): Map<string, TripLoad> {
  const trips = useTrips();
  const wb = useWeighbridge();
  return useMemo(() => tripLoads(trips, wb.weighments, (id) => ({ name: getSite(id).name, hubLabel: hubPlace(id).label })), [trips, wb.weighments]);
}
