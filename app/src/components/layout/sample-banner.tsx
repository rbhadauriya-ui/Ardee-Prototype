import { FlaskConical } from "lucide-react";

/** Requirements doc 4.1: shown on every page, above everything else. */
export const SAMPLE_DATA_TEXT = "SAMPLE DATA – Demo data only; not live hardware readings.";

export function SampleBanner() {
  return (
    <div
      role="note"
      className="border-status-warning/30 bg-status-warning-soft flex shrink-0 items-center justify-center gap-2 border-b px-4 py-1.5 text-xs font-bold tracking-wide text-[oklch(0.42_0.1_70)]"
    >
      <FlaskConical className="size-3.5" aria-hidden />
      {SAMPLE_DATA_TEXT}
    </div>
  );
}
