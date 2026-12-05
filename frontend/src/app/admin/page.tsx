"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, AlertOctagon, ArrowRight, Eye, FileAudio, LayoutDashboard, ListChecks, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { ApiError, complaintsApi, dashboardApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { DashboardStats } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Alert } from "@/components/ui/Alert";
import { PriorityBadge, ProcessingBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ComplaintQuickViewDialog } from "@/components/complaints/ComplaintQuickViewDialog";
import { ComplaintsListView } from "@/components/complaints/ComplaintsListView";
import { CategoryPriorityCharts } from "@/components/dashboard/CategoryPriorityCharts";
import { ComplaintsTrendChart } from "@/components/dashboard/ComplaintsTrendChart";
import { KpiCards } from "@/components/dashboard/KpiCards";
import { PlatformSentimentAndThemes } from "@/components/dashboard/PlatformSentimentAndThemes";

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const { t, tStatus } = useLanguage();
  const router = useRouter();
  const [days, setDays] = useState(14);
  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly">("daily");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [sentimentFilter, setSentimentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [productFilter, setProductFilter] = useState("");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [quickViewId, setQuickViewId] = useState<string | null>(null);

  function buildStatsQuery() {
    const hasCustomFilters =
      granularity !== "daily" ||
      dateFrom ||
      dateTo ||
      categoryFilter ||
      priorityFilter ||
      sentimentFilter ||
      statusFilter ||
      languageFilter ||
      productFilter.trim();

    if (!hasCustomFilters) {
      return days;
    }
    return {
      days,
      granularity,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      category: categoryFilter || undefined,
      priority: priorityFilter || undefined,
      sentiment: sentimentFilter || undefined,
      status: statusFilter || undefined,
      language: languageFilter || undefined,
      product: productFilter.trim() || undefined,
    };
  }

  function handleNavigateFilteredList(extra: Record<string, string>) {
    const sp = new URLSearchParams();
    if (dateFrom) sp.set("date_from", dateFrom);
    if (dateTo) sp.set("date_to", dateTo);
    if (categoryFilter) sp.set("category", categoryFilter);
    if (priorityFilter) sp.set("priority", priorityFilter);
    if (sentimentFilter) sp.set("sentiment", sentimentFilter);
    if (statusFilter) sp.set("status", statusFilter);
    if (languageFilter) sp.set("language", languageFilter);
    if (productFilter.trim()) sp.set("product", productFilter.trim());
    Object.entries(extra).forEach(([k, v]) => {
      if (v) sp.set(k, v);
    });
    const qs = sp.toString();
    router.push(`/admin/complaints${qs ? `?${qs}` : ""}`);
  }

  useEffect(() => {
    if (!user || (user.role !== "admin" && user.role !== "support_agent")) {
      return;
    }
    let active = true;
    async function loadStats() {
      setLoading(true);
      setError(null);
      try {
        const res = await dashboardApi.getStats(buildStatsQuery());
        if (active) setStats(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load dashboard metrics.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadStats();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    days,
    granularity,
    dateFrom,
    dateTo,
    categoryFilter,
    priorityFilter,
    sentimentFilter,
    statusFilter,
    languageFilter,
    productFilter,
    user,
  ]);

  async function handleRetryFailure(complaintId: string) {
    setRetryingId(complaintId);
    try {
      await complaintsApi.retryProcessing(complaintId);
      const updated = await dashboardApi.getStats(buildStatsQuery());
      setStats(updated);
      toast.success("Retrying AI analysis pipeline.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to retry AI job.");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <ProtectedRoute allowedRoles={["support_agent", "admin"]}>
      <AppShell
        title={t("admin.dashboardTitle")}
        breadcrumbs={[{ label: "Admin" }, { label: t("shell.dashboard") }]}
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-card px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="dashboard-days" className="text-xs font-medium text-muted-foreground">
              {t("admin.window")}
            </label>
            <NativeSelect
              id="dashboard-days"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="h-8 w-auto text-xs"
            >
              <option value={7}>{t("admin.lastDays", { days: 7 })}</option>
              <option value={14}>{t("admin.lastDays", { days: 14 })}</option>
              <option value={30}>{t("admin.lastDays", { days: 30 })}</option>
              <option value={90}>{t("admin.lastDays", { days: 90 })}</option>
            </NativeSelect>
            <NativeSelect
              aria-label="Trend granularity"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as "daily" | "weekly" | "monthly")}
              className="h-8 w-auto text-xs"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </NativeSelect>
            <Input
              type="date"
              aria-label="Filter from date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 w-auto text-xs"
            />
            <Input
              type="date"
              aria-label="Filter to date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 w-auto text-xs"
            />
            <NativeSelect
              aria-label="Filter dashboard category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 w-auto text-xs"
            >
              <option value="">All categories</option>
              <option value="Delivery">Delivery</option>
              <option value="Payment">Payment</option>
              <option value="Product Quality">Product Quality</option>
              <option value="Technical Issue">Technical Issue</option>
              <option value="Refund">Refund</option>
              <option value="Account">Account</option>
              <option value="Other">Other</option>
            </NativeSelect>
            <NativeSelect
              aria-label="Filter dashboard priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-8 w-auto text-xs"
            >
              <option value="">All priorities</option>
              <option value="Urgent">Urgent</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </NativeSelect>
            <NativeSelect
              aria-label="Filter dashboard sentiment"
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="h-8 w-auto text-xs"
            >
              <option value="">All sentiments</option>
              <option value="Negative">Negative</option>
              <option value="Neutral">Neutral</option>
              <option value="Positive">Positive</option>
            </NativeSelect>
            <NativeSelect
              aria-label="Filter dashboard status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 w-auto text-xs"
            >
              <option value="">All statuses</option>
              <option value="New">New</option>
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Waiting for Customer">Waiting for Customer</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </NativeSelect>
            <NativeSelect
              aria-label="Filter dashboard language"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="h-8 w-auto text-xs"
            >
              <option value="">All languages</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
              <option value="Marathi">Marathi</option>
              <option value="Hinglish">Hinglish</option>
              <option value="Spanish">Spanish</option>
              <option value="French">French</option>
            </NativeSelect>
            <Input
              type="text"
              aria-label="Filter dashboard product"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              placeholder="Product..."
              className="h-8 w-32 text-xs"
            />
            {(dateFrom ||
              dateTo ||
              categoryFilter ||
              priorityFilter ||
              sentimentFilter ||
              statusFilter ||
              languageFilter ||
              productFilter ||
              granularity !== "daily") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setGranularity("daily");
                  setDateFrom("");
                  setDateTo("");
                  setCategoryFilter("");
                  setPriorityFilter("");
                  setSentimentFilter("");
                  setStatusFilter("");
                  setLanguageFilter("");
                  setProductFilter("");
                }}
              >
                {t("admin.clearDates")}
              </Button>
            )}
          </div>
        </div>

        {loading && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, idx) => (
                <Card key={idx}>
                  <CardContent className="space-y-2 p-4">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-7 w-14" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <Skeleton className="h-60 w-full rounded-xl" />
          </div>
        )}

        {error && <Alert kind="error">{error}</Alert>}

        {stats && !loading && (
          <Tabs defaultValue="overview" className="space-y-5">
            <TabsList className="w-fit">
              <TabsTrigger value="overview">
                <LayoutDashboard className="h-3.5 w-3.5" />
                {t("admin.tabOverview")}
              </TabsTrigger>
              <TabsTrigger value="queue">
                <ListChecks className="h-3.5 w-3.5" />
                {t("admin.tabQueue")}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-6">
              <KpiCards stats={stats} onMetricClick={handleNavigateFilteredList} />
              <ComplaintsTrendChart data={stats.complaints_over_time} />
              <PlatformSentimentAndThemes
                bySentiment={stats.by_sentiment}
                sentimentOverTime={stats.sentiment_over_time}
                byLanguage={stats.by_language}
                topThemes={stats.top_themes}
                avgSentimentScore={stats.avg_sentiment_score}
                onNavigateFilter={handleNavigateFilteredList}
              />
              <CategoryPriorityCharts
                byCategory={stats.by_category}
                byPriority={stats.by_priority}
                byStatus={stats.by_status}
                byProduct={stats.by_product}
                onNavigateFilter={handleNavigateFilteredList}
              />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2">
                      <FileAudio className="h-4 w-4 text-teal" />
                      {t("admin.recentSubmissions")}
                    </CardTitle>
                    <Button variant="link" size="sm" asChild className="px-0">
                      <Link href="/admin/complaints">
                        {t("admin.openQueue")}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </CardHeader>
                  <CardContent>
                    {stats.recent_submissions.length === 0 ? (
                      <p className="text-xs text-muted-foreground">{t("admin.noSubmissions")}</p>
                    ) : (
                      <ul className="divide-y divide-border text-xs">
                        {stats.recent_submissions.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/admin/complaints/${item.id}`}
                                className="font-mono font-medium text-teal hover:underline"
                              >
                                {item.id.slice(0, 8)}
                              </Link>
                              <p className="truncate text-foreground/90">
                                {item.product || item.original_filename} · {item.customer_name}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <PriorityBadge priority={item.priority} />
                              <StatusBadge status={item.complaint_status} />
                              <ProcessingBadge state={item.processing_state} />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Quick view ${item.id.slice(0, 8)}`}
                                onClick={() => setQuickViewId(item.id)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span className="sr-only">Quick view</span>
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <AlertOctagon className="h-4 w-4 text-destructive" />
                      {t("admin.processingFailures")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {stats.recent_failures.length === 0 ? (
                      <p className="text-xs text-muted-foreground">{t("admin.noFailures")}</p>
                    ) : (
                      <ul className="divide-y divide-border text-xs">
                        {stats.recent_failures.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0">
                              <Link
                                href={`/admin/complaints/${item.id}`}
                                className="font-mono font-medium text-teal hover:underline"
                              >
                                {item.id.slice(0, 8)}
                              </Link>
                              <p className="truncate text-destructive">
                                {item.processing_error || "AI processing failed"}
                              </p>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              loading={retryingId === item.id}
                              onClick={() => void handleRetryFailure(item.id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              {t("admin.retry")}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-teal" />
                    {t("admin.recentActivity")}
                  </CardTitle>
                  <Button variant="link" size="sm" asChild className="px-0">
                    <Link href="/admin/complaints">
                      {t("admin.openComplaintsQueue")}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  {stats.recent_activity.length === 0 ? (
                    <p className="p-5 text-xs text-muted-foreground">{t("admin.noRecentUpdates")}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>{t("admin.colComplaint")}</TableHead>
                          <TableHead>{t("list.colProduct")}</TableHead>
                          <TableHead>{t("admin.colTransition")}</TableHead>
                          <TableHead>{t("admin.colUpdatedBy")}</TableHead>
                          <TableHead>{t("admin.colTimestamp")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {stats.recent_activity.map((item, idx) => (
                          <TableRow key={`${item.complaint_id}-${idx}`}>
                            <TableCell className="font-mono">
                              <Link
                                href={`/admin/complaints/${item.complaint_id}`}
                                className="font-medium text-teal hover:underline"
                              >
                                {item.complaint_id.slice(0, 8)}
                              </Link>
                            </TableCell>
                            <TableCell className="text-foreground/90">
                              {item.product || "—"}
                            </TableCell>
                            <TableCell className="font-medium text-foreground">
                              {item.previous_status
                                ? `${tStatus(item.previous_status)} → ${tStatus(item.new_status)}`
                                : tStatus(item.new_status)}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {item.changed_by_name}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {new Date(item.created_at).toLocaleString()}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="queue">
              <ComplaintsListView
                detailBasePath="/admin/complaints"
                enableInlineAssignment={user?.role === "admin"}
                enableCsvExport={false}
              />
            </TabsContent>
          </Tabs>
        )}

        <ComplaintQuickViewDialog
          complaintId={quickViewId}
          detailBasePath="/admin/complaints"
          onClose={() => setQuickViewId(null)}
        />
      </AppShell>
    </ProtectedRoute>
  );
}
