"use client";

import React from "react";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";

import { useLanguage } from "@/lib/i18n-context";
import type {
  ComplaintPriority,
  ComplaintQueryParams,
  ComplaintSentiment,
  ComplaintStatus,
  ProcessingState,
  User,
} from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";

const CATEGORIES = [
  "Delivery",
  "Payment",
  "Product Quality",
  "Technical Issue",
  "Refund",
  "Account",
  "Other",
];

const PRIORITIES: ComplaintPriority[] = ["Urgent", "High", "Medium", "Low"];
const SENTIMENTS: ComplaintSentiment[] = ["Negative", "Neutral", "Positive"];
const LANGUAGES = ["English", "Hindi", "Marathi", "Hinglish", "Spanish", "French"];
const STATUSES: ComplaintStatus[] = [
  "New",
  "Pending",
  "In Progress",
  "Waiting for Customer",
  "Resolved",
  "Closed",
];
const PROCESSING_STATES: ProcessingState[] = [
  "Queued",
  "Transcribing",
  "Translating",
  "Analyzing",
  "Completed",
  "Failed",
];

export function ComplaintFilters({
  filters,
  onChange,
  onClear,
  agents = [],
  showAgentFilter = false,
}: {
  filters: ComplaintQueryParams;
  onChange: (next: Partial<ComplaintQueryParams>) => void;
  onClear: () => void;
  agents?: User[];
  showAgentFilter?: boolean;
}) {
  const { t, tPriority, tStatus, tProcessing } = useLanguage();

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 py-3.5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <SlidersHorizontal className="h-4 w-4 text-teal" />
          {t("list.searchFilters")}
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={onClear}>
          <RotateCcw className="h-3.5 w-3.5" />
          {t("list.clearFilters")}
        </Button>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="filter-q">
              {showAgentFilter ? t("list.searchStaffLabel") : t("list.searchCustomerLabel")}
            </Label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="filter-q"
                type="text"
                value={filters.q || ""}
                onChange={(e) => onChange({ q: e.target.value, page: 1 })}
                placeholder={t("list.searchInputPlaceholder")}
                className="pl-8"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-product">{t("list.product")}</Label>
            <Input
              id="filter-product"
              type="text"
              value={filters.product || ""}
              onChange={(e) => onChange({ product: e.target.value, page: 1 })}
              placeholder={t("list.productPlaceholder")}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-category">{t("list.category")}</Label>
            <NativeSelect
              id="filter-category"
              value={filters.category || ""}
              onChange={(e) => onChange({ category: e.target.value, page: 1 })}
            >
              <option value="">{t("list.allCategories")}</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-priority">{t("list.priority")}</Label>
            <NativeSelect
              id="filter-priority"
              value={filters.priority || ""}
              onChange={(e) =>
                onChange({ priority: e.target.value as ComplaintPriority | "", page: 1 })
              }
            >
              <option value="">{t("list.allPriorities")}</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {tPriority(p)}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-status">{t("list.status")}</Label>
            <NativeSelect
              id="filter-status"
              value={filters.status || ""}
              onChange={(e) =>
                onChange({ status: e.target.value as ComplaintStatus | "", page: 1 })
              }
            >
              <option value="">{t("list.allStatuses")}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {tStatus(s)}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-processing">{t("list.aiState")}</Label>
            <NativeSelect
              id="filter-processing"
              value={filters.processing_state || ""}
              onChange={(e) =>
                onChange({ processing_state: e.target.value as ProcessingState | "", page: 1 })
              }
            >
              <option value="">{t("list.allStates")}</option>
              {PROCESSING_STATES.map((st) => (
                <option key={st} value={st}>
                  {tProcessing(st)}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-sentiment">{t("detail.sentiment")}</Label>
            <NativeSelect
              id="filter-sentiment"
              value={filters.sentiment || ""}
              onChange={(e) =>
                onChange({ sentiment: e.target.value as ComplaintSentiment | "", page: 1 })
              }
            >
              <option value="">All sentiments</option>
              {SENTIMENTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-language">{t("detail.language")}</Label>
            <NativeSelect
              id="filter-language"
              value={filters.language || ""}
              onChange={(e) => onChange({ language: e.target.value, page: 1 })}
            >
              <option value="">All languages</option>
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </NativeSelect>
          </div>

          {showAgentFilter && (
            <div className="space-y-1">
              <Label htmlFor="filter-needs-review">Review queue</Label>
              <NativeSelect
                id="filter-needs-review"
                value={
                  filters.needs_human_review === true
                    ? "true"
                    : filters.needs_human_review === false
                      ? "false"
                      : ""
                }
                onChange={(e) =>
                  onChange({
                    needs_human_review:
                      e.target.value === "true" ? true : e.target.value === "false" ? false : "",
                    page: 1,
                  })
                }
              >
                <option value="">All items</option>
                <option value="true">Needs review only</option>
                <option value="false">Reviewed / confident</option>
              </NativeSelect>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="filter-date-from">{t("list.fromDate")}</Label>
            <Input
              id="filter-date-from"
              type="date"
              value={filters.date_from || ""}
              onChange={(e) => onChange({ date_from: e.target.value, page: 1 })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="filter-date-to">{t("list.toDate")}</Label>
            <Input
              id="filter-date-to"
              type="date"
              value={filters.date_to || ""}
              onChange={(e) => onChange({ date_to: e.target.value, page: 1 })}
            />
          </div>

          {showAgentFilter && (
            <div className="space-y-1">
              <Label htmlFor="filter-agent">{t("list.assignedAgent")}</Label>
              <NativeSelect
                id="filter-agent"
                value={filters.assigned_agent_id || ""}
                onChange={(e) => onChange({ assigned_agent_id: e.target.value, page: 1 })}
              >
                <option value="">{t("list.allAgents")}</option>
                <option value="unassigned">{t("list.unassigned")}</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          <div className={showAgentFilter ? "space-y-1" : "space-y-1 sm:col-span-2"}>
            <Label htmlFor="filter-sort">{t("list.sortBy")}</Label>
            <div className="flex gap-2">
              <NativeSelect
                id="filter-sort"
                value={filters.sort_by || "created_at"}
                onChange={(e) =>
                  onChange({
                    sort_by: e.target.value as ComplaintQueryParams["sort_by"],
                    page: 1,
                  })
                }
              >
                <option value="created_at">{t("list.sortCreated")}</option>
                <option value="priority">{t("list.sortPriority")}</option>
                <option value="status">{t("list.sortStatus")}</option>
                <option value="product">{t("list.sortProduct")}</option>
              </NativeSelect>
              <NativeSelect
                aria-label="Sort direction"
                value={filters.sort_dir || "desc"}
                onChange={(e) =>
                  onChange({ sort_dir: e.target.value as "asc" | "desc", page: 1 })
                }
                className="w-24 shrink-0"
              >
                <option value="desc">{t("list.sortDesc")}</option>
                <option value="asc">{t("list.sortAsc")}</option>
              </NativeSelect>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
