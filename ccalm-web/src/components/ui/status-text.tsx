import type * as React from "react";

import { cn } from "cn";

export type StatusTone = "primary" | "warning" | "danger" | "muted";

const TONE_CLASSES: Record<StatusTone, string> = {
  primary: "text-primary",
  warning: "text-amber-600",
  danger: "text-destructive",
  muted: "text-muted-foreground",
};

export function StatusText({
  tone = "muted",
  className,
  ...props
}: React.ComponentProps<"span"> & { tone?: StatusTone }) {
  return (
    <span
      className={cn(
        "inline text-sm whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
