"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, Volume2 } from "lucide-react";

import { ApiError, complaintsApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const BAR_COUNT = 48;
const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function buildFallbackWaveform(seedText: string): number[] {
  let seed = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    seed = (seed * 31 + seedText.charCodeAt(i)) % 997;
  }
  return Array.from({ length: BAR_COUNT }, (_, idx) => {
    const wave = Math.abs(Math.sin((idx + 1 + seed % 7) * 0.42)) * 0.65 + 0.25;
    return Math.min(1, Math.max(0.2, Number(wave.toFixed(2))));
  });
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AuthorizedAudioPlayer({
  complaintId,
  filename,
  mimeType,
  sizeBytes,
  seekRequest,
  onPlaybackTimeChange,
}: {
  complaintId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  seekRequest?: { time: number; seq: number } | null;
  onPlaybackTimeChange?: (seconds: number) => void;
}) {
  const { t } = useLanguage();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const fallbackBars = useMemo(() => buildFallbackWaveform(complaintId + filename), [complaintId, filename]);
  const [waveformBars, setWaveformBars] = useState<number[]>(fallbackBars);

  useEffect(() => {
    setWaveformBars(fallbackBars);
  }, [fallbackBars]);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function loadAudio() {
      setLoading(true);
      setError(null);
      try {
        const result = await complaintsApi.fetchAuthorizedAudioUrl(complaintId);
        createdUrl = result.url;
        if (!active) {
          URL.revokeObjectURL(result.url);
          return;
        }
        setObjectUrl(result.url);

        // Compute true amplitude peaks when Web Audio API is supported in the browser
        if (typeof window !== "undefined" && typeof AudioContext !== "undefined") {
          try {
            const resp = await fetch(result.url);
            const buf = await resp.arrayBuffer();
            const ctx = new AudioContext();
            const decoded = await ctx.decodeAudioData(buf);
            const channel = decoded.getChannelData(0);
            const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT));
            const peaks: number[] = [];
            for (let i = 0; i < BAR_COUNT; i += 1) {
              const start = i * blockSize;
              let maxAmp = 0;
              for (let j = 0; j < blockSize && start + j < channel.length; j += 1) {
                const abs = Math.abs(channel[start + j] ?? 0);
                if (abs > maxAmp) maxAmp = abs;
              }
              peaks.push(Math.max(0.18, Math.min(1, maxAmp)));
            }
            if (active && peaks.length === BAR_COUNT) {
              setWaveformBars(peaks);
            }
            void ctx.close().catch(() => {});
          } catch {
            // Keep clean deterministic waveform bars if browser cannot decode compressed blob
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Unable to load audio recording.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadAudio();
    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [complaintId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !seekRequest) return;
    const bounded = duration > 0 ? Math.min(duration, Math.max(0, seekRequest.time)) : Math.max(0, seekRequest.time);
    el.currentTime = bounded;
    setCurrentTime(bounded);
    onPlaybackTimeChange?.(bounded);
    void el.play().catch(() => {});
  }, [seekRequest, duration, onPlaybackTimeChange]);

  function handlePlaybackRateChange(rate: number) {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }

  function handleTogglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }

  function handleSeekFraction(fraction: number) {
    const el = audioRef.current;
    if (!el || !duration) return;
    const nextTime = Math.max(0, Math.min(duration, fraction * duration));
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
    onPlaybackTimeChange?.(nextTime);
  }

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-teal" />
          <CardTitle>{t("detail.audioTitle")}</CardTitle>
        </div>
        <CardDescription>
          {filename} · {mimeType} · {(sizeBytes / 1024).toFixed(1)} KB
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {loading && (
          <div className="space-y-2">
            <Skeleton className="h-14 w-full rounded-lg" />
            <p className="text-[11px] text-muted-foreground">{t("detail.loadingAudio")}</p>
          </div>
        )}
        {error && <Alert kind="error">{error}</Alert>}

        {objectUrl && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <Button
                type="button"
                variant="teal"
                size="icon"
                onClick={handleTogglePlay}
                aria-label={playing ? t("detail.pauseAudio") : t("detail.playAudio")}
                className="h-9 w-9 shrink-0 rounded-full"
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>

              <div
                role="slider"
                tabIndex={0}
                aria-label={t("detail.waveformAria")}
                aria-valuemin={0}
                aria-valuemax={Math.round(duration || 100)}
                aria-valuenow={Math.round(currentTime)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") handleSeekFraction(Math.min(1, progressRatio + 0.05));
                  if (e.key === "ArrowLeft") handleSeekFraction(Math.max(0, progressRatio - 0.05));
                }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
                  handleSeekFraction(ratio);
                }}
                className="flex h-11 flex-1 cursor-pointer items-center gap-0.5 select-none"
              >
                {waveformBars.map((amp, idx) => {
                  const barFraction = (idx + 1) / waveformBars.length;
                  const active = barFraction <= progressRatio;
                  return (
                    <span
                      key={idx}
                      style={{ height: `${Math.round(amp * 100)}%` }}
                      className={`flex-1 rounded-full transition-colors ${
                        active ? "bg-teal" : "bg-border hover:bg-muted-foreground/50"
                      }`}
                    />
                  );
                })}
              </div>

              <div className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <audio
                ref={audioRef}
                controls
                preload="metadata"
                src={objectUrl}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onLoadedMetadata={(e) => {
                  e.currentTarget.playbackRate = playbackRate;
                  setDuration(e.currentTarget.duration || 0);
                }}
                onTimeUpdate={(e) => {
                  const tNow = e.currentTarget.currentTime || 0;
                  setCurrentTime(tNow);
                  onPlaybackTimeChange?.(tNow);
                }}
                className="w-full"
                aria-label={`Audio playback for ${filename}`}
              />
              <div className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-muted/40 p-1">
                {PLAYBACK_SPEEDS.map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    aria-label={`Playback speed ${speed}x`}
                    onClick={() => handlePlaybackRateChange(speed)}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                      playbackRate === speed
                        ? "bg-teal text-teal-foreground"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {speed}x
                  </button>
                ))}
              </div>
              <Button variant="outline" size="sm" asChild className="shrink-0">
                <a href={objectUrl} download={filename}>
                  <Download className="h-3.5 w-3.5" />
                  {t("detail.downloadAudio")}
                </a>
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
