"use client";

import React from "react";
import { TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { useLanguage } from "@/lib/i18n-context";
import type { TimeSeriesPoint } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const TREND_CONFIG: ChartConfig = {
  count: {
    label: "Submissions",
    color: "var(--teal)",
  },
};

export function ComplaintsTrendChart({ data }: { data: TimeSeriesPoint[] }) {
  const { t } = useLanguage();
  const trendConfig: ChartConfig = {
    count: {
      label: t("cust.totalSubmitted"),
      color: "var(--teal)",
    },
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-teal" />
            {t("chart.trendTitle")}
          </CardTitle>
          <CardDescription className="mt-1">{t("chart.trendDesc")}</CardDescription>
        </div>
      </CardHeader>

      <CardContent>
        {data.length === 0 ? (
          <p className="py-6 text-xs text-muted-foreground">{t("chart.noTrendData")}</p>
        ) : (
          <ChartContainer config={trendConfig} minHeight={220} className="pt-2">
            <AreaChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="complaintsTrendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--teal)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--teal)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                minTickGap={20}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                type="monotone"
                dataKey="count"
                name="Complaints"
                stroke="var(--teal)"
                strokeWidth={2}
                fill="url(#complaintsTrendFill)"
              />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
