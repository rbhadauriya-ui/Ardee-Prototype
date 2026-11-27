import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        // Reads `muted`, not `secondary`, despite the name (kept for shadcn API
        // parity). Every use of this variant in the app is a low-emphasis
        // neutral chip — a status word, a count, a "Detected"/"Custom" tag —
        // never a brand surface. `--secondary` is overridden by tenant branding
        // (see lib/branding-colors.ts), so reading it here would tint every
        // chip with the tenant's brand colour, including chips that carry their
        // own `status-*` dot. `--muted` is byte-identical to `--secondary` in
        // both themes and is never branded, so the fill is unchanged for
        // unbranded tenants and neutral by construction for branded ones.
        // Text is `--foreground`, matching the soft-chip convention in
        // docs/design-system.md (tinted background + `text-foreground`); it is
        // a touch darker than the old `--secondary-foreground` in light mode.
        // NOT `--secondary-foreground`: branding recomputes that against the
        // brand fill, so a yellow brand would force black text onto this dark
        // `muted` chip in dark mode. A brand-tinted *action* is a
        // `Button variant="secondary"`, which still reads `--secondary`.
        secondary:
          "border-transparent bg-muted text-foreground [a&]:hover:bg-muted/90",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground [a&]:hover:bg-destructive/90",
        outline: "text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span";
  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
