"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        // On a narrow screen a long strip scrolls inside itself (`scroll-strip`, globals.css)
        // instead of running off the page. `justify-center-safe`, not `justify-center`: centred
        // content that overflows would push its first tabs out of reach.
        "bg-muted text-muted-foreground scroll-strip inline-flex h-9 w-fit items-center justify-center-safe rounded-lg p-[3px]",
        className
      )}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        // Active fills solid brand — the same language as toggle/ToggleGroup,
        // checkbox and switch use for "on". This deliberately replaces shadcn's
        // raised-pill default, which only works in light: the pill was
        // `bg-background`, and in dark `--background` (0.175) is DARKER than the
        // `bg-muted` track (0.255), so a "raised" surface read as a hole. The
        // shipped patch for that (`dark:bg-input/30`) lands ~0.28 against a
        // 0.255 track — a 0.025 delta, invisible — leaving the blue label as the
        // only signal. Filling with `--primary` stops depending on surface
        // lightness at all, so one rule now covers both themes with no `dark:`
        // fork, and contrast is guaranteed by `--primary-foreground`.
        // Hover stays text-only, per "transient states stay neutral": every
        // neutral surface token is within ~0.02 L of the `bg-muted` track in one
        // theme or the other, so a hover fill is either invisible or inverted.
        "data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-muted-foreground data-[state=inactive]:hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 inline-flex h-[calc(100%-1px)] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-[var(--duration-base)] active:scale-[0.98] focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        "flex-1 outline-none data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-[var(--duration-base)]",
        className
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
