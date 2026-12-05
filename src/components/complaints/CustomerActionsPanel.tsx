"use client";

import React, { useEffect, useState } from "react";
import { ClipboardCheck, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { useLanguage } from "@/lib/i18n-context";
import type { ComplaintDetail } from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function CustomerActionsPanel({
  complaint,
  onSaveNote,
  onCancelComplaint,
}: {
  complaint: ComplaintDetail;
  onSaveNote: (note: string | null) => Promise<void>;
  onCancelComplaint: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const [note, setNote] = useState(complaint.customer_note || "");
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    setNote(complaint.customer_note || "");
  }, [complaint.customer_note]);

  const canEdit = complaint.complaint_status === "Pending";
  const canCancel =
    complaint.complaint_status === "Pending" && complaint.assigned_agent_id === null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await onSaveNote(note.trim() ? note.trim() : null);
      setFeedback({ kind: "success", text: "Your written context has been updated." });
      toast.success("Written context saved.");
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Unable to update complaint.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmCancel() {
    setFeedback(null);
    setCancelling(true);
    try {
      await onCancelComplaint();
      toast.success("Complaint cancelled.");
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Unable to cancel complaint.",
      });
      setCancelling(false);
      setConfirmOpen(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-teal" />
            {t("detail.customerActionsTitle")}
          </CardTitle>
          <CardDescription className="mt-1">
            {t("list.colAgent")}:{" "}
            {complaint.assigned_agent_name || t("detail.awaitingAssignment")}
          </CardDescription>
        </div>
        <StatusBadge status={complaint.complaint_status} />
      </CardHeader>

      <CardContent className="space-y-4">
        {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}

        <form onSubmit={handleSave} className="space-y-2.5">
          <Label htmlFor="edit-customer-note">{t("detail.writtenContext")}</Label>
          <Textarea
            id="edit-customer-note"
            rows={3}
            maxLength={2000}
            disabled={!canEdit || saving}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add order details or clarification while status is Pending..."
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {canEdit ? (
              <Button type="submit" variant="outline" size="sm" loading={saving}>
                <Save className="h-3.5 w-3.5" />
                {t("detail.saveNote")}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">{t("detail.editingLocked")}</span>
            )}

            {canCancel && (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t("detail.cancelComplaint")}
              </Button>
            )}
          </div>
        </form>
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        title={t("detail.cancelDialogTitle")}
        description={t("detail.cancelDialogDesc")}
        confirmLabel={t("detail.cancelDialogConfirm")}
        confirmVariant="danger"
        loading={cancelling}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmCancel()}
      />
    </Card>
  );
}
