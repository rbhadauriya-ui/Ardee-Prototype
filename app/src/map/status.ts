import type { LiveStatus } from "@/data/types";
import type { Tone } from "@/components/common/stat-card";

/** Shared look for vehicle live status (doc 5.1 "distinct markers/legend"). */
export const STATUS_LABEL: Record<LiveStatus, string> = {
  moving: "Moving",
  stopped: "Stopped",
  idle: "Idle",
  offline: "Offline",
  no_gps: "No GPS",
};

/** Plain colours for map markers (canvas / SVG need hex). */
export const STATUS_HEX: Record<LiveStatus, string> = {
  moving: "#1f9d74",
  stopped: "#d4372c",
  idle: "#d99a0b",
  offline: "#6b7280",
  no_gps: "#9ca3af",
};

export const STATUS_TONE: Record<LiveStatus, Tone> = {
  moving: "success",
  stopped: "danger",
  idle: "warning",
  offline: "neutral",
  no_gps: "neutral",
};

/** Free light basemap, no key. Needs internet. */
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
