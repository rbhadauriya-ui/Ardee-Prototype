/** Alert thresholds (plan section 4). Editable in Configuration; events are derived with them. */
export interface Thresholds {
  /** A fitted vehicle with no data for this long is offline. */
  offlineAfterMin: number;
  /** A fall of at least this many litres while parked is a fuel drop. */
  fuelDropL: number;
  /** Below this share of the tank is low fuel. */
  lowFuelPct: number;
  /** ANPR detection and weighment are linked within ± this many minutes. */
  anprLinkWindowMin: number;
  /** Tare more than this far from the registered weight is a mismatch. */
  tareTolerancePct: number;
  /** A weighment still open after this many hours is flagged. */
  openWeighmentHours: number;
  /** Trips faster than this are overspeed. */
  overspeedKmh: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  offlineAfterMin: 15,
  fuelDropL: 20,
  lowFuelPct: 15,
  anprLinkWindowMin: 10,
  tareTolerancePct: 5,
  openWeighmentHours: 12,
  overspeedKmh: 60,
};

export const THRESHOLD_FIELDS: readonly { key: keyof Thresholds; label: string; unit: string; min: number; max: number }[] = [
  { key: "offlineAfterMin", label: "Vehicle offline after", unit: "min without data", min: 5, max: 240 },
  { key: "fuelDropL", label: "Fuel drop", unit: "litres or more while parked", min: 5, max: 200 },
  { key: "lowFuelPct", label: "Low fuel below", unit: "% of tank", min: 5, max: 50 },
  { key: "anprLinkWindowMin", label: "ANPR ↔ weighment window", unit: "± min", min: 1, max: 60 },
  { key: "tareTolerancePct", label: "Tare mismatch above", unit: "% from registered weight", min: 1, max: 25 },
  { key: "openWeighmentHours", label: "Weighment open longer than", unit: "hours", min: 1, max: 48 },
  { key: "overspeedKmh", label: "Overspeed above", unit: "km/h", min: 30, max: 120 },
];
