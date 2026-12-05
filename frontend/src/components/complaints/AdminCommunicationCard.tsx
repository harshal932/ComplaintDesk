"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Mail,
  Send,
  Share2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError, complaintsApi } from "@/lib/api-client";
import type { ComplaintDetail, EmailDispatchResponse } from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

function buildSharePreviewBody(
  complaint: ComplaintDetail,
  mode: "original" | "english" | "both",
  includeSummary: boolean,
  includeAnalysis: boolean,
): string {
  const lines: string[] = [
    `Complaint Transcript Share (#${complaint.id.slice(0, 8)})`,
    `Language: ${complaint.language || "Unknown"}`,
    `Status: ${complaint.complaint_status}`,
    "",
  ];
  if (includeSummary && complaint.summary) {
    lines.push("Summary:", complaint.summary, "");
  }
  if (includeAnalysis) {
    lines.push(
      "AI Analysis:",
      `Product: ${complaint.product || "Unknown"}`,
      `Category: ${complaint.category || "Uncategorized"}`,
      `Priority: ${complaint.priority || "Unassigned"}`,
      `Sentiment: ${complaint.sentiment || "Unknown"}`,
      "",
    );
  }
  if (mode === "original" || mode === "both") {
    lines.push("Transcript (Original Language):", complaint.transcript || "(Pending)", "");
  }
  if ((mode === "english" || mode === "both") && complaint.english_translation) {
    lines.push("English Translation:", complaint.english_translation, "");
  }
  return lines.join("\n").trim();
}

