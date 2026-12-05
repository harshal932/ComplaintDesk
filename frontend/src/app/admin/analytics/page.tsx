"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Shield, Users } from "lucide-react";

import { ApiError, dashboardApi, usersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { AgentWorkload, AuditLogItem, DashboardStats } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { CategoryPriorityCharts } from "@/components/dashboard/CategoryPriorityCharts";
import { ComplaintsTrendChart } from "@/components/dashboard/ComplaintsTrendChart";
import { KpiCards } from "@/components/dashboard/KpiCards";
import { PlatformSentimentAndThemes } from "@/components/dashboard/PlatformSentimentAndThemes";

const AUDIT_ACTIONS = [
  "",
  "complaint.submitted",
  "complaint.ai_completed",
  "complaint.ai_failed",
  "complaint.ai_reviewed",
  "complaint.ai_reanalyzed",
  "complaint.transcript_edited",
  "complaint.transcript_shared",
  "complaint.transcript_exported",
  "complaint.reply_drafted",
  "complaint.reply_emailed",
  "complaint.status_updated",
  "complaint.assigned",
  "complaint.note_added",
  "complaint.retried",
  "complaints.exported_csv",
  "auth.admin_registered",
  "settings.updated",
  "user.agent_created",
  "user.updated",
];

export default function AdminAnalyticsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [days, setDays] = useState(30);
  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly">("daily");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [sentimentFilter, setSentimentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [productFilter, setProductFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [workload, setWorkload] = useState<AgentWorkload[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    if (!user || user.role !== "admin") return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [statsRes, workloadRes, logsRes] = await Promise.all([
          dashboardApi.getStats({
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
          }),
          usersApi.getAgentsWorkload(),
          dashboardApi.getAuditLogs({
            limit: 60,
            action: actionFilter || undefined,
          }),
        ]);
        if (active) {
          setStats(statsRes);
          setWorkload(workloadRes);
          setAuditLogs(logsRes);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load admin analytics.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [
    user,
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
    actionFilter,
  ]);

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <AppShell
        title={t("analytics.title")}
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: t("nav.analytics") }]}
      >
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <NativeSelect
            aria-label="Analytics window"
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
            aria-label="Analytics granularity"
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
            aria-label="Analytics from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 w-auto text-xs"
          />
          <Input
            type="date"
            aria-label="Analytics to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 w-auto text-xs"
          />
          <NativeSelect
            aria-label="Analytics category"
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
            aria-label="Analytics priority"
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
            aria-label="Analytics sentiment"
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
            aria-label="Analytics status"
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
            aria-label="Analytics language"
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
            aria-label="Analytics product"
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

        {loading && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        )}
        {error && <Alert kind="error">{error}</Alert>}

        {stats && !loading && (
          <div className="space-y-6">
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

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-teal" />
                    {t("analytics.workloadTitle")}
                  </CardTitle>
                  <CardDescription className="mt-1">{t("analytics.workloadDesc")}</CardDescription>
                </div>
                <Button variant="link" size="sm" asChild className="px-0">
                  <Link href="/admin/users">
                    {t("analytics.manageAgents")}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {workload.length === 0 ? (
                  <p className="p-5 text-xs text-muted-foreground">{t("analytics.noWorkload")}</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{t("list.colAgent")}</TableHead>
                        <TableHead>{t("list.colStatus")}</TableHead>
                        <TableHead>{t("cust.totalSubmitted")}</TableHead>
                        <TableHead>{t("admin.kpiPending")}</TableHead>
                        <TableHead>{t("admin.kpiInProgress")}</TableHead>
                        <TableHead>{t("admin.kpiOverdueSla")}</TableHead>
                        <TableHead>{t("admin.kpiResolved")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {workload.map((agent) => (
                        <TableRow key={agent.id}>
                          <TableCell>
                            <p className="font-medium text-foreground">{agent.name}</p>
                            <p className="text-[11px] text-muted-foreground">{agent.email}</p>
                          </TableCell>
                          <TableCell>
                            <Badge variant={agent.is_active ? "success" : "destructive"}>
                              {agent.is_active ? t("users.active") : t("users.disabled")}
                            </Badge>
                          </TableCell>
                          <TableCell className="tabular-nums font-semibold text-foreground">
                            {agent.assigned_count}
                          </TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">
                            {agent.pending_count}
                          </TableCell>
                          <TableCell className="tabular-nums font-medium text-teal">
                            {agent.in_progress_count}
                          </TableCell>
                          <TableCell className="tabular-nums font-semibold text-destructive">
                            {agent.overdue_count}
                          </TableCell>
                          <TableCell className="tabular-nums text-emerald-700 dark:text-emerald-400">
                            {agent.resolved_count}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-teal" />
                    {t("analytics.auditTitle")}
                  </CardTitle>
                  <CardDescription className="mt-1">{t("analytics.auditDesc")}</CardDescription>
                </div>
                <NativeSelect
                  aria-label="Filter audit action"
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="h-8 w-auto min-w-[180px] text-xs"
                >
                  <option value="">{t("analytics.allAuditActions")}</option>
                  {AUDIT_ACTIONS.filter(Boolean).map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </NativeSelect>
              </CardHeader>
              <CardContent>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("analytics.noAudit")}</p>
                ) : (
                  <ul className="divide-y divide-border text-xs">
                    {auditLogs.map((log) => (
                      <li
                        key={log.id}
                        className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {log.action}
                            </Badge>
                            <span className="font-medium text-foreground">{log.actor_name}</span>
                            {log.complaint_id && (
                              <Link
                                href={`/admin/complaints/${log.complaint_id}`}
                                className="font-mono text-teal hover:underline"
                              >
                                #{log.complaint_id.slice(0, 8)}
                              </Link>
                            )}
                          </div>
                          {log.details && <p className="text-muted-foreground">{log.details}</p>}
                        </div>
                        <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                          {new Date(log.created_at).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
