"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Clock, Eye, Mic } from "lucide-react";
import { toast } from "sonner";

import { ApiError, complaintsApi, usersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type {
  ComplaintPriority,
  ComplaintQueryParams,
  ComplaintSentiment,
  ComplaintStatus,
  ComplaintSummary,
  PaginatedResponse,
  ProcessingState,
  User,
} from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { Badge, PriorityBadge, ProcessingBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { NativeSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ComplaintFilters } from "@/components/complaints/ComplaintFilters";
import { ComplaintQuickViewDialog } from "@/components/complaints/ComplaintQuickViewDialog";
import { ExportCsvButton } from "@/components/complaints/ExportCsvButton";

const DEFAULT_FILTERS: ComplaintQueryParams = {
  page: 1,
  page_size: 10,
  q: "",
  product: "",
  category: "",
  priority: "",
  sentiment: "",
  language: "",
  status: "",
  processing_state: "",
  assigned_agent_id: "",
  needs_human_review: "",
  date_from: "",
  date_to: "",
  sort_by: "created_at",
  sort_dir: "desc",
};

function readInitialFiltersFromUrl(): ComplaintQueryParams {
  if (typeof window === "undefined") {
    return DEFAULT_FILTERS;
  }
  const sp = new URLSearchParams(window.location.search);
  const reviewParam = sp.get("needs_human_review");
  return {
    ...DEFAULT_FILTERS,
    q: sp.get("q") || "",
    product: sp.get("product") || "",
    category: sp.get("category") || "",
    priority: (sp.get("priority") || "") as ComplaintPriority | "",
    sentiment: (sp.get("sentiment") || "") as ComplaintSentiment | "",
    language: sp.get("language") || "",
    status: (sp.get("status") || "") as ComplaintStatus | "",
    processing_state: (sp.get("processing_state") || "") as ProcessingState | "",
    assigned_agent_id: sp.get("assigned_agent_id") || "",
    needs_human_review:
      reviewParam === "true" ? true : reviewParam === "false" ? false : "",
    date_from: sp.get("date_from") || "",
    date_to: sp.get("date_to") || "",
  };
}

export function ComplaintsListView({
  detailBasePath,
  enableInlineAssignment = false,
  enableCsvExport = false,
}: {
  detailBasePath: string;
  enableInlineAssignment?: boolean;
  enableCsvExport?: boolean;
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [filters, setFilters] = useState<ComplaintQueryParams>(() => readInitialFiltersFromUrl());
  const [data, setData] = useState<PaginatedResponse<ComplaintSummary> | null>(null);
  const [agents, setAgents] = useState<User[]>([]);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [quickViewId, setQuickViewId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchComplaints = useCallback(async (params: ComplaintQueryParams) => {
    setLoading(true);
    setError(null);
    try {
      const res = await complaintsApi.list(params);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load complaints.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (enableInlineAssignment && user.role === "admin") {
      usersApi
        .listAgents()
        .then(setAgents)
        .catch(() => {
          // Non-critical fallback
        });
    }
  }, [user, enableInlineAssignment]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      void fetchComplaints(filters);
    }, 150);
    return () => clearTimeout(timer);
  }, [filters, user, fetchComplaints]);

  function updateFilters(next: Partial<ComplaintQueryParams>) {
    setFilters((prev) => ({ ...prev, ...next }));
  }

  function clearFilters() {
    setFilters(DEFAULT_FILTERS);
  }

  async function handleInlineAssign(complaintId: string, agentId: string) {
    setAssigningId(complaintId);
    setError(null);
    try {
      const updated = await complaintsApi.assign(complaintId, agentId || null);
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((row) =>
                row.id === complaintId
                  ? {
                      ...row,
                      assigned_agent_id: updated.assigned_agent_id,
                      assigned_agent_name: updated.assigned_agent_name,
                    }
                  : row,
              ),
            }
          : prev,
      );
      toast.success(
        updated.assigned_agent_name
          ? `Assigned to ${updated.assigned_agent_name}`
          : "Complaint unassigned",
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to assign complaint.");
    } finally {
      setAssigningId(null);
    }
  }

  const canInlineAssign = enableInlineAssignment && user?.role === "admin";
  const showStaffColumns = user?.role === "admin" || user?.role === "support_agent";
  const showAgentFilter = user?.role === "admin";
  const canExport =
    enableCsvExport && (user?.role === "admin" || user?.role === "support_agent");

  const columns: DataTableColumn<ComplaintSummary>[] = [
    {
      key: "id",
      header: t("list.colId"),
      cellClassName: "font-mono",
      cell: (item) => (
        <Link href={`${detailBasePath}/${item.id}`} className="font-medium text-teal hover:underline">
          {item.id.slice(0, 8)}
        </Link>
      ),
    },
    ...(showStaffColumns
      ? [
          {
            key: "customer",
            header: t("list.colCustomer"),
            cell: (item: ComplaintSummary) => (
              <div>
                <p className="font-medium text-foreground">{item.customer_name}</p>
                <p className="text-[11px] text-muted-foreground">{item.customer_email}</p>
              </div>
            ),
          },
        ]
      : []),
    {
      key: "product",
      header: t("list.colProduct"),
      cellClassName: "font-medium text-foreground",
      cell: (item) => item.product || "—",
    },
    {
      key: "category",
      header: t("list.colCategory"),
      cellClassName: "text-muted-foreground",
      cell: (item) => item.category || "—",
    },
    {
      key: "summary",
      header: t("list.colSummary"),
      cellClassName: "max-w-xs text-muted-foreground",
      cell: (item) => (
        <div>
          <p className="line-clamp-2 text-foreground/90">{item.summary || item.original_filename}</p>
          {item.needs_human_review && (
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
              <AlertCircle className="h-3 w-3" />
              {t("list.needsHumanReview")}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "priority",
      header: t("list.colPriority"),
      cell: (item) => (
        <div className="flex flex-col items-start gap-1">
          <PriorityBadge priority={item.priority} />
          {item.sentiment && (
            <Badge variant="outline" className="text-[10px]">
              {item.sentiment}
              {item.sentiment_score !== null && item.sentiment_score !== undefined
                ? ` (${item.sentiment_score.toFixed(2)})`
                : ""}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: t("list.colStatusSla"),
      cell: (item) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={item.complaint_status} />
          {item.is_overdue ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive">
              <Clock className="h-3 w-3" />
              {t("list.overdue", { hours: item.age_hours })}
            </span>
          ) : item.complaint_status !== "Resolved" ? (
            <span className="text-[11px] text-muted-foreground">
              {t("list.timeLeft", { hours: item.time_remaining_hours })}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "created_at",
      header: t("list.colSubmitted"),
      cellClassName: "whitespace-nowrap text-muted-foreground",
      cell: (item) => new Date(item.created_at).toLocaleDateString(),
    },
    ...(showStaffColumns
      ? [
          {
            key: "updated_at",
            header: t("list.colUpdated"),
            cellClassName: "whitespace-nowrap text-muted-foreground",
            cell: (item: ComplaintSummary) => new Date(item.updated_at).toLocaleDateString(),
          },
        ]
      : []),
    {
      key: "agent",
      header: t("list.colAgent"),
      cell: (item) =>
        canInlineAssign ? (
          <NativeSelect
            aria-label={`Assign agent for ${item.id.slice(0, 8)}`}
            disabled={assigningId === item.id}
            value={item.assigned_agent_id || ""}
            onChange={(e) => void handleInlineAssign(item.id, e.target.value)}
            className="h-8 min-w-[140px] text-xs"
          >
            <option value="">{t("list.unassigned")}</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-muted-foreground">
            {item.assigned_agent_name || t("list.unassigned")}
          </span>
        ),
    },
    {
      key: "processing",
      header: t("list.colProcessing"),
      cell: (item) => <ProcessingBadge state={item.processing_state} />,
    },
    {
      key: "actions",
      header: t("list.colPreview"),
      cell: (item) => (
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
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <ComplaintFilters
        filters={filters}
        onChange={updateFilters}
        onClear={clearFilters}
        agents={agents}
        showAgentFilter={showAgentFilter}
      />

      {canExport && (
        <div className="flex justify-end">
          <ExportCsvButton
            params={filters}
            label={t("list.exportFilteredCsv")}
            onError={(msg) => setError(msg)}
          />
        </div>
      )}

      {error && <Alert kind="error">{error}</Alert>}

      {loading ? (
        <Card>
          <CardContent className="space-y-3 p-5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={t("list.noneFoundTitle")}
          description={t("list.noneFoundDesc")}
          action={
            user?.role === "customer" ? (
              <Button variant="teal" size="sm" asChild>
                <Link href="/submit">
                  <Mic className="h-3.5 w-3.5" />
                  {t("cust.submitComplaint")}
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                {t("list.resetFilters")}
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          data={data.items}
          columns={columns}
          getRowKey={(row) => row.id}
          page={data.page}
          totalPages={data.total_pages}
          total={data.total}
          onPageChange={(nextPage) => updateFilters({ page: nextPage })}
        />
      )}

      <ComplaintQuickViewDialog
        complaintId={quickViewId}
        detailBasePath={detailBasePath}
        onClose={() => setQuickViewId(null)}
      />
    </div>
  );
}
