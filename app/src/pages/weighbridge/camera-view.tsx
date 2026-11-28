import { format } from "date-fns";
import { CLASS_HEX } from "@/components/common/badges";
import { getSite } from "@/config/sites";
import { formatPlate } from "@/data/plates";
import { hashSeed } from "@/data/random";
import type { PlateClass } from "@/data/types";
import { CLASS_LABEL, type WeighbridgeSite } from "@/data/weighbridge";
import { phaseDuration, type Arrival, type Phase } from "./use-live-feed";

/*
 * The simulated camera (plan 5.3): a drawing of the weighbridge gate, not
 * video. A truck drives in, a box appears round its plate in the class
 * colour (green Ardee, amber vendor, red unregistered), and it drives off.
 */

const TRUCK_COLOURS = ["#e5e7eb", "#2563eb", "#ea580c", "#15803d", "#b91c1c", "#ca8a04"];

export function CameraView({
  siteId,
  phase,
  arrival,
  cls,
  now,
  speed,
}: {
  siteId: WeighbridgeSite;
  phase: Phase;
  arrival?: Arrival;
  /** Class of the read, once the detection is saved. */
  cls?: PlateClass | "unread";
  now: number;
  speed: 1 | 5;
}) {
  const site = getSite(siteId);
  const onBridge = phase !== "idle" && phase !== "leaving" && arrival;
  // Off to the right while idle (no transition, so the next truck starts there), centre, then off to the left.
  const x = phase === "idle" ? 760 : phase === "leaving" ? -760 : 0;
  const transition =
    phase === "arriving" ? `transform ${phaseDuration("arriving", speed)}ms cubic-bezier(.2,.7,.3,1)` : phase === "leaving" ? `transform ${phaseDuration("leaving", speed)}ms ease-in` : "none";
  const body = arrival ? TRUCK_COLOURS[hashSeed(arrival.plate) % TRUCK_COLOURS.length] : TRUCK_COLOURS[0];
  const showBox = arrival && (phase === "reading" || phase === "weighing" || phase === "stable");
  const boxColour = phase === "reading" || !cls ? "#ffffff" : CLASS_HEX[cls];
  const label = phase === "reading" || !cls ? "Reading plate…" : cls === "unread" ? `Plate not read · ${Math.round((arrival?.confidence ?? 0) * 100)}%` : `${formatPlate(arrival!.read)} · ${Math.round((arrival?.confidence ?? 0) * 100)}% · ${CLASS_LABEL[cls]}`;

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-neutral-900 text-white">
      <svg viewBox="0 0 640 360" className="absolute inset-0 h-full w-full" role="img" aria-label={onBridge ? `Simulated camera: vehicle on the weighbridge, ${label}` : "Simulated camera: weighbridge empty"}>
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b4656" />
            <stop offset="1" stopColor="#6b7686" />
          </linearGradient>
          <pattern id="hazard" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="16" fill="#facc15" />
            <rect x="8" width="8" height="16" fill="#1f2937" />
          </pattern>
        </defs>
        <rect width="640" height="200" fill="url(#sky)" />
        {/* Shed and gate pillars */}
        <rect x="0" y="120" width="640" height="80" fill="#4b5563" />
        <rect x="30" y="70" width="26" height="160" fill="#9ca3af" />
        <rect x="584" y="70" width="26" height="160" fill="#9ca3af" />
        <rect x="30" y="62" width="580" height="14" fill="#6b7280" />
        <text x="320" y="73" fill="#e5e7eb" fontSize="10" textAnchor="middle" fontFamily="Arial, sans-serif" letterSpacing="2">
          ARDEE ENGINEERING · {site.name.toUpperCase()} WEIGHBRIDGE
        </text>
        {/* Ground and the bridge deck */}
        <rect x="0" y="200" width="640" height="160" fill="#3f3f46" />
        <polygon points="120,330 520,330 470,236 170,236" fill="#52525b" stroke="#71717a" />
        <rect x="120" y="330" width="400" height="10" fill="url(#hazard)" />
        {/* Boom barrier */}
        <rect x="560" y="200" width="12" height="60" fill="#d4d4d8" />
        <rect x="380" y="200" width="186" height="7" fill="#ef4444" />
        <rect x="430" y="200" width="20" height="7" fill="#f8fafc" />
        <rect x="490" y="200" width="20" height="7" fill="#f8fafc" />

        <g style={{ transform: `translateX(${x}px)`, transition }}>
          {arrival && (
            <g>
              {/* Truck seen from the front */}
              <rect x="226" y="108" width="188" height="150" rx="14" fill={body} stroke="#111827" strokeWidth="2" />
              <rect x="240" y="122" width="160" height="62" rx="6" fill="#bfdbfe" stroke="#111827" strokeWidth="2" />
              <line x1="320" y1="122" x2="320" y2="184" stroke="#111827" strokeWidth="2" />
              <rect x="246" y="196" width="148" height="34" rx="4" fill="#1f2937" />
              {[0, 1, 2, 3, 4].map((i) => (
                <rect key={i} x={254 + i * 28} y="202" width="20" height="22" rx="2" fill="#374151" />
              ))}
              <circle cx="244" cy="212" r="9" fill="#fde68a" stroke="#111827" />
              <circle cx="396" cy="212" r="9" fill="#fde68a" stroke="#111827" />
              <rect x="212" y="248" width="216" height="26" rx="4" fill="#4b5563" stroke="#111827" />
              <rect x="210" y="262" width="34" height="58" rx="6" fill="#111827" />
              <rect x="396" y="262" width="34" height="58" rx="6" fill="#111827" />
              {/* Number plate */}
              <rect x="268" y="252" width="104" height="22" rx="3" fill="#fbfbf8" stroke="#111827" />
              <rect x="270" y="254" width="9" height="18" fill="#1e40af" />
              <text
                x="324"
                y="268"
                fill="#111"
                fontSize="13"
                fontWeight="700"
                textAnchor="middle"
                fontFamily="'Arial Narrow', Arial, sans-serif"
                style={arrival.read === "" ? { filter: "blur(2.2px)" } : undefined}
              >
                {formatPlate(arrival.plate)}
              </text>
            </g>
          )}
        </g>

        {showBox && (
          <g>
            <rect
              x="262"
              y="246"
              width="116"
              height="34"
              rx="3"
              fill="none"
              stroke={boxColour}
              strokeWidth="3"
              strokeDasharray={phase === "reading" ? "6 4" : undefined}
              className={phase === "reading" ? "animate-pulse" : undefined}
            />
            <rect x={320 - label.length * 3.4 - 8} y="220" width={label.length * 6.8 + 16} height="22" rx="3" fill={boxColour} opacity={0.95} />
            <text x="320" y="235" fill={boxColour === "#ffffff" ? "#111827" : "#ffffff"} fontSize="11.5" fontWeight="700" textAnchor="middle" fontFamily="Arial, sans-serif">
              {label}
            </text>
          </g>
        )}
      </svg>

      {/* CCTV-style overlay */}
      <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent_0,transparent_2px,rgba(0,0,0,0.06)_3px)]" />
      <div className="absolute top-2 left-3 font-mono text-[11px] text-white/90 drop-shadow">
        ANPR-{site.name.replace("Unit ", "U")} · {site.name} weighbridge
      </div>
      <div className="absolute top-2 right-3 font-mono text-[11px] text-white/90 tabular-nums drop-shadow">{format(now, "dd-MM-yyyy HH:mm:ss")}</div>
      <div className="absolute bottom-2 left-3 flex items-center gap-1.5 rounded bg-black/55 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider">
        <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden /> SIMULATED CAMERA
      </div>
      {phase === "idle" && <div className="absolute inset-x-0 top-[38%] text-center font-mono text-xs text-white/70">Waiting for the next vehicle…</div>}
    </div>
  );
}
