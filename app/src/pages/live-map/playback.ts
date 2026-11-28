import { useEffect, useMemo, useRef, useState } from "react";
import { headingOnTrip, positionOnTrip, type LngLat } from "@/map/geometry";
import type { Trip } from "@/data/types";

/*
 * Route playback for one vehicle (doc 5.1): its trips in the date range,
 * played back to back in time order. Time between trips is skipped, so the
 * marker is always moving along a route. In-progress trips stop at "now".
 */

export interface PlaybackSegment {
  trip: Trip;
  /** Driving time played for this trip (ms): start → end, or start → now. */
  from: number;
  to: number;
  /** Offset of this segment on the playback timeline (ms of driving). */
  offset: number;
}

export interface PlaybackTimeline {
  segments: PlaybackSegment[];
  /** Total driving time on the timeline (ms). */
  total: number;
}

export function buildTimeline(trips: readonly Trip[], now: number): PlaybackTimeline {
  const segments: PlaybackSegment[] = [];
  let offset = 0;
  for (const trip of [...trips].sort((a, b) => a.start - b.start)) {
    if (trip.status === "cancelled" || trip.start > now) continue;
    const to = Math.min(trip.end, now);
    if (to <= trip.start) continue;
    segments.push({ trip, from: trip.start, to, offset });
    offset += to - trip.start;
  }
  return { segments, total: offset };
}

export interface PlaybackFrame {
  segment: PlaybackSegment;
  index: number;
  /** Real clock time the marker is at. */
  time: number;
  lngLat: LngLat;
  heading: number;
}

export function frameAt(tl: PlaybackTimeline, at: number): PlaybackFrame | undefined {
  if (tl.segments.length === 0) return undefined;
  const p = Math.min(Math.max(0, at), tl.total);
  let index = tl.segments.findIndex((s) => p < s.offset + (s.to - s.from));
  if (index < 0) index = tl.segments.length - 1;
  const segment = tl.segments[index];
  const time = Math.min(segment.to, segment.from + (p - segment.offset));
  return { segment, index, time, lngLat: positionOnTrip(segment.trip, time), heading: headingOnTrip(segment.trip, time) };
}

/** Playback speeds: minutes of driving played per second. */
export const SPEED_STEPS = [1, 2, 5, 10, 20, 30, 60, 120] as const;

const TICK_MS = 100;

/** Play / pause / seek state for a timeline. Resets when the timeline changes. */
export function usePlayback(tl: PlaybackTimeline) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(3);
  const speed = SPEED_STEPS[speedIdx];
  const total = useRef(tl.total);
  total.current = tl.total;

  // A new vehicle or range starts again from the beginning, paused.
  useEffect(() => {
    setAt(0);
    setPlaying(false);
  }, [tl]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setAt((a) => {
        const next = a + speed * 60_000 * (TICK_MS / 1000);
        if (next >= total.current) {
          setPlaying(false);
          return total.current;
        }
        return next;
      });
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, speed]);

  const frame = useMemo(() => frameAt(tl, at), [tl, at]);

  return {
    at,
    frame,
    playing,
    speed,
    speedIdx,
    setSpeedIdx,
    seek: (v: number) => setAt(Math.min(Math.max(0, v), tl.total)),
    toggle: () => {
      if (!playing && at >= tl.total) setAt(0);
      setPlaying((p) => !p);
    },
    restart: () => {
      setAt(0);
      setPlaying(false);
    },
  };
}

export type Playback = ReturnType<typeof usePlayback>;
