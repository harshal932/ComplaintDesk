"use client";

import React, { useEffect, useState } from "react";
import { Bell, Cpu, Save, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { ApiError, dashboardApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { AdminSettings } from "@/lib/types";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

export default function AdminSettingsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [categoriesText, setCategoriesText] = useState("");
  const [keywordsText, setKeywordsText] = useState("");
  const [slaUrgent, setSlaUrgent] = useState(4);
  const [slaHigh, setSlaHigh] = useState(24);
  const [slaMedium, setSlaMedium] = useState(72);
  const [slaLow, setSlaLow] = useState(120);
  const [maxAudioMb, setMaxAudioMb] = useState(25);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.7);
  const [notifyNew, setNotifyNew] = useState(true);
  const [notifyUrgent, setNotifyUrgent] = useState(true);
  const [notifyAiFailure, setNotifyAiFailure] = useState(true);
  const [notifyHumanReview, setNotifyHumanReview] = useState(true);
  const [notifySlaBreach, setNotifySlaBreach] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function hydrateForm(data: AdminSettings) {
    setSettings(data);
    setCategoriesText(data.categories.join(", "));
    setKeywordsText(data.urgent_keywords.join(", "));
    setSlaUrgent(data.sla_urgent_hours);
    setSlaHigh(data.sla_high_hours);
    setSlaMedium(data.sla_medium_hours);
    setSlaLow(data.sla_low_hours);
    setMaxAudioMb(Math.max(1, Math.round(data.max_audio_size_bytes / 1_048_576)));
    setConfidenceThreshold(data.human_review_confidence_threshold);
    setNotifyNew(data.notify_on_new_complaint);
    setNotifyUrgent(data.notify_on_urgent);
    setNotifyAiFailure(data.notify_on_ai_failure);
    setNotifyHumanReview(data.notify_on_human_review);
    setNotifySlaBreach(data.notify_on_sla_breach);
  }

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await dashboardApi.getAdminSettings();
        if (active) hydrateForm(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load system settings.");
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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsedCategories = categoriesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedKeywords = keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (parsedCategories.length === 0) {
      setError("Provide at least one complaint category.");
      return;
    }

    setSaving(true);
    try {
      const updated = await dashboardApi.updateAdminSettings({
        categories: parsedCategories,
        urgent_keywords: parsedKeywords,
        sla_urgent_hours: slaUrgent,
        sla_high_hours: slaHigh,
        sla_medium_hours: slaMedium,
        sla_low_hours: slaLow,
        max_audio_size_bytes: Math.max(1, maxAudioMb) * 1_048_576,
        human_review_confidence_threshold: confidenceThreshold,
        notify_on_new_complaint: notifyNew,
        notify_on_urgent: notifyUrgent,
        notify_on_ai_failure: notifyAiFailure,
        notify_on_human_review: notifyHumanReview,
        notify_on_sla_breach: notifySlaBreach,
      });
      hydrateForm(updated);
      const msg = "Operational settings saved to database and applied immediately.";
      setSuccess(msg);
      toast.success("System settings saved.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save system settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <AppShell
        title={t("sysSettings.title")}
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: t("nav.systemSettings") }]}
      >
        {loading && (
          <div className="space-y-6">
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        )}
        {error && <Alert kind="error">{error}</Alert>}
        {success && <Alert kind="success">{success}</Alert>}

        {settings && !loading && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-teal" />
                  {t("sysSettings.healthTitle")}
                </CardTitle>
                <CardDescription>{t("sysSettings.healthDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <dt className="text-muted-foreground">{t("sysSettings.sttProvider")}</dt>
                    <dd className="mt-1 font-mono font-semibold text-foreground">
                      {settings.stt_provider}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <dt className="text-muted-foreground">{t("sysSettings.llmProvider")}</dt>
                    <dd className="mt-1 font-mono font-semibold text-foreground">
                      {settings.llm_provider}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <dt className="text-muted-foreground">{t("sysSettings.aiKeys")}</dt>
                    <dd className="mt-1.5">
                      <Badge variant={settings.ai_credentials_configured ? "success" : "warning"}>
                        {settings.ai_credentials_configured
                          ? t("sysSettings.configured")
                          : t("sysSettings.missing")}
                      </Badge>
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <dt className="text-muted-foreground">{t("sysSettings.googleOAuth")}</dt>
                    <dd className="mt-1.5">
                      <Badge variant={settings.google_oauth_configured ? "teal" : "secondary"}>
                        {settings.google_oauth_configured
                          ? t("sysSettings.enabled")
                          : t("sysSettings.notConfigured")}
                      </Badge>
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <dt className="text-muted-foreground">{t("sysSettings.smtpEmail")}</dt>
                    <dd className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant={settings.smtp_configured ? "success" : "secondary"}>
                        {settings.smtp_configured
                          ? t("sysSettings.configured")
                          : t("sysSettings.notConfigured")}
                      </Badge>
                      <Badge variant="outline" className="font-mono text-[10px] uppercase">
                        {settings.smtp_protocol || "starttls"}
                      </Badge>
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-teal" />
                  {t("sysSettings.policyTitle")}
                </CardTitle>
                <CardDescription>{t("sysSettings.policyDesc")}</CardDescription>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleSave} className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-categories">
                        {t("sysSettings.allowedCategories")}
                      </Label>
                      <Textarea
                        id="settings-categories"
                        rows={3}
                        required
                        value={categoriesText}
                        onChange={(e) => setCategoriesText(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-keywords">{t("sysSettings.urgentKeywords")}</Label>
                      <Textarea
                        id="settings-keywords"
                        rows={3}
                        value={keywordsText}
                        onChange={(e) => setKeywordsText(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                    <div className="space-y-1.5">
                      <Label htmlFor="sla-urgent">{t("sysSettings.slaUrgent")}</Label>
                      <Input
                        id="sla-urgent"
                        type="number"
                        min={1}
                        max={720}
                        required
                        value={slaUrgent}
                        onChange={(e) => setSlaUrgent(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sla-high">{t("sysSettings.slaHigh")}</Label>
                      <Input
                        id="sla-high"
                        type="number"
                        min={1}
                        max={720}
                        required
                        value={slaHigh}
                        onChange={(e) => setSlaHigh(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sla-medium">{t("sysSettings.slaMedium")}</Label>
                      <Input
                        id="sla-medium"
                        type="number"
                        min={1}
                        max={720}
                        required
                        value={slaMedium}
                        onChange={(e) => setSlaMedium(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sla-low">{t("sysSettings.slaLow")}</Label>
                      <Input
                        id="sla-low"
                        type="number"
                        min={1}
                        max={720}
                        required
                        value={slaLow}
                        onChange={(e) => setSlaLow(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="max-audio-mb">{t("sysSettings.maxAudioMb")}</Label>
                      <Input
                        id="max-audio-mb"
                        type="number"
                        min={1}
                        max={100}
                        required
                        value={maxAudioMb}
                        onChange={(e) => setMaxAudioMb(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="confidence-threshold">
                        {t("sysSettings.reviewThreshold")}
                      </Label>
                      <Input
                        id="confidence-threshold"
                        type="number"
                        min={0.1}
                        max={0.99}
                        step={0.05}
                        required
                        value={confidenceThreshold}
                        onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Bell className="h-3.5 w-3.5 text-teal" />
                      {t("sysSettings.notificationsHeading")}
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <Checkbox
                          checked={notifyNew}
                          onCheckedChange={(v) => setNotifyNew(v === true)}
                        />
                        {t("sysSettings.ruleNew")}
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <Checkbox
                          checked={notifyUrgent}
                          onCheckedChange={(v) => setNotifyUrgent(v === true)}
                        />
                        {t("sysSettings.ruleUrgent")}
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <Checkbox
                          checked={notifyAiFailure}
                          onCheckedChange={(v) => setNotifyAiFailure(v === true)}
                        />
                        {t("sysSettings.ruleAiFail")}
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <Checkbox
                          checked={notifyHumanReview}
                          onCheckedChange={(v) => setNotifyHumanReview(v === true)}
                        />
                        {t("sysSettings.ruleHumanReview")}
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <Checkbox
                          checked={notifySlaBreach}
                          onCheckedChange={(v) => setNotifySlaBreach(v === true)}
                        />
                        {t("sysSettings.ruleSlaBreach")}
                      </label>
                    </div>
                  </div>

                  <Separator />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {settings.updated_at
                        ? `Last saved ${new Date(settings.updated_at).toLocaleString()}`
                        : "Using default environment policy until first save."}
                    </span>
                    <Button type="submit" size="sm" loading={saving}>
                      <Save className="h-3.5 w-3.5" />
                      {t("sysSettings.saveSettingsBtn")}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
