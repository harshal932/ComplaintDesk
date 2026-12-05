"use client";

import React from "react";
import { Shield } from "lucide-react";

import { useLanguage } from "@/lib/i18n-context";
import type { AuditLogItem } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AuditLogPanel({ logs }: { logs: AuditLogItem[] }) {
  const { t } = useLanguage();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-teal" />
          {t("detail.auditTrailTitle")}
        </CardTitle>
        <CardDescription>{t("detail.auditTrailDesc")}</CardDescription>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("detail.noAudit")}</p>
        ) : (
          <ul className="divide-y divide-border text-xs">
            {logs.map((log) => (
              <li key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {log.action}
                  </Badge>
                  <time className="text-[11px] text-muted-foreground">
                    {new Date(log.created_at).toLocaleString()}
                  </time>
                </div>
                <p className="mt-1 text-muted-foreground">Actor: {log.actor_name}</p>
                {log.details && <p className="mt-0.5 text-foreground/90">{log.details}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
