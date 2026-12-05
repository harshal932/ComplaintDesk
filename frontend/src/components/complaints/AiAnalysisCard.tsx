"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Edit3,
  FileText,
  History,
  Languages,
  Quote,
  RefreshCw,
  RotateCw,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError, complaintsApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import type { ComplaintDetail, ComplaintTranslationResponse, ProcessingState } from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { Badge, PriorityBadge, ProcessingBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

const TRANSLATION_TARGET_LANGUAGES = [
  { value: "English", label: "English" },
  { value: "Hindi", label: "हिन्दी (Hindi)" },
  { value: "Marathi", label: "मराठी (Marathi)" },
  { value: "Spanish", label: "Español (Spanish)" },
  { value: "French", label: "Français (French)" },
];

const PIPELINE_STEPS: ProcessingState[] = [
  "Queued",
  "Transcribing",
  "Translating",
  "Analyzing",
  "Completed",
];

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function renderHighlightedText(text: string, quote: string | null | undefined): React.ReactNode {
  if (!quote || quote.trim().length < 4) {
    return text;
  }
  const cleanQuote = quote.trim();
  const idx = text.toLowerCase().indexOf(cleanQuote.toLowerCase());
  if (idx === -1) {
    return text;
  }
  const before = text.slice(0, idx);
  const matched = text.slice(idx, idx + cleanQuote.length);
  const after = text.slice(idx + cleanQuote.length);
  return (
    <>
      {before}
      <mark className="rounded bg-amber-200/80 px-1 py-0.5 font-medium text-foreground dark:bg-amber-900/60 dark:text-amber-100">
        {matched}
      </mark>
      {after}
    </>
  );
}

function ProcessingProgressStepper({
  state,
  needsTranslation,
}: {
  state: ProcessingState;
  needsTranslation: boolean;
}) {
  const { tProcessing } = useLanguage();
  if (state === "Failed") {
    return null;
  }
  const activeIdx = PIPELINE_STEPS.indexOf(state);
  return (
    <ol aria-label="AI processing stages" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {PIPELINE_STEPS.map((step, idx) => {
        const done = idx < activeIdx || state === "Completed";
        const current = idx === activeIdx && state !== "Completed";
        const skippedTranslation = step === "Translating" && !needsTranslation && state === "Completed";
        return (
          <li
            key={step}
            className={`rounded-md border px-2 py-1.5 text-center text-xs font-medium transition-colors ${
              skippedTranslation
                ? "border-border bg-muted/30 text-muted-foreground line-through opacity-65"
                : done
                  ? "border-teal/40 bg-accent text-accent-foreground"
                  : current
                    ? "border-primary/40 bg-primary/10 text-foreground"
                    : "border-border bg-muted/40 text-muted-foreground"
            }`}
          >
            {tProcessing(step)}
          </li>
        );
      })}
    </ol>
  );
}

export function AiAnalysisCard({
  complaint,
  retrying,
  onRetry,
  playbackTime = 0,
  onSeekAudio,
  allowAdminTranscriptEdit = false,
  onEditTranscript,
  onReanalyze,
}: {
  complaint: ComplaintDetail;
  retrying: boolean;
  onRetry: () => void;
  playbackTime?: number;
  onSeekAudio?: (seconds: number) => void;
  allowAdminTranscriptEdit?: boolean;
  onEditTranscript?: (nextTranscript: string, reason?: string) => Promise<void>;
  onReanalyze?: () => Promise<void>;
}) {
  const { t, tProcessing } = useLanguage();
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [translation, setTranslation] = useState<ComplaintTranslationResponse | null>(null);

  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState(complaint.transcript || "");
  const [editReason, setEditReason] = useState("");
  const [savingTranscript, setSavingTranscript] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [showEditHistory, setShowEditHistory] = useState(false);

  useEffect(() => {
    setTranslation(null);
    setTranslationError(null);
    setEditingTranscript(false);
    setDraftTranscript(complaint.transcript || "");
    setEditReason("");
  }, [complaint.id, complaint.transcript]);

  async function handleSaveTranscript(e: React.FormEvent) {
    e.preventDefault();
    if (!onEditTranscript) return;
    setSavingTranscript(true);
    try {
      await onEditTranscript(draftTranscript.trim(), editReason.trim() || undefined);
      setEditingTranscript(false);
      setEditReason("");
      toast.success("Transcript updated. Re-run AI analysis if complaint meaning changed.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to save transcript edits.");
    } finally {
      setSavingTranscript(false);
    }
  }

  async function handleReanalyzeClick() {
    if (!onReanalyze) return;
    setReanalyzing(true);
    try {
      await onReanalyze();
      toast.success("Re-ran translation and AI analysis for the latest transcript.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to re-run analysis.");
    } finally {
      setReanalyzing(false);
    }
  }

  async function handleTranslate() {
    setTranslating(true);
    setTranslationError(null);
    try {
      const res = await complaintsApi.translate(complaint.id, targetLanguage);
      setTranslation(res);
    } catch (err) {
      setTranslationError(err instanceof ApiError ? err.message : "Failed to translate transcript.");
    } finally {
      setTranslating(false);
    }
  }

  const isInFlight =
    complaint.processing_state === "Queued" ||
    complaint.processing_state === "Transcribing" ||
    complaint.processing_state === "Translating" ||
    complaint.processing_state === "Analyzing";
  const needsTranslation = Boolean(
    complaint.english_translation ||
      (complaint.language && complaint.language.toLowerCase() !== "english"),
  );
  const transcriptVersion = complaint.transcript_version ?? 1;
  const analyzedVersion = complaint.analyzed_transcript_version ?? 1;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal" />
                {t("detail.analysisTitle")}
              </CardTitle>
              {complaint.reviewed_at ? (
                <Badge variant="success">
                  {t("detail.staffReviewedBy", { name: complaint.reviewed_by_name || "Staff" })}
                </Badge>
              ) : (
                <Badge variant="secondary">{t("detail.aiGeneratedUnverified")}</Badge>
              )}
            </div>
            <CardDescription className="mt-1">
              {complaint.reviewed_at
                ? t("detail.verifiedOn", {
                    date: new Date(complaint.reviewed_at).toLocaleString(),
                  })
                : t("detail.aiExtractedHint")}
            </CardDescription>
          </div>
          <ProcessingBadge state={complaint.processing_state} />
        </CardHeader>

        <CardContent className="space-y-4">
          <ProcessingProgressStepper
            state={complaint.processing_state}
            needsTranslation={needsTranslation}
          />

          {complaint.is_analysis_outdated && (
            <Alert kind="warning" title="Transcript edited after AI analysis">
              Current AI analysis reflects transcript v{analyzedVersion}, while the canonical transcript is now v{transcriptVersion}.
            </Alert>
          )}

          {isInFlight && (
            <Alert kind="info">
              {tProcessing(complaint.processing_state)}
            </Alert>
          )}

          {complaint.processing_state === "Failed" && (
            <div className="space-y-2.5">
              <Alert kind="error" title={t("submit.failedTitle")}>
                {complaint.processing_error ||
                  "Transcription or structured analysis could not be completed."}
              </Alert>
              <Button variant="outline" size="sm" loading={retrying} onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                {t("detail.retryProcessing")}
              </Button>
            </div>
          )}

          {complaint.needs_human_review && (
            <Alert kind="warning" title={t("detail.humanReviewTitle")}>
              {t("detail.humanReviewDesc")}
            </Alert>
          )}

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{t("list.colProduct")}</dt>
              <dd className="mt-1 text-sm font-medium text-foreground">{complaint.product || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{t("list.colCategory")}</dt>
              <dd className="mt-1 text-sm font-medium text-foreground">
                {complaint.category || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{t("list.colPriority")}</dt>
              <dd className="mt-1">
                <PriorityBadge priority={complaint.priority} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{t("detail.sentiment")}</dt>
              <dd className="mt-1 text-sm text-foreground">
                {complaint.sentiment || "—"}
                {complaint.sentiment_score !== null && complaint.sentiment_score !== undefined && (
                  <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                    ({complaint.sentiment_score > 0 ? "+" : ""}
                    {complaint.sentiment_score.toFixed(2)})
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{t("detail.language")}</dt>
              <dd className="mt-1 text-sm text-foreground">{complaint.language || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{t("detail.confidence")}</dt>
              <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                {complaint.confidence !== null ? `${Math.round(complaint.confidence * 100)}%` : "—"}
                <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                  v{analyzedVersion}
                </span>
              </dd>
            </div>
          </dl>

          {(complaint.priority_reason || complaint.evidence_quote) && (
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-border/80 bg-muted/30 p-3.5 sm:grid-cols-2">
              {complaint.priority_reason && (
                <div>
                  <p className="text-[11px] font-semibold text-foreground">Priority rationale</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {complaint.priority_reason}
                  </p>
                </div>
              )}
              {complaint.evidence_quote && (
                <div>
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
                    <Quote className="h-3 w-3 text-teal" />
                    Supporting evidence quote
                  </p>
                  <p className="mt-1 text-xs italic leading-relaxed text-foreground/90">
                    &ldquo;{complaint.evidence_quote}&rdquo;
                  </p>
                </div>
              )}
            </div>
          )}

          {(complaint.resolution_outcome || complaint.resolution_notes) && (
            <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/50 p-3.5 dark:border-emerald-900/70 dark:bg-emerald-950/30">
              <p className="text-xs font-semibold text-foreground">
                Resolution {complaint.resolution_outcome ? `· ${complaint.resolution_outcome}` : ""}
              </p>
              {complaint.resolution_notes && (
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-foreground/90">
                  {complaint.resolution_notes}
                </p>
              )}
            </div>
          )}

          <Separator />

          <div>
            <h3 className="text-xs font-medium text-muted-foreground">{t("list.colSummary")}</h3>
            <p className="mt-1 text-sm leading-relaxed text-foreground">
              {complaint.summary || t("list.noSummaryYet")}
            </p>
          </div>

          {complaint.customer_note && (
            <>
              <Separator />
              <div>
                <h3 className="text-xs font-medium text-muted-foreground">
                  {t("detail.writtenContext")}
                </h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                  {complaint.customer_note}
                </p>
              </div>
            </>
          )}

          {complaint.reviewed_at && complaint.original_ai_analysis && (
            <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">
                  {t("detail.originalSnapshot")}
                </h3>
                {complaint.correction_reason && (
                  <span className="text-[11px] text-muted-foreground">
                    Reason: {complaint.correction_reason}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-md border border-border/70 bg-background/70 p-2.5 space-y-1">
                  <p className="font-semibold text-muted-foreground">AI result (Original)</p>
                  <p>
                    {t("list.colProduct")}: {complaint.original_ai_analysis.product || "—"}
                  </p>
                  <p>
                    {t("list.colCategory")}: {complaint.original_ai_analysis.category || "—"}
                  </p>
                  <p>
                    {t("list.colPriority")}: {complaint.original_ai_analysis.priority || "—"}
                  </p>
                  <p>
                    {t("detail.sentiment")}: {complaint.original_ai_analysis.sentiment || "—"}
                  </p>
                  {complaint.original_ai_analysis.summary && (
                    <p className="text-muted-foreground">
                      Summary: {complaint.original_ai_analysis.summary}
                    </p>
                  )}
                </div>
                <div className="rounded-md border border-teal/30 bg-accent/20 p-2.5 space-y-1">
                  <p className="font-semibold text-foreground">Admin-corrected result (Active)</p>
                  <p>
                    {t("list.colProduct")}: {complaint.product || "—"}
                  </p>
                  <p>
                    {t("list.colCategory")}: {complaint.category || "—"}
                  </p>
                  <p>
                    {t("list.colPriority")}: {complaint.priority || "—"}
                  </p>
                  <p>
                    {t("detail.sentiment")}: {complaint.sentiment || "—"}
                  </p>
                  {complaint.summary && (
                    <p className="text-foreground/90">Summary: {complaint.summary}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-teal" />
              {t("detail.transcriptTitle")}
            </CardTitle>
            <Badge variant="teal">{t("detail.originalTranscriptBadge")}</Badge>
            <Badge variant="warning">{t("detail.machineGeneratedBadge")}</Badge>
          </div>

          {complaint.transcript && (
            <div className="flex flex-wrap items-center gap-2">
              {allowAdminTranscriptEdit && onEditTranscript && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingTranscript((prev) => !prev)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {editingTranscript ? "Cancel Edit" : "Edit Transcript"}
                </Button>
              )}
              {allowAdminTranscriptEdit && onReanalyze && (
                <Button
                  type="button"
                  variant={complaint.is_analysis_outdated ? "teal" : "outline"}
                  size="sm"
                  loading={reanalyzing}
                  onClick={() => void handleReanalyzeClick()}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Re-run Analysis
                </Button>
              )}
              <label htmlFor="transcript-translate-lang" className="text-xs text-muted-foreground">
                {t("detail.translateLabel")}
              </label>
              <NativeSelect
                id="transcript-translate-lang"
                aria-label="Target translation language"
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="h-8 w-auto text-xs"
              >
                {TRANSLATION_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </NativeSelect>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={translating}
                onClick={() => void handleTranslate()}
              >
                <Languages className="h-3.5 w-3.5" />
                {translating ? t("detail.translatingBtn") : t("detail.translateBtn")}
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {translationError && <Alert kind="error">{translationError}</Alert>}

          {editingTranscript ? (
            <form onSubmit={handleSaveTranscript} className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3.5">
              <div className="space-y-1">
                <Label htmlFor="edit-transcript-text">
                  Edit canonical transcript (original machine transcript remains preserved)
                </Label>
                <Textarea
                  id="edit-transcript-text"
                  rows={4}
                  required
                  minLength={3}
                  value={draftTranscript}
                  onChange={(e) => setDraftTranscript(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-transcript-reason">Reason for correction (optional)</Label>
                <Input
                  id="edit-transcript-reason"
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Clarified misheard product or billing details..."
                />
              </div>
              <Button type="submit" size="sm" loading={savingTranscript}>
                Save Transcript v{transcriptVersion + 1}
              </Button>
            </form>
          ) : (
            <div
              className={`grid grid-cols-1 gap-3 ${complaint.english_translation ? "md:grid-cols-2" : ""}`}
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    Original / Active Transcript (v{transcriptVersion})
                  </span>
                  {complaint.is_analysis_outdated && (
                    <Badge variant="warning">
                      <AlertTriangle className="h-3 w-3" />
                      Modified since v{analyzedVersion} analysis
                    </Badge>
                  )}
                </div>

                {complaint.transcript_segments &&
                complaint.transcript_segments.length > 0 &&
                !complaint.is_analysis_outdated ? (
                  <div className="space-y-1.5 rounded-lg border border-border bg-muted/30 p-3">
                    {complaint.transcript_segments.map((seg) => {
                      const isActive = playbackTime >= seg.start && playbackTime < seg.end;
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          onClick={() => onSeekAudio?.(seg.start)}
                          className={`flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${
                            isActive
                              ? "border border-teal/40 bg-accent text-accent-foreground"
                              : "hover:bg-background/80 text-foreground"
                          }`}
                        >
                          <span className="mt-0.5 shrink-0 font-mono text-[11px] font-medium text-teal">
                            [{formatSeconds(seg.start)}]
                          </span>
                          <span className="leading-relaxed">
                            {renderHighlightedText(seg.text, complaint.evidence_quote)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {complaint.transcript && (
                      <p className="text-[11px] text-muted-foreground">
                        Audio timestamps are unavailable for this recording; synchronized sentence-seek cannot be provided.
                      </p>
                    )}
                    <div className="whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3.5 text-sm leading-relaxed text-foreground">
                      {complaint.transcript
                        ? renderHighlightedText(complaint.transcript, complaint.evidence_quote)
                        : t("detail.transcriptPending")}
                    </div>
                  </div>
                )}

                {complaint.original_transcript &&
                  complaint.transcript &&
                  complaint.original_transcript !== complaint.transcript && (
                    <p className="rounded-md border border-border/70 bg-background/60 p-2.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        Machine original preserved:{" "}
                      </span>
                      {complaint.original_transcript}
                    </p>
                  )}
              </div>

              {complaint.english_translation && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">Canonical English Translation</span>
                    <Badge variant="outline">Auto-translated for AI triage</Badge>
                  </div>
                  <div className="whitespace-pre-wrap rounded-lg border border-teal/25 bg-accent/15 p-3.5 text-sm leading-relaxed text-foreground">
                    {renderHighlightedText(
                      complaint.english_translation,
                      complaint.evidence_quote,
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {allowAdminTranscriptEdit &&
            complaint.transcript_edits &&
            complaint.transcript_edits.length > 0 && (
              <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
                <button
                  type="button"
                  onClick={() => setShowEditHistory((prev) => !prev)}
                  className="flex w-full cursor-pointer items-center justify-between text-xs font-semibold text-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-teal" />
                    Transcript Edit History ({complaint.transcript_edits.length})
                  </span>
                  <span className="text-[11px] text-teal">
                    {showEditHistory ? "Hide" : "Show"}
                  </span>
                </button>
                {showEditHistory && (
                  <ul className="mt-2.5 divide-y divide-border text-xs">
                    {complaint.transcript_edits.map((edit) => (
                      <li key={edit.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>
                            v{edit.version_number} edited by{" "}
                            <strong className="text-foreground">{edit.editor_name}</strong>
                            {edit.edit_reason ? ` · ${edit.edit_reason}` : ""}
                          </span>
                          <span>{new Date(edit.created_at).toLocaleString()}</span>
                        </div>
                        <p className="line-clamp-2 text-foreground/90">{edit.new_transcript}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

          {translation && (
            <div className="space-y-2.5 rounded-lg border border-teal/30 bg-accent/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="teal">
                  {t("detail.translatedBadge", { language: translation.target_language })}
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setTranslation(null)}
                  className="h-7 px-2 text-xs"
                >
                  <X className="h-3.5 w-3.5" />
                  {t("detail.showOriginalOnly")}
                </Button>
              </div>
              {translation.translated_summary && (
                <div>
                  <p className="text-[11px] font-semibold text-foreground">
                    {t("detail.translatedSummaryHeading")}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground/90">
                    {translation.translated_summary}
                  </p>
                </div>
              )}
              {translation.translated_transcript && (
                <div>
                  <p className="text-[11px] font-semibold text-foreground">
                    {t("detail.translatedTranscriptHeading")}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {translation.translated_transcript}
                  </p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
