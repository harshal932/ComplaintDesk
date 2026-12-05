"use client";

import React from "react";
import { Globe, MessageSquareWarning, SmilePlus, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from "recharts";

import type { LanguageCount, SentimentCount, SentimentTrendPoint, ThemeCount } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";

const SENTIMENT_TREND_CONFIG: ChartConfig = {
  negative: { label: "Negative", color: "#dc2626" },
  neutral: { label: "Neutral", color: "#64748b" },
  positive: { label: "Positive", color: "#0d9488" },
};

const SENTIMENT_BAR_CLASS: Record<string, string> = {
  Negative: "[&>[data-slot=progress-indicator]]:bg-red-500",
  Neutral: "[&>[data-slot=progress-indicator]]:bg-slate-400",
  Positive: "[&>[data-slot=progress-indicator]]:bg-emerald-600",
};

export function PlatformSentimentAndThemes({
  bySentiment = [],
  sentimentOverTime = [],
  byLanguage = [],
  topThemes = [],
  avgSentimentScore,
  onNavigateFilter,
}: {
  bySentiment?: SentimentCount[];
  sentimentOverTime?: SentimentTrendPoint[];
  byLanguage?: LanguageCount[];
  topThemes?: ThemeCount[];
  avgSentimentScore?: number | null;
  onNavigateFilter?: (filter: Record<string, string>) => void;
}) {
  const totalSentiment = Math.max(
    1,
    bySentiment.reduce((sum, item) => sum + item.count, 0),
  );
  const hasAnySentiment = bySentiment.some((s) => s.count > 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <SmilePlus className="h-4 w-4 text-teal" />
                Platform Overall Sentiment
              </CardTitle>
              <CardDescription className="mt-1">
                Aggregate sentiment across filtered complaints (click any row to inspect matching records).
              </CardDescription>
            </div>
            {avgSentimentScore !== null && avgSentimentScore !== undefined && (
              <Badge variant={avgSentimentScore < -0.2 ? "destructive" : avgSentimentScore > 0.2 ? "success" : "secondary"}>
                Mean score: {avgSentimentScore > 0 ? "+" : ""}
                {avgSentimentScore.toFixed(2)}
              </Badge>
            )}
          </CardHeader>
          <CardContent>
            {!hasAnySentiment ? (
              <p className="py-4 text-xs text-muted-foreground">
                No analyzed sentiment data for the current filter window.
              </p>
            ) : (
              <ul className="space-y-3">
                {bySentiment.map((item) => {
                  const pct = Math.round((item.count / totalSentiment) * 100);
                  return (
                    <li key={item.sentiment}>
                      <button
                        type="button"
                        onClick={() => onNavigateFilter?.({ sentiment: item.sentiment })}
                        className="w-full cursor-pointer space-y-1.5 rounded-md p-1 text-left transition-colors hover:bg-muted/50"
                      >
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-foreground">{item.sentiment}</span>
                          <span className="tabular-nums text-muted-foreground">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <Progress
                          value={pct}
                          className={SENTIMENT_BAR_CLASS[item.sentiment] || ""}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-teal" />
              Sentiment Trends Over Time
            </CardTitle>
            <CardDescription>
              Daily, weekly, or monthly sentiment shifts from stored complaints.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sentimentOverTime.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">No trend data available yet.</p>
            ) : (
              <ChartContainer config={SENTIMENT_TREND_CONFIG} minHeight={200}>
                <BarChart data={sentimentOverTime} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="negative" stackId="sent" name="Negative" fill="#dc2626" />
                  <Bar dataKey="neutral" stackId="sent" name="Neutral" fill="#64748b" />
                  <Bar
                    dataKey="positive"
                    stackId="sent"
                    name="Positive"
                    fill="#0d9488"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-teal" />
              Complaints by Spoken Language
            </CardTitle>
            <CardDescription>Click a language to open filtered complaints.</CardDescription>
          </CardHeader>
          <CardContent>
            {byLanguage.length === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">No detected languages yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {byLanguage.map((item) => (
                  <button
                    key={item.language}
                    type="button"
                    onClick={() => onNavigateFilter?.({ language: item.language })}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-teal hover:bg-accent"
                  >
                    <span>{item.language}</span>
                    <span className="font-mono text-[11px] text-teal">{item.count}</span>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquareWarning className="h-4 w-4 text-teal" />
              Top Themes &amp; Recurring Issues
            </CardTitle>
            <CardDescription>Click any theme to filter matching complaints.</CardDescription>
          </CardHeader>
          <CardContent>
            {topThemes.length === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">No recurring themes identified yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {topThemes.map((item) => {
                  const [categoryPart] = item.theme.split(" · ");
                  return (
                    <button
                      key={item.theme}
                      type="button"
                      onClick={() =>
                        onNavigateFilter?.(
                          categoryPart ? { category: categoryPart } : { q: item.theme },
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-teal hover:bg-accent"
                    >
                      <span>{item.theme}</span>
                      <span className="font-mono text-[11px] text-teal">{item.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
