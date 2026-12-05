"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  FileAudio,
  Mic,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError, complaintsApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import type { ComplaintDetail, ProcessingStatusResponse } from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { Badge, ProcessingBadge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".wav", ".mp3", ".m4a", ".webm", ".ogg"];

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AudioUploadForm({ detailBasePath = "/complaints" }: { detailBasePath?: string }) {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [customerNote, setCustomerNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [submitted, setSubmitted] = useState<ComplaintDetail | null>(null);
  const [liveStatus, setLiveStatus] = useState<ProcessingStatusResponse | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      setRecordSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [recording]);

  function validateFile(candidate: File): string | null {
    if (candidate.size === 0) {
      return "The selected audio file is empty.";
    }
    if (candidate.size > MAX_BYTES) {
      return "File exceeds the 25 MB maximum upload size.";
    }
    const lower = candidate.name.toLowerCase();
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasAllowedExt) {
      return `Unsupported format. Allowed extensions: ${ALLOWED_EXTENSIONS.join(", ")}.`;
    }
    return null;
  }

  function handleSelect(candidate: File | null, localObjectUrl?: string | null) {
    setError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    if (!candidate) {
      setFile(null);
      return;
    }
    const validationErr = validateFile(candidate);
    if (validationErr) {
      setFile(null);
      setError(validationErr);
      return;
    }
    setFile(candidate);
    if (localObjectUrl) {
      setPreviewUrl(localObjectUrl);
    }
  }

  async function handleStartRecording() {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser. Please upload an audio file instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/ogg";
      const ext = mimeType.includes("ogg") ? "ogg" : "webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const recordedFile = new File([blob], `voice-complaint-${Date.now()}.${ext}`, {
          type: mimeType,
        });
        const objectUrl = URL.createObjectURL(blob);
        handleSelect(recordedFile, objectUrl);
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      };

      setRecordSeconds(0);
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone access denied or unavailable. Check browser permissions or upload a file.");
    }
  }

  function handleStopRecording() {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  }

  useEffect(() => {
    if (!submitted) return;
    const activeState = liveStatus?.processing_state || submitted.processing_state;
    if (activeState === "Completed" || activeState === "Failed") {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const next = await complaintsApi.getProcessingStatus(submitted.id);
        if (!cancelled) {
          setLiveStatus(next);
        }
      } catch {
        // Keep current status on transient poll hiccup
      }
    };

    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [submitted, liveStatus?.processing_state]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select or record an audio complaint first.");
      return;
    }
    setError(null);
    setUploading(true);
    setProgress(0);

    try {
      const created = await complaintsApi.uploadWithProgress(
        file,
        (pct) => {
          setProgress(pct);
        },
        customerNote,
      );
      setSubmitted(created);
      setLiveStatus({
        complaint_id: created.id,
        processing_state: created.processing_state,
        processing_error: created.processing_error,
        complaint_status: created.complaint_status,
        ai_analyzed_at: created.ai_analyzed_at,
      });
      handleSelect(null);
      setCustomerNote("");
      toast.success("Complaint audio uploaded. Transcription & AI analysis started.");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to upload complaint audio.");
      }
    } finally {
      setUploading(false);
    }
  }

  if (submitted) {
    const procState = liveStatus?.processing_state || submitted.processing_state;
    const procError = liveStatus?.processing_error ?? submitted.processing_error;

    return (
      <div className="space-y-4">
        <Alert
          kind={procState === "Failed" ? "error" : procState === "Completed" ? "success" : "info"}
          title={
            procState === "Completed"
              ? t("submit.doneTitle")
              : procState === "Failed"
                ? t("submit.failedTitle")
                : t("submit.runningTitle")
          }
        >
          Complaint <span className="font-mono font-medium">{submitted.id}</span> has been stored
          safely.{procError ? ` Error: ${procError}` : ""}
        </Alert>

        <Card className="bg-muted/40">
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-muted-foreground">
                {t("submit.fileLabel")}{" "}
                <strong className="text-foreground">{submitted.original_filename}</strong>
              </span>
              <div className="flex items-center gap-2">
                <StatusBadge status={liveStatus?.complaint_status || submitted.complaint_status} />
                <ProcessingBadge state={procState} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSubmitted(null);
                  setLiveStatus(null);
                }}
              >
                <Mic className="h-3.5 w-3.5" />
                {t("submit.submittedAnother")}
              </Button>
              <Button variant="teal" size="sm" asChild>
                <Link href={`${detailBasePath}/${submitted.id}`}>
                  {t("submit.openDetail")}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && <Alert kind="error">{error}</Alert>}

      <div
        className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center transition-colors hover:bg-muted/50"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (uploading || recording) return;
          const dropped = e.dataTransfer.files[0] || null;
          handleSelect(dropped);
        }}
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <FileAudio className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-semibold text-foreground">{t("submit.dropHeading")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("submit.dropHint")}</p>

        <input
          ref={inputRef}
          id="audio-file-input"
          type="file"
          accept=".wav,.mp3,.m4a,.webm,.ogg,audio/*"
          disabled={uploading || recording}
          onChange={(e) => handleSelect(e.target.files?.[0] || null)}
          className="sr-only"
        />

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {!recording ? (
            <Button
              type="button"
              variant="teal"
              size="sm"
              disabled={uploading}
              onClick={() => void handleStartRecording()}
            >
              <Mic className="h-3.5 w-3.5" />
              {t("cust.recordAudio")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleStopRecording}
            >
              <Square className="h-3.5 w-3.5" />
              {t("submit.stopRecording")} ({formatSeconds(recordSeconds)})
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading || recording}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            {t("submit.selectAudioFile")}
          </Button>
        </div>

        {recording && (
          <div className="mt-3 flex justify-center">
            <Badge variant="destructive">
              {t("submit.recordingBadge")} · {formatSeconds(recordSeconds)}
            </Badge>
          </div>
        )}

        {file && (
          <div className="mt-4 space-y-2 rounded-lg border border-border bg-card p-3 text-left text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-foreground">{file.name}</span>{" "}
                <span className="text-muted-foreground">({(file.size / 1024).toFixed(1)} KB)</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploading}
                onClick={() => handleSelect(null)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t("submit.clearFile")}
              </Button>
            </div>
            {previewUrl && (
              <audio controls src={previewUrl} className="w-full" aria-label="Recorded audio preview" />
            )}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="customer-note-input">{t("submit.noteLabel")}</Label>
        <Textarea
          id="customer-note-input"
          rows={3}
          maxLength={2000}
          disabled={uploading}
          value={customerNote}
          onChange={(e) => setCustomerNote(e.target.value)}
          placeholder={t("submit.notePlaceholder")}
        />
      </div>

      {uploading && (
        <div aria-live="polite" className="space-y-2">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{t("submit.uploading")}</span>
            <span className="font-mono font-semibold text-foreground">{progress}%</span>
          </div>
          <Progress value={progress} />
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        <Button type="submit" loading={uploading} disabled={!file || uploading || recording}>
          <Upload className="h-4 w-4" />
          {uploading ? t("submit.submittingBtn") : t("submit.submitBtn")}
        </Button>
      </div>
    </form>
  );
}
