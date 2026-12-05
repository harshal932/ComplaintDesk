"use client";

import React from "react";
import Link from "next/link";
import { FileAudio } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { Button } from "@/components/ui/Button";
import { ComplaintsListView } from "@/components/complaints/ComplaintsListView";

export default function ComplaintsListPage() {
  const { user } = useAuth();
  const { t } = useLanguage();

  return (
    <ProtectedRoute>
      <AppShell
        title={user?.role === "customer" ? t("list.myComplaintsTitle") : t("list.allComplaintsTitle")}
        breadcrumbs={[
          {
            label: user?.role === "customer" ? t("shell.dashboard") : "Admin",
            href: user?.role === "customer" ? "/dashboard" : "/admin",
          },
          {
            label:
              user?.role === "customer" ? t("list.myComplaintsTitle") : t("list.allComplaintsTitle"),
          },
        ]}
      >
        {user && (user.role === "customer" || user.role === "admin") && (
          <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
            <Button variant="teal" size="sm" asChild>
              <Link href="/submit">
                <FileAudio className="h-3.5 w-3.5" />
                {t("cust.submitComplaint")}
              </Link>
            </Button>
          </div>
        )}
        <ComplaintsListView detailBasePath="/complaints" />
      </AppShell>
    </ProtectedRoute>
  );
}
