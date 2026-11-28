import { Route, Routes } from "react-router";
import { VehicleDetail } from "./vehicle-detail";
import { VehicleList } from "./vehicle-list";

/** Doc 5.2. Mounted at /vehicles/*: the list, and /vehicles/:vehicleId (normalised plate) for the detail. */
export function VehiclesPage() {
  return (
    <Routes>
      <Route index element={<VehicleList />} />
      <Route path=":vehicleId" element={<VehicleDetail />} />
    </Routes>
  );
}
