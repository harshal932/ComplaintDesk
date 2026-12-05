"use client";

import React, { useState } from "react";
import { Download } from "lucide-react";

import { ApiError, complaintsApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import type { ComplaintQueryParams } from "@/lib/types";
import { Button } from "@/components/ui/Button";

/**
 * Triggers an authorized CSV download of filtered complaints via the backend export endpoint.
 */
export function ExportCsvButton({
  params = {},
  label,
  filename = "complaints-export.csv",
  onError,
}: {
  params?: ComplaintQueryParams;
  label?: string;
  filename?: string;
  onError?: (message: string) => void;
}) {
  const { t } = useLanguage();
  const [exporting, setExporting] = useState(false);
  const buttonLabel = label ?? t("list.exportCsv");

  async function handleExport() {
    setExporting(true);
    try {
      const blob = await complaintsApi.exportCsv(params);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      onError?.(err instanceof ApiError ? err.message : "Failed to export CSV.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      loading={exporting}
      onClick={() => void handleExport()}
    >
      <Download className="h-3.5 w-3.5" />
      {buttonLabel}
    </Button>
  );
}
