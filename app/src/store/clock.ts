import { create } from "zustand";

/** One shared clock, so every page agrees on "now". Ticks every 30 seconds. */
export const useClock = create<{ now: number }>(() => ({ now: Date.now() }));

if (typeof window !== "undefined") {
  window.setInterval(() => useClock.setState({ now: Date.now() }), 30_000);
}

/** Now, rounded down to the minute: for derivations that shouldn't rerun every tick. */
export function useMinute(): number {
  return useClock((s) => Math.floor(s.now / 60_000) * 60_000);
}
