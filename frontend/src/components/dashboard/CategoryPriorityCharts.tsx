"use client";

import React from "react";
import { CheckCircle2, Flame, FolderKanban, Package } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";

import { useLanguage } from "@/lib/i18n-context";
import type { CategoryCount, PriorityCount, ProductCount, StatusCount } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";

const PRIORITY_COLORS: Record<string, string> = {
  Urgent: "#dc2626",
  High: "#f97316",
  Medium: "#f59e0b",
  Low: "#64748b",
  Unassigned: "#94a3b8",
};

const STATUS_BAR_CLASSES: Record<string, string> = {
  Pending: "[&>[data-slot=progress-indicator]]:bg-amber-500",
  "In Progress": "[&>[data-slot=progress-indicator]]:bg-teal",
  Resolved: "[&>[data-slot=progress-indicator]]:bg-emerald-600",
};

const CATEGORY_CHART_CONFIG: ChartConfig = {
  count: {
    label: "Complaints",
    color: "var(--teal)",
  },
};

export function CategoryPriorityCharts({
  byCategory,
  byPriority,
  byStatus = [],
  byProduct = [],
  onNavigateFilter,
}: {
  byCategory: CategoryCount[];
  byPriority: PriorityCount[];
  byStatus?: StatusCount[];
  byProduct?: ProductCount[];
  onNavigateFilter?: (filter: Record<string, string>) => void;
}) {
  const { t, tStatus, tPriority } = useLanguage();
  const maxStat = Math.max(1, ...byStatus.map((s) => s.count));
  const maxProd = Math.max(1, ...byProduct.map((p) => p.count));
  const translatedPriority = byPriority.map((item) => ({
    ...item,
    priorityLabel: tPriority(item.priority),
  }));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-teal" />
            {t("chart.byCategory")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {byCategory.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">{t("chart.noCategoryData")}</p>
          ) : (
            <ChartContainer config={CATEGORY_CHART_CONFIG} minHeight={200}>
              <BarChart data={byCategory} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                />
                <YAxis
                  dataKey="category"
                  type="category"
                  width={110}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--foreground)", fontSize: 11 }}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="count"
                  name="Complaints"
                  fill="var(--teal)"
                  radius={[0, 4, 4, 0]}
                  className={onNavigateFilter ? "cursor-pointer" : ""}
                  onClick={(entry) => {
                    const payload = (entry as unknown as { payload?: { category?: string } })?.payload;
                    if (onNavigateFilter && typeof payload?.category === "string") {
                      onNavigateFilter({ category: payload.category });
                    }
                  }}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-teal" />
            {t("chart.byPriority")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {byPriority.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">{t("chart.noPriorityData")}</p>
          ) : (
            <ChartContainer config={CATEGORY_CHART_CONFIG} minHeight={200}>
              <BarChart data={translatedPriority} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="priorityLabel"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--foreground)", fontSize: 11 }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="count"
                  name="Complaints"
                  radius={[4, 4, 0, 0]}
                  className={onNavigateFilter ? "cursor-pointer" : ""}
                  onClick={(entry) => {
                    const payload = (entry as unknown as { payload?: { priority?: string } })?.payload;
                    if (
                      onNavigateFilter &&
                      typeof payload?.priority === "string" &&
                      payload.priority !== "Unassigned"
                    ) {
                      onNavigateFilter({ priority: payload.priority });
                    }
                  }}
                >
                  {byPriority.map((item) => (
                    <Cell
                      key={item.priority}
                      fill={PRIORITY_COLORS[item.priority] || "var(--chart-2)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-teal" />
            {t("chart.statusDist")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {byStatus.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">{t("chart.noStatusData")}</p>
          ) : (
            <ul className="space-y-3">
              {byStatus.map((item) => (
                <li key={item.status}>
                  <button
                    type="button"
                    onClick={() => onNavigateFilter?.({ status: item.status })}
                    className={`w-full space-y-1.5 rounded p-0.5 text-left ${
                      onNavigateFilter ? "cursor-pointer hover:bg-muted/40" : "cursor-default"
                    }`}
                  >
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-foreground">{tStatus(item.status)}</span>
                      <span className="tabular-nums text-muted-foreground">{item.count}</span>
                    </div>
                    <Progress
                      value={Math.round((item.count / maxStat) * 100)}
                      className={STATUS_BAR_CLASSES[item.status] || ""}
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-4 w-4 text-teal" />
            {t("chart.recurringProducts")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {byProduct.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">{t("chart.noProductData")}</p>
          ) : (
            <ul className="space-y-3">
              {byProduct.map((item) => (
                <li key={item.product}>
                  <button
                    type="button"
                    onClick={() => onNavigateFilter?.({ product: item.product })}
                    className={`w-full space-y-1.5 rounded p-0.5 text-left ${
                      onNavigateFilter ? "cursor-pointer hover:bg-muted/40" : "cursor-default"
                    }`}
                  >
                    <div className="flex justify-between text-xs">
                      <span className="truncate pr-2 font-medium text-foreground">{item.product}</span>
                      <span className="tabular-nums text-muted-foreground">{item.count}</span>
                    </div>
                    <Progress
                      value={Math.round((item.count / maxProd) * 100)}
                      className="[&>[data-slot=progress-indicator]]:bg-primary"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
