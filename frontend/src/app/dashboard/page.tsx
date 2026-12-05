"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileAudio,
  Inbox,
  Layers,
  Loader2,
  Mic,
  Search,
  Sparkles,
  X,
} from "lucide-react";

import { ApiError, dashboardApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { CustomerDashboardStats } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Alert } from "@/components/ui/Alert";
import { PriorityBadge, ProcessingBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function CustomerDashboardPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [stats, setStats] = useState<CustomerDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user && user.role !== "customer") {
      router.replace("/admin");
    }
  }, [user, router]);

  useEffect(() => {
    if (!user || user.role !== "customer") return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await dashboardApi.getCustomerStats();
        if (active) setStats(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load your dashboard.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  async function runSearch(query: string) {
    const trimmed = query.trim();
    setSearching(true);
    setError(null);
    setActiveQuery(trimmed);
    try {
      const res = await dashboardApi.getCustomerStats(trimmed || undefined);
      setStats(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to search complaints.");
    } finally {
      setSearching(false);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runSearch(searchInput);
  }

  function handleClearSearch() {
    setSearchInput("");
    void runSearch("");
  }

  return (
    <ProtectedRoute allowedRoles={["customer"]}>
      <AppShell
        title={t("cust.dashboardTitle")}
        breadcrumbs={[{ label: t("shell.dashboard") }]}
      >
        <Card className="mb-5">
          <CardContent className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center">
            <form
              onSubmit={handleSearchSubmit}
              role="search"
              aria-label="Search customer complaints"
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t("cust.searchPlaceholder")}
                  aria-label="Search complaints"
                  className="pl-9"
                />
              </div>
              <Button type="submit" size="sm" loading={searching}>
                <Search className="h-3.5 w-3.5" />
                {t("cust.searchBtn")}
              </Button>
              {(activeQuery || searchInput) && (
                <Button type="button" variant="outline" size="sm" onClick={handleClearSearch}>
                  <X className="h-3.5 w-3.5" />
                  {t("cust.clearBtn")}
                </Button>
              )}
            </form>
            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <Button variant="teal" size="sm" asChild>
                <Link href="/submit">
                  <Mic className="h-3.5 w-3.5" />
                  {t("cust.recordAudio")}
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/submit">
                  <FileAudio className="h-3.5 w-3.5" />
                  {t("cust.submitComplaint")}
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {loading && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Card key={idx}>
                  <CardContent className="space-y-2 p-4">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-7 w-12" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card>
              <CardContent className="space-y-3 p-5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
          </div>
        )}

        {error && <Alert kind="error">{error}</Alert>}

        {stats && !loading && (
          <div className="space-y-6">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="gap-0">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                        {t("cust.totalSubmitted")}
                      </span>
                      <Layers className="h-4 w-4 text-muted-foreground/75" />
                    </div>
                    <p className="mt-2.5 text-2xl font-semibold tabular-nums text-foreground">
                      {stats.total_complaints}
                    </p>
                  </CardContent>
                </Card>
                <Card className="gap-0">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        {t("cust.pending")}
                      </span>
                      <Clock className="h-4 w-4 text-muted-foreground/75" />
                    </div>
                    <p className="mt-2.5 text-2xl font-semibold tabular-nums text-foreground">
                      {stats.pending_complaints}
                    </p>
                  </CardContent>
                </Card>
                <Card className="gap-0">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-teal" />
                        {t("cust.inProgress")}
                      </span>
                      <Loader2 className="h-4 w-4 text-teal" />
                    </div>
                    <p className="mt-2.5 text-2xl font-semibold tabular-nums text-foreground">
                      {stats.in_progress_complaints}
                    </p>
                  </CardContent>
                </Card>
                <Card className="gap-0">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {t("cust.resolved")}
                      </span>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <p className="mt-2.5 text-2xl font-semibold tabular-nums text-foreground">
                      {stats.resolved_complaints}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card className="gap-0">
                <CardContent className="grid grid-cols-1 divide-y divide-border/70 p-0 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                  <div className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-teal" />
                      {t("cust.aiProcessing")}
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {stats.processing_in_flight}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                      {t("cust.failedAnalysis")}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        stats.processing_failed > 0 ? "text-destructive" : "text-muted-foreground"
                      }`}
                    >
                      {stats.processing_failed}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle>
                    {activeQuery
                      ? t("cust.matchingSubmissions", { query: activeQuery })
                      : t("cust.recentSubmissions")}
                  </CardTitle>
                  <CardDescription className="mt-1">{t("cust.recentDesc")}</CardDescription>
                </div>
                <Button variant="link" size="sm" asChild className="px-0">
                  <Link href="/complaints">
                    {t("cust.viewAllComplaints")}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>

              <CardContent className="p-0">
                {stats.recent_complaints.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon={Inbox}
                      title={
                        activeQuery ? t("cust.noMatchingTitle") : t("cust.noComplaintsTitle")
                      }
                      description={
                        activeQuery ? t("cust.noMatchingDesc") : t("cust.noComplaintsDesc")
                      }
                      action={
                        activeQuery ? (
                          <Button variant="outline" size="sm" onClick={handleClearSearch}>
                            {t("cust.clearSearch")}
                          </Button>
                        ) : (
                          <Button variant="teal" size="sm" asChild>
                            <Link href="/submit">
                              <Mic className="h-3.5 w-3.5" />
                              {t("cust.recordCta")}
                            </Link>
                          </Button>
                        )
                      }
                    />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{t("list.colId")}</TableHead>
                        <TableHead>{t("list.colProduct")}</TableHead>
                        <TableHead>{t("list.colSummary")}</TableHead>
                        <TableHead>{t("list.colPriority")}</TableHead>
                        <TableHead>{t("list.colStatus")}</TableHead>
                        <TableHead>{t("list.colProcessing")}</TableHead>
                        <TableHead>{t("list.colSubmitted")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {stats.recent_complaints.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-mono">
                            <Link
                              href={`/complaints/${item.id}`}
                              className="font-medium text-teal hover:underline"
                            >
                              {item.id.slice(0, 8)}
                            </Link>
                          </TableCell>
                          <TableCell className="font-medium text-foreground">
                            {item.product || "—"}
                          </TableCell>
                          <TableCell className="max-w-xs text-muted-foreground">
                            <p className="line-clamp-1">
                              {item.summary || item.original_filename}
                            </p>
                          </TableCell>
                          <TableCell>
                            <PriorityBadge priority={item.priority} />
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={item.complaint_status} />
                          </TableCell>
                          <TableCell>
                            <ProcessingBadge state={item.processing_state} />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {new Date(item.created_at).toLocaleDateString()}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
