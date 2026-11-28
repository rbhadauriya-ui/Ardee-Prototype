import { formatPlate } from "@/data/plates";
import { cn } from "@/lib/utils";

/** A plate as text, in a plate-like chip. */
export function PlateText({ plate, className }: { plate: string; className?: string }) {
  if (!plate) return <span className="text-muted-foreground text-xs italic">not read</span>;
  return (
    <span className={cn("inline-block rounded border border-neutral-400 bg-white px-1.5 py-px font-mono text-xs font-semibold tracking-wide whitespace-nowrap text-neutral-900", className)}>
      {formatPlate(plate)}
    </span>
  );
}

/**
 * A drawn HSRP-style plate: white plate, blue "IND" strip, black letters.
 * Marked "SAMPLE" so nobody takes it for a real photo (plan 5.1).
 */
export function PlateImage({ plate, width = 220, blur = false }: { plate: string; width?: number; blur?: boolean }) {
  const text = plate ? formatPlate(plate) : "? ? ? ?";
  const h = Math.round(width * 0.24);
  return (
    <svg viewBox="0 0 500 120" width={width} height={h} role="img" aria-label={plate ? `Plate ${text}` : "Unreadable plate"} className="rounded-sm">
      <rect x="2" y="2" width="496" height="116" rx="10" fill="#fbfbf8" stroke="#1d1d1d" strokeWidth="4" />
      <rect x="8" y="8" width="44" height="104" rx="4" fill="#1e40af" />
      <text x="30" y="104" fill="#fff" fontSize="18" fontWeight="700" textAnchor="middle" fontFamily="Arial, sans-serif">
        IND
      </text>
      <circle cx="30" cy="40" r="12" fill="none" stroke="#fff" strokeWidth="2" />
      <text
        x="276"
        y="84"
        fill="#111"
        fontSize="64"
        fontWeight="700"
        textAnchor="middle"
        fontFamily="'Arial Narrow', Arial, sans-serif"
        letterSpacing="3"
        style={blur ? { filter: "blur(5px)" } : undefined}
      >
        {text}
      </text>
      <text x="488" y="112" fill="#9ca3af" fontSize="11" textAnchor="end" fontFamily="Arial, sans-serif">
        SAMPLE
      </text>
    </svg>
  );
}
