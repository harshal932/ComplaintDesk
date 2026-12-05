"use client";

import React from "react";
import { Mic } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AudioUploadForm } from "@/components/complaints/AudioUploadForm";

export default function SubmitComplaintPage() {
  const { user } = useAuth();
  const { t, tStatus } = useLanguage();
  const detailBasePath = user?.role === "customer" ? "/complaints" : "/admin/complaints";

  return (
    <ProtectedRoute allowedRoles={["customer", "admin"]}>
      <AppShell
        title={t("submit.pageTitle")}
        breadcrumbs={[
          {
            label: user?.role === "customer" ? t("shell.dashboard") : "Admin",
            href: user?.role === "customer" ? "/dashboard" : "/admin",
          },
          { label: t("nav.submitComplaint") },
        ]}
      >
        <div className="mx-auto max-w-2xl">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-teal" />
                {t("submit.cardTitle")}
              </CardTitle>
              <CardDescription>
                {t("submit.cardDescPrefix")}{" "}
                <strong className="text-foreground">{tStatus("Pending")}</strong>
                {t("submit.cardDescSuffix")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AudioUploadForm detailBasePath={detailBasePath} />
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
