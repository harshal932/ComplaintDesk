"use client";

import React from "react";
import { useParams } from "next/navigation";

import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { ComplaintDetailView } from "@/components/complaints/ComplaintDetailView";

export default function AdminComplaintDetailPage() {
  const params = useParams<{ id: string }>();

  return (
    <ProtectedRoute allowedRoles={["support_agent", "admin"]}>
      <ComplaintDetailView
        complaintId={params.id}
        backHref="/admin/complaints"
        allowStaffControls={true}
      />
    </ProtectedRoute>
  );
}
