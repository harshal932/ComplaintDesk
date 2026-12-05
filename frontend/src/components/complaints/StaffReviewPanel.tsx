"use client";

import React, { useEffect, useState } from "react";
import { CheckSquare, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { useLanguage } from "@/lib/i18n-context";
import type {
  ComplaintDetail,
  ComplaintPriority,
  ComplaintSentiment,
  ComplaintStatus,
  User,
} from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

const STATUSES: ComplaintStatus[] = [
  "New",
  "Pending",
  "In Progress",
  "Waiting for Customer",
  "Resolved",
  "Closed",
];
const RESOLUTION_OUTCOMES = [
  "",
  "Refund Issued",
  "Replacement Dispatched",
  "Technical Fix Applied",
  "Customer Guidance Provided",
  "Escalated to Specialist",
  "No Further Action",
];
const CATEGORIES = [
  "Delivery",
  "Payment",
  "Product Quality",
  "Technical Issue",
  "Refund",
  "Account",
  "Other",
];
const PRIORITIES: ComplaintPriority[] = ["Low", "Medium", "High", "Urgent"];
const SENTIMENTS: ComplaintSentiment[] = ["Negative", "Neutral", "Positive"];

export function StaffReviewPanel({
  complaint,
  canUpdateStatus,
  canAssign,
  agents,
  onUpdateStatus,
  onAssignAgent,
  onReviewAi,
}: {
  complaint: ComplaintDetail;
  canUpdateStatus: boolean;
  canAssign: boolean;
  agents: User[];
  onUpdateStatus: (
    status: ComplaintStatus,
    note: string,
    resolutionNotes?: string,
    resolutionOutcome?: string,
  ) => Promise<void>;
  onAssignAgent: (agentId: string | null) => Promise<void>;
  onReviewAi?: (payload: {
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
  }) => Promise<void>;
}) {
  const { t, tStatus, tPriority } = useLanguage();
  const [selectedStatus, setSelectedStatus] = useState<ComplaintStatus>(complaint.complaint_status);
  const [statusNote, setStatusNote] = useState("");
  const [resolutionOutcome, setResolutionOutcome] = useState(complaint.resolution_outcome || "");
  const [resolutionNotes, setResolutionNotes] = useState(complaint.resolution_notes || "");
  const [savingStatus, setSavingStatus] = useState(false);

  const [selectedAgent, setSelectedAgent] = useState<string>(complaint.assigned_agent_id || "");
  const [savingAssign, setSavingAssign] = useState(false);

  const [reviewProduct, setReviewProduct] = useState(complaint.product || "Unknown");
  const [reviewCategory, setReviewCategory] = useState(complaint.category || "Other");
  const [reviewSummary, setReviewSummary] = useState(complaint.summary || "");
  const [reviewPriority, setReviewPriority] = useState<ComplaintPriority>(
    complaint.priority || "Medium",
  );
  const [reviewSentiment, setReviewSentiment] = useState<ComplaintSentiment>(
    complaint.sentiment || "Negative",
  );
  const [reviewLanguage, setReviewLanguage] = useState(complaint.language || "English");
  const [reviewFlag, setReviewFlag] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [correctionReason, setCorrectionReason] = useState(complaint.correction_reason || "");
  const [savingReview, setSavingReview] = useState(false);

  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    setSelectedStatus(complaint.complaint_status);
    setResolutionOutcome(complaint.resolution_outcome || "");
    setResolutionNotes(complaint.resolution_notes || "");
  }, [complaint.complaint_status, complaint.resolution_outcome, complaint.resolution_notes]);

  useEffect(() => {
    setSelectedAgent(complaint.assigned_agent_id || "");
  }, [complaint.assigned_agent_id]);

  useEffect(() => {
    setReviewProduct(complaint.product || "Unknown");
    setReviewCategory(complaint.category || "Other");
    setReviewSummary(complaint.summary || "");
    setReviewPriority(complaint.priority || "Medium");
    setReviewSentiment(complaint.sentiment || "Negative");
    setReviewLanguage(complaint.language || "English");
  }, [
    complaint.product,
    complaint.category,
    complaint.summary,
    complaint.priority,
    complaint.sentiment,
    complaint.language,
  ]);

  async function handleStatusSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingStatus(true);
    try {
      await onUpdateStatus(
        selectedStatus,
        statusNote,
        resolutionNotes.trim() || undefined,
        resolutionOutcome || undefined,
      );
      setStatusNote("");
      setFeedback({ kind: "success", text: "Staff complaint status updated." });
      toast.success(`Status updated to ${selectedStatus}`);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to update status.",
      });
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleAssignSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingAssign(true);
    try {
      await onAssignAgent(selectedAgent || null);
      setFeedback({ kind: "success", text: "Assignment updated." });
      toast.success("Support agent assignment updated.");
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to update assignment.",
      });
    } finally {
      setSavingAssign(false);
    }
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onReviewAi) return;
    setFeedback(null);
    setSavingReview(true);
    try {
      await onReviewAi({
        product: reviewProduct.trim() || "Unknown",
        category: reviewCategory,
        summary: reviewSummary.trim(),
        priority: reviewPriority,
        sentiment: reviewSentiment,
        language: reviewLanguage.trim() || "English",
        needs_human_review: reviewFlag,
        note: reviewNote.trim() || undefined,
        correction_reason: correctionReason.trim() || undefined,
        resolution_notes: resolutionNotes.trim() || undefined,
        resolution_outcome: resolutionOutcome || undefined,
      });
      setReviewNote("");
      setFeedback({ kind: "success", text: "Staff review & extracted fields saved." });
      toast.success("Verified review saved.");
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save human review.",
      });
    } finally {
      setSavingReview(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal" />
            {t("detail.staffWorkflowTitle")}
          </CardTitle>
          <CardDescription className="mt-1">{t("detail.staffWorkflowDesc")}</CardDescription>
        </div>
        <StatusBadge status={complaint.complaint_status} />
      </CardHeader>

      <CardContent className="space-y-4">
        {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}

        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">{t("detail.submittedBy")}</dt>
            <dd className="mt-0.5 font-medium text-foreground">{complaint.customer_name}</dd>
            <dd className="text-xs text-muted-foreground">{complaint.customer_email}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">{t("list.colAgent")}</dt>
            <dd className="mt-0.5 font-medium text-foreground">
              {complaint.assigned_agent_name || t("list.unassigned")}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">{t("detail.ageSla")}</dt>
            <dd className="mt-0.5 text-xs text-foreground">
              {complaint.age_hours}h ·{" "}
              <span
                className={
                  complaint.is_overdue
                    ? "font-semibold text-destructive"
                    : "font-medium text-emerald-700 dark:text-emerald-400"
                }
              >
                {complaint.is_overdue
                  ? t("list.overdue", { hours: complaint.age_hours })
                  : complaint.complaint_status === "Resolved"
                    ? tStatus("Resolved")
                    : t("list.timeLeft", { hours: complaint.time_remaining_hours })}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">{t("detail.lastUpdated")}</dt>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {new Date(complaint.updated_at).toLocaleString()}
            </dd>
          </div>
        </dl>

        {canAssign && (
          <>
            <Separator />
            <form onSubmit={handleAssignSubmit} className="space-y-2">
              <Label htmlFor="assign-agent-select" className="flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-teal" />
                {t("detail.assignAgent")}
              </Label>
              <div className="flex gap-2">
                <NativeSelect
                  id="assign-agent-select"
                  value={selectedAgent}
                  onChange={(e) => setSelectedAgent(e.target.value)}
                >
                  <option value="">{t("list.unassigned")}</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} ({agent.role === "admin" ? "Admin" : "Agent"})
                    </option>
                  ))}
                </NativeSelect>
                <Button type="submit" variant="outline" size="sm" loading={savingAssign}>
                  {t("detail.saveAssignment")}
                </Button>
              </div>
            </form>
          </>
        )}

        {canUpdateStatus && (
          <>
            <Separator />
            <form onSubmit={handleStatusSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="status-select">{t("detail.updateStatus")}</Label>
                <NativeSelect
                  id="status-select"
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value as ComplaintStatus)}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {tStatus(s)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="status-note">{t("detail.statusNoteLabel")}</Label>
                <Textarea
                  id="status-note"
                  rows={2}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Document investigation or status change..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="resolution-outcome">Resolution outcome</Label>
                <NativeSelect
                  id="resolution-outcome"
                  value={resolutionOutcome}
                  onChange={(e) => setResolutionOutcome(e.target.value)}
                >
                  <option value="">Select outcome (optional)</option>
                  {RESOLUTION_OUTCOMES.filter(Boolean).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="resolution-notes">Resolution notes</Label>
                <Textarea
                  id="resolution-notes"
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Customer-safe resolution details used when drafting replies..."
                />
              </div>
              <Button type="submit" size="sm" loading={savingStatus}>
                {t("detail.updateStatusBtn")}
              </Button>
            </form>
          </>
        )}

        {canUpdateStatus && onReviewAi && (
          <>
            <Separator />
            <form onSubmit={handleReviewSubmit} className="space-y-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <CheckSquare className="h-3.5 w-3.5 text-teal" />
                  {t("detail.humanReviewFormTitle")}
                </h3>
                <p className="text-[11px] text-muted-foreground">{t("detail.humanReviewFormDesc")}</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="review-product">{t("detail.verifiedProduct")}</Label>
                <Input
                  id="review-product"
                  type="text"
                  required
                  value={reviewProduct}
                  onChange={(e) => setReviewProduct(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <Label htmlFor="review-category">{t("list.category")}</Label>
                  <NativeSelect
                    id="review-category"
                    value={reviewCategory}
                    onChange={(e) => setReviewCategory(e.target.value)}
                  >
                    {[
                      ...CATEGORIES,
                      ...(reviewCategory && !CATEGORIES.includes(reviewCategory)
                        ? [reviewCategory]
                        : []),
                    ].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="review-priority">{t("list.priority")}</Label>
                  <NativeSelect
                    id="review-priority"
                    value={reviewPriority}
                    onChange={(e) => setReviewPriority(e.target.value as ComplaintPriority)}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {tPriority(p)}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <Label htmlFor="review-sentiment">{t("detail.sentiment")}</Label>
                  <NativeSelect
                    id="review-sentiment"
                    value={reviewSentiment}
                    onChange={(e) => setReviewSentiment(e.target.value as ComplaintSentiment)}
                  >
                    {SENTIMENTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="review-language">{t("detail.language")}</Label>
                  <Input
                    id="review-language"
                    type="text"
                    minLength={2}
                    maxLength={32}
                    required
                    value={reviewLanguage}
                    onChange={(e) => setReviewLanguage(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="review-summary">{t("detail.verifiedSummary")}</Label>
                <Textarea
                  id="review-summary"
                  rows={3}
                  required
                  minLength={5}
                  value={reviewSummary}
                  onChange={(e) => setReviewSummary(e.target.value)}
                />
              </div>

              <label
                htmlFor="review-human-flag"
                className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
              >
                <Checkbox
                  id="review-human-flag"
                  checked={reviewFlag}
                  onCheckedChange={(checked) => setReviewFlag(checked === true)}
                />
                {t("detail.keepFlagged")}
              </label>

              <div className="space-y-1.5">
                <Label htmlFor="review-correction-reason">Correction reason (optional)</Label>
                <Input
                  id="review-correction-reason"
                  type="text"
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Why was the AI output modified?"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="review-note">{t("detail.auditNote")}</Label>
                <Input
                  id="review-note"
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Additional audit log note..."
                />
              </div>

              <Button type="submit" variant="outline" size="sm" loading={savingReview}>
                {t("detail.saveReviewBtn")}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
