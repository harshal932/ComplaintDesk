"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, FileAudio, FileText, History, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { ApiError, complaintsApi, usersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type {
  ComplaintDetail,
  ComplaintPriority,
  ComplaintSentiment,
  ComplaintStatus,
  User,
} from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { Alert } from "@/components/ui/Alert";
import { PriorityBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AiAnalysisCard } from "@/components/complaints/AiAnalysisCard";
import { AdminCommunicationCard } from "@/components/complaints/AdminCommunicationCard";
import { AuditLogPanel } from "@/components/complaints/AuditLogPanel";
import { AuthorizedAudioPlayer } from "@/components/complaints/AuthorizedAudioPlayer";
import { CustomerActionsPanel } from "@/components/complaints/CustomerActionsPanel";
import { InternalNotesPanel } from "@/components/complaints/InternalNotesPanel";
import { StaffReviewPanel } from "@/components/complaints/StaffReviewPanel";
import { StatusHistoryTimeline } from "@/components/complaints/StatusHistoryTimeline";

export function ComplaintDetailView({
  complaintId,
  backHref,
  allowStaffControls,
}: {
  complaintId: string;
  backHref: string;
  allowStaffControls: boolean;
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [complaint, setComplaint] = useState<ComplaintDetail | null>(null);
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);

  const loadDetail = useCallback(async () => {
    try {
      const detail = await complaintsApi.getDetail(complaintId);
      setComplaint(detail);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load complaint details.");
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    if (!user) return;
    void loadDetail();
    if (allowStaffControls && user.role === "admin") {
      usersApi
        .listAgents()
        .then(setAgents)
        .catch(() => {
          // Non-critical fallback
        });
    }
  }, [user, allowStaffControls, loadDetail]);

  useEffect(() => {
    if (!complaint) return;
    const active =
      complaint.processing_state === "Queued" ||
      complaint.processing_state === "Transcribing" ||
      complaint.processing_state === "Translating" ||
      complaint.processing_state === "Analyzing";
    if (!active) return;

    const interval = setInterval(() => {
      void loadDetail();
    }, 2500);
    return () => clearInterval(interval);
  }, [complaint, loadDetail]);

  async function handleRetry() {
    setRetrying(true);
    setError(null);
    try {
      const updated = await complaintsApi.retryProcessing(complaintId);
      setComplaint(updated);
      toast.success("AI processing retry started.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Retry failed.");
    } finally {
      setRetrying(false);
    }
  }

  async function handleUpdateStatus(
    nextStatus: ComplaintStatus,
    note: string,
    resolutionNotes?: string,
    resolutionOutcome?: string,
  ) {
    const updated = await complaintsApi.updateStatus(
      complaintId,
      nextStatus,
      note,
      resolutionNotes,
      resolutionOutcome,
    );
    setComplaint(updated);
  }

  async function handleAssignAgent(agentId: string | null) {
    const updated = await complaintsApi.assign(complaintId, agentId);
    setComplaint(updated);
  }

  async function handleReviewAi(payload: {
    product: string;
    category: string;
    summary: string;
    priority: ComplaintPriority;
    sentiment: ComplaintSentiment;
    language: string;
    needs_human_review: boolean;
    note?: string;
    correction_reason?: string;
    resolution_notes?: string;
    resolution_outcome?: string;
  }) {
    const updated = await complaintsApi.reviewAnalysis(complaintId, payload);
    setComplaint(updated);
  }

  async function handleEditTranscript(nextTranscript: string, reason?: string) {
    const updated = await complaintsApi.editTranscript(complaintId, nextTranscript, reason);
    setComplaint(updated);
  }

  async function handleReanalyze() {
    const updated = await complaintsApi.reanalyze(complaintId);
    setComplaint(updated);
  }

  async function handleAddNote(content: string) {
    const created = await complaintsApi.addNote(complaintId, content);
    setComplaint((prev) =>
      prev
        ? {
            ...prev,
            internal_notes: [created, ...(prev.internal_notes || [])],
          }
        : prev,
    );
  }

  async function handleSaveCustomerNote(note: string | null) {
    const updated = await complaintsApi.updateCustomerNote(complaintId, note);
    setComplaint(updated);
  }

  async function handleCancelComplaint() {
    await complaintsApi.cancelComplaint(complaintId);
    router.replace(backHref);
  }

  const isStaff =
    allowStaffControls && (user?.role === "admin" || user?.role === "support_agent");

  return (
    <AppShell
      title={complaint ? t("detail.title", { id: complaint.id.slice(0, 8) }) : t("detail.defaultTitle")}
      breadcrumbs={[
        {
          label: user?.role === "customer" ? t("shell.dashboard") : "Admin",
          href: user?.role === "customer" ? "/dashboard" : "/admin",
        },
        { label: t("detail.breadcrumbList"), href: backHref },
        { label: complaint ? complaint.id.slice(0, 8) : t("detail.defaultTitle") },
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => void loadDetail()}>
          <RefreshCw className="h-3.5 w-3.5" />
          {t("detail.refresh")}
        </Button>
        <Button variant="secondary" size="sm" asChild>
          <Link href={backHref}>
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("detail.backToList")}
          </Link>
        </Button>
      </div>

      {loading && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
          <div className="space-y-6">
            <Skeleton className="h-80 w-full rounded-xl" />
          </div>
        </div>
      )}

      {error && <Alert kind="error">{error}</Alert>}

      {complaint && !loading && (
        <div className="space-y-5">
          {/* Audio -> Transcript -> Analysis Visual Pipeline Header */}
          <Card className="border-border/80 bg-card">
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 font-medium text-foreground">
                  <FileAudio className="h-3.5 w-3.5 text-teal" />
                  {t("detail.pipelineStep1")}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 font-medium text-foreground">
                  <FileText className="h-3.5 w-3.5 text-teal" />
                  {t("detail.pipelineStep2")}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 py-1 font-medium text-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-teal" />
                  {t("detail.pipelineStep3")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">
                  #{complaint.id.slice(0, 8)}
                </span>
                <StatusBadge status={complaint.complaint_status} />
                <PriorityBadge priority={complaint.priority} />
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <AuthorizedAudioPlayer
              complaintId={complaint.id}
              filename={complaint.original_filename}
              mimeType={complaint.audio_mime_type}
              sizeBytes={complaint.audio_size_bytes}
              seekRequest={seekRequest}
              onPlaybackTimeChange={setPlaybackTime}
            />

            <AiAnalysisCard
              complaint={complaint}
              retrying={retrying}
              onRetry={handleRetry}
              playbackTime={playbackTime}
              onSeekAudio={(sec) => setSeekRequest((prev) => ({ time: sec, seq: (prev?.seq ?? 0) + 1 }))}
              allowAdminTranscriptEdit={Boolean(isStaff && user?.role === "admin")}
              onEditTranscript={handleEditTranscript}
              onReanalyze={handleReanalyze}
            />

            {isStaff && user?.role === "admin" && (
              <AdminCommunicationCard complaint={complaint} onDetailRefresh={loadDetail} />
            )}

            {isStaff && complaint.internal_notes !== null && (
              <InternalNotesPanel notes={complaint.internal_notes} onAddNote={handleAddNote} />
            )}

            {isStaff && complaint.audit_logs && <AuditLogPanel logs={complaint.audit_logs} />}
          </div>

          <div className="space-y-6">
            {isStaff ? (
              <StaffReviewPanel
                complaint={complaint}
                canUpdateStatus={true}
                canAssign={user?.role === "admin"}
                agents={agents}
                onUpdateStatus={handleUpdateStatus}
                onAssignAgent={handleAssignAgent}
                onReviewAi={handleReviewAi}
              />
            ) : (
              <CustomerActionsPanel
                complaint={complaint}
                onSaveNote={handleSaveCustomerNote}
                onCancelComplaint={handleCancelComplaint}
              />
            )}

            <StatusHistoryTimeline history={complaint.status_history} />

            {isStaff &&
              complaint.customer_complaints &&
              complaint.customer_complaints.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <History className="h-4 w-4 text-teal" />
                      {t("detail.customerHistoryTitle", {
                        count: complaint.customer_complaints.length,
                      })}
                    </CardTitle>
                    <CardDescription>
                      Recent complaints submitted by {complaint.customer_name}.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-border text-xs">
                      {complaint.customer_complaints.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`${backHref}/${item.id}`}
                              className="font-mono font-medium text-teal hover:underline"
                            >
                              {item.id.slice(0, 8)}
                            </Link>
                            <p className="truncate text-muted-foreground">
                              {item.product || item.summary || item.original_filename}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <PriorityBadge priority={item.priority} />
                            <StatusBadge status={item.complaint_status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
          </div>
        </div>
        </div>
      )}
    </AppShell>
  );
}
