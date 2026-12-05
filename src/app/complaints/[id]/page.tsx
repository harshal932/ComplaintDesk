"use client";

import React from "react";
import { useParams } from "next/navigation";

import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { ComplaintDetailView } from "@/components/complaints/ComplaintDetailView";

export default function ComplaintDetailPage() {
  const params = useParams<{ id: string }>();

  return (
    <ProtectedRoute>
      <ComplaintDetailView
        complaintId={params.id}
        backHref="/complaints"
        allowStaffControls={false}
      />
    </ProtectedRoute>
  );
}