export function AdminCommunicationCard({
  complaint,
  onDetailRefresh,
}: {
  complaint: ComplaintDetail;
  onDetailRefresh: () => Promise<void>;
}) {
  // Draft Reply State
  const [replyRecipient, setReplyRecipient] = useState(complaint.customer_email || "");
  const [replySubject, setReplySubject] = useState(
    `Update on complaint #${complaint.id.slice(0, 8)}`,
  );
  const [replyBody, setReplyBody] = useState("");
  const [confirmReplySend, setConfirmReplySend] = useState(false);
  const [draftingReply, setDraftingReply] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [replyNotice, setReplyNotice] = useState<{
    kind: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  // Share Transcript State
  const [shareRecipient, setShareRecipient] = useState("");
  const [shareMode, setShareMode] = useState<"original" | "english" | "both">("both");
  const [includeSummary, setIncludeSummary] = useState(true);
  const [includeAnalysis, setIncludeAnalysis] = useState(true);
  const [shareSubject, setShareSubject] = useState(
    `Complaint #${complaint.id.slice(0, 8)} Transcript (${complaint.product || "Case"})`,
  );
  const [shareBody, setShareBody] = useState(() =>
    buildSharePreviewBody(complaint, "both", true, true),
  );
  const [confirmSensitiveShare, setConfirmSensitiveShare] = useState(false);
  const [sendingShare, setSendingShare] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"txt" | "pdf" | null>(null);
  const [shareNotice, setShareNotice] = useState<{
    kind: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setReplyRecipient(complaint.customer_email || "");
    setShareBody(buildSharePreviewBody(complaint, shareMode, includeSummary, includeAnalysis));
  }, [complaint, shareMode, includeSummary, includeAnalysis]);

  const handleDispatchResult = useCallback(
    (res: EmailDispatchResponse, setNotice: typeof setReplyNotice) => {
      if (res.status === "sent") {
        setNotice({ kind: "success", text: res.detail });
        toast.success(res.detail);
      } else if (res.status === "smtp_not_configured") {
        setNotice({ kind: "warning", text: res.detail });
      } else {
        setNotice({ kind: "error", text: res.detail });
      }
    },
    [],
  );

  async function handleDraftReply() {
    setDraftingReply(true);
    setReplyNotice(null);
    try {
      const draft = await complaintsApi.draftReply(complaint.id);
      setReplySubject(draft.subject);
      setReplyBody(draft.body);
      setConfirmReplySend(false);
      toast.success("AI reply draft generated. Review and edit before sending.");
    } catch (err) {
      setReplyNotice({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to draft reply.",
      });
    } finally {
      setDraftingReply(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmReplySend) return;
    setSendingReply(true);
    setReplyNotice(null);
    try {
      const res = await complaintsApi.sendReply(complaint.id, {
        recipient_email: replyRecipient.trim(),
        subject: replySubject.trim(),
        body: replyBody.trim(),
        confirm_send: true,
      });
      handleDispatchResult(res, setReplyNotice);
      await onDetailRefresh();
    } catch (err) {
      setReplyNotice({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to send customer reply.",
      });
    } finally {
      setSendingReply(false);
    }
  }

  async function handleShareEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmSensitiveShare) return;
    setSendingShare(true);
    setShareNotice(null);
    try {
      const res = await complaintsApi.shareTranscript(complaint.id, {
        recipient_email: shareRecipient.trim(),
        content_mode: shareMode,
        include_summary: includeSummary,
        include_analysis: includeAnalysis,
        subject: shareSubject.trim(),
        body: shareBody.trim(),
        confirm_sensitive_disclosure: true,
      });
      handleDispatchResult(res, setShareNotice);
      await onDetailRefresh();
    } catch (err) {
      setShareNotice({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Failed to share transcript.",
      });
    } finally {
      setSendingShare(false);
    }
  }

  async function handleExport(format: "txt" | "pdf") {
    setExportingFormat(format);
    setShareNotice(null);
    try {
      const blob = await complaintsApi.exportTranscriptFile(complaint.id, {
        format,
        version: shareMode,
        include_summary: includeSummary,
        include_analysis: includeAnalysis,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `complaint-${complaint.id.slice(0, 8)}-transcript.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await onDetailRefresh();
    } catch (err) {
      setShareNotice({
        kind: "error",
        text: err instanceof ApiError ? err.message : `Failed to export ${format.toUpperCase()}.`,
      });
    } finally {
      setExportingFormat(null);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard.`);
    } catch {
      toast.error("Clipboard copy unavailable in this browser context.");
    }
  }

  const mailtoUrl = `mailto:${encodeURIComponent(replyRecipient)}?subject=${encodeURIComponent(
    replySubject,
  )}&body=${encodeURIComponent(replyBody)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-teal" />
          Customer Reply &amp; Transcript Sharing
        </CardTitle>
        <CardDescription>
          Generate editable customer replies or share verified transcripts with authorization and audit tracking.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <Tabs defaultValue="reply" className="space-y-4">
          <TabsList className="w-fit">
            <TabsTrigger value="reply">
              <Sparkles className="h-3.5 w-3.5" />
              Draft Reply
            </TabsTrigger>
            <TabsTrigger value="share">
              <Share2 className="h-3.5 w-3.5" />
              Share / Export Transcript
            </TabsTrigger>
          </TabsList>

          <TabsContent value="reply" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                AI drafts are suggestions only and are never sent automatically.
              </p>
              <Button
                type="button"
                variant="teal"
                size="sm"
                loading={draftingReply}
                onClick={() => void handleDraftReply()}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Draft Reply
              </Button>
            </div>

            {replyNotice && <Alert kind={replyNotice.kind}>{replyNotice.text}</Alert>}

            <form onSubmit={handleSendReply} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="reply-recipient">Recipient email</Label>
                  <Input
                    id="reply-recipient"
                    type="email"
                    required
                    value={replyRecipient}
                    onChange={(e) => setReplyRecipient(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reply-subject">Subject</Label>
                  <Input
                    id="reply-subject"
                    type="text"
                    required
                    minLength={2}
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="reply-body">Customer reply message</Label>
                <Textarea
                  id="reply-body"
                  rows={5}
                  required
                  minLength={5}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Click Draft Reply to generate an editable message, or write your reply here..."
                />
              </div>

              <label
                htmlFor="confirm-reply-send"
                className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
              >
                <Checkbox
                  id="confirm-reply-send"
                  checked={confirmReplySend}
                  onCheckedChange={(checked) => setConfirmReplySend(checked === true)}
                />
                I reviewed the recipient and message and confirm sending this email.
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={!confirmReplySend || !replyBody.trim()}
                  loading={sendingReply}
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Reply Email
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!replyBody.trim()}
                  onClick={() => void copyText(`${replySubject}\n\n${replyBody}`, "Reply draft")}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Reply
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={mailtoUrl}>
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Mail App
                  </a>
                </Button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="share" className="space-y-3">
            <Alert kind="warning" title="Sensitive information notice">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Transcripts may contain personal details. Internal staff notes are excluded; confirm recipient authorization before sending.
              </span>
            </Alert>

            {shareNotice && <Alert kind={shareNotice.kind}>{shareNotice.text}</Alert>}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="share-version-select">Transcript version</Label>
                <NativeSelect
                  id="share-version-select"
                  value={shareMode}
                  onChange={(e) =>
                    setShareMode(e.target.value as "original" | "english" | "both")
                  }
                >
                  <option value="both">Original + English translation</option>
                  <option value="original">Original transcript only</option>
                  <option value="english">English translation only</option>
                </NativeSelect>
              </div>

              <label
                htmlFor="share-include-summary"
                className="flex cursor-pointer items-center gap-2 pt-5 text-xs text-foreground"
              >
                <Checkbox
                  id="share-include-summary"
                  checked={includeSummary}
                  onCheckedChange={(checked) => setIncludeSummary(checked === true)}
                />
                Include AI Summary
              </label>

              <label
                htmlFor="share-include-analysis"
                className="flex cursor-pointer items-center gap-2 pt-5 text-xs text-foreground"
              >
                <Checkbox
                  id="share-include-analysis"
                  checked={includeAnalysis}
                  onCheckedChange={(checked) => setIncludeAnalysis(checked === true)}
                />
                Include AI Analysis
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copyText(shareBody, "Transcript bundle")}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Transcript
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exportingFormat === "txt"}
                onClick={() => void handleExport("txt")}
              >
                <Download className="h-3.5 w-3.5" />
                Download TXT
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exportingFormat === "pdf"}
                onClick={() => void handleExport("pdf")}
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </Button>
            </div>

            <Separator />

            <form onSubmit={handleShareEmail} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="share-recipient">Recipient email</Label>
                  <Input
                    id="share-recipient"
                    type="email"
                    required
                    value={shareRecipient}
                    onChange={(e) => setShareRecipient(e.target.value)}
                    placeholder="escalation-team@company.com"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="share-subject">Email subject</Label>
                  <Input
                    id="share-subject"
                    type="text"
                    required
                    minLength={2}
                    value={shareSubject}
                    onChange={(e) => setShareSubject(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="share-body">Email preview body</Label>
                <Textarea
                  id="share-body"
                  rows={5}
                  required
                  minLength={5}
                  value={shareBody}
                  onChange={(e) => setShareBody(e.target.value)}
                />
              </div>

              <label
                htmlFor="confirm-sensitive-share"
                className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
              >
                <Checkbox
                  id="confirm-sensitive-share"
                  checked={confirmSensitiveShare}
                  onCheckedChange={(checked) => setConfirmSensitiveShare(checked === true)}
                />
                I confirm this recipient is authorized to receive potentially sensitive transcript content.
              </label>

              <Button
                type="submit"
                size="sm"
                disabled={!confirmSensitiveShare || !shareRecipient.trim()}
                loading={sendingShare}
              >
                <Share2 className="h-3.5 w-3.5" />
                Email Transcript
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        {complaint.email_logs && complaint.email_logs.length > 0 && (
          <>
            <Separator />
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">
                Email &amp; Share Audit Log ({complaint.email_logs.length})
              </h3>
              <ul className="divide-y divide-border rounded-lg border border-border bg-muted/20 text-xs">
                {complaint.email_logs.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {entry.email_kind === "customer_reply" ? "Customer Reply" : "Transcript Share"} →{" "}
                        {entry.recipient_email}
                      </p>
                      <p className="truncate text-muted-foreground">
                        {entry.subject} · by {entry.sender_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          entry.status === "sent"
                            ? "success"
                            : entry.status === "smtp_not_configured"
                              ? "warning"
                              : "destructive"
                        }
                      >
                        {entry.status === "sent" && <Check className="h-3 w-3" />}
                        {entry.status}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(entry.created_at).toLocaleString()}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
