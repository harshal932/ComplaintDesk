"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Clock,
  FileAudio,
  FileCheck2,
  Languages,
  Lock,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { LOCALE_OPTIONS } from "@/lib/i18n";
import { useLanguage } from "@/lib/i18n-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LanguageSelector } from "@/components/ui/LanguageSelector";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const SAMPLE_WAVEFORM = [
  28, 42, 65, 48, 82, 92, 60, 38, 74, 88, 54, 40, 78, 95, 70, 44, 62, 85, 50, 36, 72, 90, 58, 46,
  68, 80, 44, 30,
];

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const { locale, setLocale, t } = useLanguage();
  const [previewTab, setPreviewTab] = useState("intake");

  const dashboardHref =
    user?.role === "admin" || user?.role === "support_agent" ? "/admin" : "/dashboard";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top SaaS Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <AudioWaveform className="h-4 w-4 text-teal" />
            </span>
            <span className="text-sm font-semibold text-foreground">{t("app.name")}</span>
          </Link>

          <nav aria-label="Marketing" className="hidden items-center gap-6 text-xs font-medium text-muted-foreground md:flex">
            <a href="#workflow" className="transition-colors hover:text-foreground">
              {t("landing.navWorkflow")}
            </a>
            <a href="#features" className="transition-colors hover:text-foreground">
              {t("landing.navFeatures")}
            </a>
            <a href="#portals" className="transition-colors hover:text-foreground">
              {t("landing.navRoles")}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSelector />
            <ThemeToggle />
            {!isLoading && user ? (
              <Button variant="teal" size="sm" asChild>
                <Link href={dashboardHref}>
                  {t("landing.navOpenDashboard")}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
                  <Link href="/login">{t("landing.navSignIn")}</Link>
                </Button>
                <Button variant="default" size="sm" asChild>
                  <Link href="/signup">{t("landing.navGetStarted")}</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="animate-saas-enter">
        {/* Hero + Interactive Workspace Preview */}
        <section className="border-b border-border/70 bg-card/50 py-12 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-3xl text-center">
              <Badge variant="teal" className="mb-4 px-2.5 py-1 text-[11px] font-medium">
                <Sparkles className="h-3 w-3" />
                {t("landing.badge")}
              </Badge>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
                {t("landing.heroTitle")}
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                {t("landing.heroSubtitle")}
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {user ? (
                  <>
                    <Button variant="teal" size="lg" asChild>
                      <Link href={dashboardHref}>
                        {t("landing.ctaDashboard")}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button variant="outline" size="lg" asChild>
                      <Link href="/submit">
                        <Mic className="h-4 w-4" />
                        {t("landing.ctaPrimary")}
                      </Link>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="teal" size="lg" asChild>
                      <Link href="/signup">
                        {t("landing.ctaSignUp")}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button variant="outline" size="lg" asChild>
                      <Link href="/login?mode=admin">
                        <ShieldCheck className="h-4 w-4" />
                        {t("landing.ctaAdmin")}
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Interactive SaaS Workspace Preview Frame */}
            <div className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-xl border border-border bg-card shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                    ComplaintDesk · Workspace
                  </span>
                </div>
                <Tabs value={previewTab} onValueChange={setPreviewTab}>
                  <TabsList className="h-8">
                    <TabsTrigger value="intake" className="text-xs">
                      <Mic className="h-3 w-3" />
                      {t("landing.previewTabIntake")}
                    </TabsTrigger>
                    <TabsTrigger value="pipeline" className="text-xs">
                      <Sparkles className="h-3 w-3" />
                      {t("landing.previewTabPipeline")}
                    </TabsTrigger>
                    <TabsTrigger value="queue" className="text-xs">
                      <ShieldCheck className="h-3 w-3" />
                      {t("landing.previewTabQueue")}
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Dark Navy Sidebar Mini Preview */}
                <div className="hidden border-r border-sidebar-border bg-sidebar p-4 text-sidebar-foreground lg:col-span-3 lg:block">
                  <div className="flex items-center gap-2 border-b border-sidebar-border pb-3">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-teal text-teal-foreground">
                      <AudioWaveform className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-semibold text-sidebar-accent-foreground">
                      {t("app.name")}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1 text-xs">
                    {[
                      { label: t("nav.staffDashboard"), active: previewTab === "intake" },
                      { label: t("nav.complaintsQueue"), active: previewTab === "queue" },
                      { label: t("detail.analysisTitle"), active: previewTab === "pipeline" },
                      { label: t("nav.analytics"), active: false },
                      { label: t("nav.systemSettings"), active: false },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className={`rounded-md px-2.5 py-1.5 ${
                          row.active
                            ? "bg-sidebar-primary font-medium text-sidebar-primary-foreground"
                            : "text-sidebar-foreground/75"
                        }`}
                      >
                        {row.label}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Light SaaS Canvas Preview */}
                <div className="p-5 sm:p-6 lg:col-span-9">
                  <Tabs value={previewTab} onValueChange={setPreviewTab}>
                    <TabsContent value="intake" className="mt-0 space-y-4">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {t("landing.previewIntakeTitle")}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t("landing.previewIntakeDesc")}
                        </p>
                      </div>
                      <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                            <FileAudio className="h-3.5 w-3.5 text-teal" />
                            {t("landing.previewSampleLabel")} (WAV)
                          </span>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            00:24 · {t("cust.pending")}
                          </Badge>
                        </div>
                        <div className="mt-3 flex h-10 items-center gap-1" aria-hidden="true">
                          {SAMPLE_WAVEFORM.map((heightPct, idx) => (
                            <span
                              key={idx}
                              style={{ height: `${heightPct}%` }}
                              className={`flex-1 rounded-full ${
                                idx < 16 ? "bg-teal" : "bg-border"
                              }`}
                            />
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>{t("landing.previewSampleStage")}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-teal">
                            <Upload className="h-3 w-3" />
                            25 MB Max
                          </span>
                        </div>
                      </div>
                    </TabsContent>

                    <TabsContent value="pipeline" className="mt-0 space-y-4">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {t("landing.previewPipelineTitle")}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t("landing.previewPipelineDesc")}
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-border bg-muted/20 p-3.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              {t("detail.transcriptTitle")}
                            </span>
                            <Badge variant="teal">{t("detail.originalTranscriptBadge")}</Badge>
                          </div>
                          <p className="mt-2 leading-relaxed text-muted-foreground">
                            “मेरा AeroCharge Pro 65W ऑर्डर चार्जिंग के समय बहुत गर्म हो रहा है।”
                          </p>
                        </div>
                        <div className="rounded-lg border border-border bg-card p-3.5 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="warning">{t("admin.kpiUrgentHigh")}</Badge>
                            <Badge variant="info">{t("cust.inProgress")}</Badge>
                            <Badge variant="secondary">Hindi</Badge>
                          </div>
                          <p className="mt-2 leading-relaxed text-foreground/90">
                            Customer reports overheating on AeroCharge Pro 65W during charging;
                            routed for priority inspection.
                          </p>
                        </div>
                      </div>
                    </TabsContent>

                    <TabsContent value="queue" className="mt-0 space-y-4">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {t("landing.previewQueueTitle")}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t("landing.previewQueueDesc")}
                        </p>
                      </div>
                      <div className="divide-y divide-border rounded-lg border border-border text-xs">
                        {[
                          {
                            id: "8f31a20b",
                            product: "AeroCharge Pro 65W",
                            sla: "2.4h left",
                            tone: "destructive" as const,
                            state: "Urgent",
                          },
                          {
                            id: "4c92d11e",
                            product: "SoundWave Mini",
                            sla: "18.0h left",
                            tone: "info" as const,
                            state: "In Progress",
                          },
                          {
                            id: "1b7e904a",
                            product: "CloudSync Dock",
                            sla: "SLA Met",
                            tone: "success" as const,
                            state: "Resolved",
                          },
                        ].map((row) => (
                          <div
                            key={row.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                          >
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-medium text-teal">{row.id}</span>
                              <span className="font-medium text-foreground">{row.product}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground">{row.sla}</span>
                              <Badge variant={row.tone}>{row.state}</Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </TabsContent>
                  </Tabs>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Audio-to-Text-to-AI Workflow */}
        <section id="workflow" className="border-b border-border/70 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {t("landing.workflowHeading")}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("landing.workflowSub")}</p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: Mic, title: t("landing.step1Title"), desc: t("landing.step1Desc") },
                { icon: AudioWaveform, title: t("landing.step2Title"), desc: t("landing.step2Desc") },
                { icon: Sparkles, title: t("landing.step3Title"), desc: t("landing.step3Desc") },
                { icon: CheckCircle2, title: t("landing.step4Title"), desc: t("landing.step4Desc") },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <Card key={step.title} className="hover:border-teal/40">
                    <CardHeader className="border-none pb-0">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-secondary text-teal">
                        <Icon className="h-4 w-4" />
                      </span>
                      <CardTitle className="mt-3 text-sm">{step.title}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs leading-relaxed text-muted-foreground">{step.desc}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="features" className="border-b border-border/70 bg-card/40 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {t("landing.featuresHeading")}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("landing.featuresSub")}</p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { icon: AudioWaveform, title: t("landing.feat1Title"), desc: t("landing.feat1Desc") },
                { icon: Languages, title: t("landing.feat2Title"), desc: t("landing.feat2Desc") },
                { icon: ShieldAlert, title: t("landing.feat3Title"), desc: t("landing.feat3Desc") },
                { icon: FileCheck2, title: t("landing.feat4Title"), desc: t("landing.feat4Desc") },
                { icon: Clock, title: t("landing.feat5Title"), desc: t("landing.feat5Desc") },
                { icon: Lock, title: t("landing.feat6Title"), desc: t("landing.feat6Desc") },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <Card key={feat.title}>
                    <CardContent className="space-y-2.5 p-5">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-accent text-accent-foreground">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h3 className="text-sm font-semibold text-foreground">{feat.title}</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">{feat.desc}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* Customer & Admin Workflows */}
        <section id="portals" className="py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {t("landing.rolesHeading")}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{t("landing.rolesSub")}</p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t("landing.custCardTitle")}</CardTitle>
                  <CardDescription>{t("landing.custCardSub")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2.5 text-xs text-muted-foreground">
                    {[
                      t("landing.custBullet1"),
                      t("landing.custBullet2"),
                      t("landing.custBullet3"),
                    ].map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  <Button variant="default" size="sm" asChild>
                    <Link href={user ? dashboardHref : "/login"}>
                      {t("landing.custCta")}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>

              <Card className="border-sidebar-border bg-sidebar text-sidebar-foreground">
                <CardHeader className="border-sidebar-border">
                  <CardTitle className="text-base text-sidebar-accent-foreground">
                    {t("landing.adminCardTitle")}
                  </CardTitle>
                  <CardDescription className="text-sidebar-foreground/75">
                    {t("landing.adminCardSub")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2.5 text-xs text-sidebar-foreground/85">
                    {[
                      t("landing.adminBullet1"),
                      t("landing.adminBullet2"),
                      t("landing.adminBullet3"),
                    ].map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  <Button variant="teal" size="sm" asChild>
                    <Link href={user?.role === "customer" ? "/login?mode=admin" : user ? "/admin" : "/login?mode=admin"}>
                      {t("landing.adminCta")}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-8">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <AudioWaveform className="h-4 w-4 text-teal" />
              <span className="text-sm font-semibold text-foreground">{t("app.name")}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t("landing.footerTagline")}</p>
            <p className="text-[11px] text-muted-foreground/80">{t("landing.footerRights")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-3 text-muted-foreground">
              <Link href="/login" className="hover:text-foreground">
                {t("auth.customerLogin")}
              </Link>
              <Link href="/login?mode=admin" className="hover:text-foreground">
                {t("auth.adminLogin")}
              </Link>
              <Link href="/signup?mode=admin" className="hover:text-foreground">
                {t("auth.adminReg")}
              </Link>
            </div>
            <div className="flex items-center gap-1.5 border-l border-border pl-4">
              {LOCALE_OPTIONS.slice(0, 3).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLocale(opt.code)}
                  className={`cursor-pointer rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    locale === opt.code
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {opt.nativeLabel}
                </button>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
