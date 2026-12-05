"use client";

import React from "react";
import { History } from "lucide-react";

import { useLanguage } from "@/lib/i18n-context";
import type { StatusHistoryItem } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function StatusHistoryTimeline({ history }: { history: StatusHistoryItem[] }) {
  const { t, tStatus } = useLanguage();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="h-4 w-4 text-teal" />
          {t("detail.statusHistoryTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("detail.noStatusHistory")}</p>
        ) : (
          <ol className="space-y-3 border-l border-border pl-4">
            {history.map((item) => (
              <li key={item.id} className="relative text-sm">
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-teal"
                />
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium text-foreground">
                    {item.previous_status
                      ? `${tStatus(item.previous_status)} → ${tStatus(item.new_status)}`
                      : tStatus(item.new_status)}
                  </p>
                  <time className="text-xs text-muted-foreground">
                    {new Date(item.created_at).toLocaleString()}
                  </time>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("detail.updatedBy", { name: item.changed_by_name })}
                </p>
                {item.note && <p className="mt-1 text-xs text-foreground/90">{item.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
