"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, FileText, Sparkles, UserCheck } from "lucide-react";

import { ApiError, complaintsApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import type { ComplaintDetail } from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { Badge, PriorityBadge, ProcessingBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

/** Reusable complaint preview dialog displaying real backend complaint detail, SLA, and transcript. */
export function ComplaintQuickViewDialog({
  complaintId,
  detailBasePath,
  onClose,
}: {
  complaintId: string | null;
  detailBasePath: string;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!complaintId) {
      setDetail(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    complaintsApi
      .getDetail(complaintId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load complaint details.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [complaintId]);

  return (
    <Dialog open={complaintId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-mono text-base">
            {t("list.quickViewTitle", { id: complaintId ? complaintId.slice(0, 8) : "" })}
          </DialogTitle>
          <DialogDescription>{t("list.quickViewDesc")}</DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="space-y-3 py-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {error && <Alert kind="error">{error}</Alert>}

        {detail && !loading && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.complaint_status} />
              <PriorityBadge priority={detail.priority} />
              <ProcessingBadge state={detail.processing_state} />
              {detail.is_overdue ? (
                <Badge variant="destructive" className="gap-1">
                  <Clock className="h-3 w-3" />
                  {t("list.overdue", { hours: detail.age_hours })}
                </Badge>
              ) : detail.complaint_status !== "Resolved" ? (
                <Badge variant="outline">
                  {t("list.timeLeft", { hours: detail.time_remaining_hours })}
                </Badge>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
              <div>
                <p className="text-[11px] text-muted-foreground">{t("list.colCustomer")}</p>
                <p className="font-medium text-foreground">{detail.customer_name}</p>
                <p className="text-[11px] text-muted-foreground">{detail.customer_email}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">
                  {t("list.colProduct")} & {t("list.colCategory")}
                </p>
                <p className="font-medium text-foreground">{detail.product || "—"}</p>
                <p className="text-[11px] text-muted-foreground">{detail.category || "—"}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">{t("list.colAgent")}</p>
                <p className="inline-flex items-center gap-1 font-medium text-foreground">
                  <UserCheck className="h-3.5 w-3.5 text-teal" />
                  {detail.assigned_agent_name || t("list.unassigned")}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">{t("list.sentimentLanguage")}</p>
                <p className="font-medium text-foreground">
                  {detail.sentiment || "—"} · {detail.language || "—"}
                </p>
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-teal" />
                {t("list.aiSummary")}
              </p>
              <p className="rounded-lg border border-border bg-card p-3 leading-relaxed text-foreground/90">
                {detail.summary || t("list.noSummaryYet")}
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <FileText className="h-3.5 w-3.5 text-teal" />
                {t("list.transcript")}
              </p>
              <p className="max-h-40 overflow-y-auto rounded-lg border border-border bg-muted/20 p-3 leading-relaxed text-muted-foreground">
                {detail.transcript || t("list.noTranscriptYet")}
              </p>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t("list.close")}
          </Button>
          {complaintId && (
            <Button type="button" variant="teal" size="sm" asChild>
              <Link href={`${detailBasePath}/${complaintId}`} onClick={onClose}>
                {t("list.openFullDetail")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
