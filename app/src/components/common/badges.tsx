import type { ReactNode } from "react";
import type { PlateClass, Severity, SignalStatus } from "@/data/types";
import { cn } from "@/lib/utils";
import type { Tone } from "./stat-card";

const TONE: Record<Tone, string> = {
  neutral: "bg-status-neutral-soft text-status-neutral",
  info: "bg-status-info-soft text-status-info",
  success: "bg-status-success-soft text-status-success",
  warning: "bg-status-warning-soft text-[oklch(0.45_0.1_80)]",
  high: "bg-status-high-soft text-status-high",
  danger: "bg-status-danger-soft text-status-danger",
};

/** A small coloured chip with a dot. */
export function Pill({ tone = "neutral", children, className, dot = true }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export const SEVERITY_TONE: Record<Severity, Tone> = { critical: "danger", high: "high", medium: "warning", low: "info" };
export const SEVERITY_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Pill tone={SEVERITY_TONE[severity]}>{SEVERITY_LABEL[severity]}</Pill>;
}

export const STATUS_LABEL: Record<SignalStatus, string> = { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" };
const STATUS_TONE: Record<SignalStatus, Tone> = { open: "danger", acknowledged: "warning", resolved: "success" };

export function SignalStatusBadge({ status }: { status: SignalStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
}

export const CLASS_TONE: Record<PlateClass | "unread", Tone> = {
  ardee: "success",
  vendor: "warning",
  visitor: "neutral",
  unregistered: "danger",
  unread: "neutral",
};

/** Hex colours for boxes drawn on the simulated camera (SVG needs plain colours). */
export const CLASS_HEX: Record<PlateClass | "unread", string> = {
  ardee: "#1f9d74",
  vendor: "#d99a0b",
  visitor: "#6b7280",
  unregistered: "#d4372c",
  unread: "#6b7280",
};
