"use client";

import * as React from "react";
import * as RechartsPrimitive from "recharts";

import { cn } from "@/lib/utils";

export type ChartConfig = {
  [key: string]: {
    label?: React.ReactNode;
    color?: string;
  };
};

/**
 * shadcn/ui ChartContainer injecting --color-* CSS variables for Recharts series and rendering a responsive wrapper.
 */
export function ChartContainer({
  id,
  className,
  children,
  config,
  minHeight = 220,
}: {
  id?: string;
  className?: string;
  config: ChartConfig;
  minHeight?: number;
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>["children"];
}) {
  const uniqueId = React.useId();
  const chartId = `chart-${id || uniqueId.replace(/:/g, "")}`;

  const styleVars: React.CSSProperties = {};
  for (const [key, value] of Object.entries(config)) {
    if (value.color) {
      (styleVars as Record<string, string>)[`--color-${key}`] = value.color;
    }
  }

  return (
    <div
      data-chart={chartId}
      style={{ ...styleVars, minHeight }}
      className={cn("w-full text-xs", className)}
    >
      <RechartsPrimitive.ResponsiveContainer width="100%" height={minHeight}>
        {children}
      </RechartsPrimitive.ResponsiveContainer>
    </div>
  );
}

export const ChartTooltip = RechartsPrimitive.Tooltip;

export function ChartTooltipContent({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number | string;
    color?: string;
    payload?: Record<string, unknown>;
  }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {label && <p className="mb-1 font-semibold text-foreground">{label}</p>}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={`${entry.name || idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || "var(--teal)" }}
              />
              {entry.name || "Count"}
            </span>
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
