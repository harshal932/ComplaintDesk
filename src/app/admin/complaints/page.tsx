"use client";

import React from "react";

import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { ComplaintsListView } from "@/components/complaints/ComplaintsListView";

export default function AdminComplaintsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();

  return (
    <ProtectedRoute allowedRoles={["support_agent", "admin"]}>
      <AppShell
        title={user?.role === "admin" ? t("list.adminQueueTitle") : t("list.agentQueueTitle")}
        breadcrumbs={[
          { label: "Admin", href: "/admin" },
          { label: t("nav.complaintsQueue") },
        ]}
      >
        <ComplaintsListView
          detailBasePath="/admin/complaints"
          enableInlineAssignment={user?.role === "admin"}
          enableCsvExport={true}
        />
      </AppShell>
    </ProtectedRoute>
  );
}
