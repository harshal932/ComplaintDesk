"use client";

import React from "react";
import {
  AlertOctagon,
  CalendarPlus,
  Flame,
  Gauge,
  Layers,
  TimerOff,
} from "lucide-react";

import { useLanguage } from "@/lib/i18n-context";
import type { DashboardStats } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";

interface PrimaryMetricCard {
  label: string;
  value: number | string;
  dotClass: string;
  Icon: React.ComponentType<{ className?: string }>;
  filter?: Record<string, string>;
}

export function KpiCards({
  stats,
  onMetricClick,
}: {
  stats: DashboardStats;
  onMetricClick?: (filter: Record<string, string>) => void;
}) {
  const { t } = useLanguage();
  const avgResolutionDisplay =
    stats.avg_resolution_hours !== null && stats.avg_resolution_hours !== undefined
      ? `${stats.avg_resolution_hours}h`
      : "—";

  const openComplaintsCount =
    stats.open_complaints !== undefined
      ? stats.open_complaints
      : stats.pending_complaints + stats.in_progress_complaints;

  const primaryCards: PrimaryMetricCard[] = [
    {
      label: t("admin.kpiTotal"),
      value: stats.total_complaints,
      dotClass: "bg-slate-400",
      Icon: Layers,
      filter: {},
    },
    {
      label: t("admin.kpiNewToday"),
      value: stats.new_complaints_today,
      dotClass: "bg-teal",
      Icon: CalendarPlus,
      filter: {},
    },
    {
      label: t("admin.kpiUrgentHigh"),
      value: stats.urgent_and_high_complaints,
      dotClass: "bg-red-500",
      Icon: Flame,
      filter: { priority: "Urgent" },
    },
    {
      label: t("admin.kpiOverdueSla"),
      value: stats.overdue_complaints,
      dotClass: "bg-amber-500",
      Icon: TimerOff,
      filter: { status: "Pending" },
    },
    {
      label: t("admin.kpiAvgResolution"),
      value: avgResolutionDisplay,
      dotClass: "bg-emerald-500",
      Icon: Gauge,
      filter: { status: "Resolved" },
    },
  ];

  const secondaryStrip: Array<{
    label: string;
    value: number;
    emphasis: string;
    filter: Record<string, string>;
  }> = [
    {
      label: "Open Complaints",
      value: openComplaintsCount,
      emphasis: "text-foreground",
      filter: {},
    },
    {
      label: t("admin.kpiPending"),
      value: stats.pending_complaints,
      emphasis: "text-foreground",
      filter: { status: "Pending" },
    },
    {
      label: t("admin.kpiInProgress"),
      value: stats.in_progress_complaints,
      emphasis: "text-teal",
      filter: { status: "In Progress" },
    },
    {
      label: t("admin.kpiResolved"),
      value: stats.resolved_complaints,
      emphasis: "text-emerald-700 dark:text-emerald-400",
      filter: { status: "Resolved" },
    },
    {
      label: t("admin.kpiNeedsReview"),
      value: stats.needs_human_review_complaints,
      emphasis: "text-amber-700 dark:text-amber-400",
      filter: { needs_human_review: "true" },
    },
    {
      label: t("admin.kpiFailedAi"),
      value: stats.failed_processing_complaints,
      emphasis:
        stats.failed_processing_complaints > 0 ? "text-destructive" : "text-muted-foreground",
      filter: { processing_state: "Failed" },
    },
  ];

  return (
    <div className="space-y-3">
      {/* Primary Executive Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {primaryCards.map((card) => {
          const Icon = card.Icon;
          return (
            <Card
              key={card.label}
              className={`gap-0 hover:border-border ${
                onMetricClick ? "cursor-pointer transition-colors hover:border-teal/60" : ""
              }`}
              onClick={onMetricClick && card.filter ? () => onMetricClick(card.filter!) : undefined}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${card.dotClass}`} />
                    <p className="truncate text-xs font-medium text-muted-foreground">
                      {card.label}
                    </p>
                  </div>
                  <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground/75" />
                </div>
                <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {card.value}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Secondary Queue & AI Health Breakdown */}
      <Card className="gap-0">
        <CardContent className="grid grid-cols-2 divide-y divide-border/70 p-0 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          {secondaryStrip.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={onMetricClick ? () => onMetricClick(item.filter) : undefined}
              className={`flex items-center justify-between gap-2 px-4 py-2.5 text-left ${
                onMetricClick ? "cursor-pointer hover:bg-muted/40" : "cursor-default"
              }`}
            >
              <span className="truncate text-xs text-muted-foreground">{item.label}</span>
              <span className={`text-sm font-semibold tabular-nums ${item.emphasis}`}>
                {item.label === t("admin.kpiFailedAi") && stats.failed_processing_complaints > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <AlertOctagon className="h-3.5 w-3.5" />
                    {item.value}
                  </span>
                ) : (
                  item.value
                )}
              </span>
            </button>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
