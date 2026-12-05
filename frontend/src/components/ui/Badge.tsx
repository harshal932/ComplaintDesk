"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Shield,
  Sparkles,
  UserCheck,
  User as UserIcon,
  XCircle,
} from "lucide-react";

import { useLanguage } from "@/lib/i18n-context";
import type { ComplaintPriority, ComplaintStatus, ProcessingState, UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors [&>svg]:h-3 [&>svg]:w-3 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border bg-secondary text-secondary-foreground",
        teal: "border-teal/30 bg-accent text-accent-foreground",
        outline: "border-border bg-background text-foreground",
        destructive:
          "border-red-200 bg-red-50 text-red-700 dark:border-red-900/80 dark:bg-red-950/60 dark:text-red-300",
        warning:
          "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/80 dark:bg-amber-950/60 dark:text-amber-300",
        success:
          "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/80 dark:bg-emerald-950/60 dark:text-emerald-300",
        info: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/80 dark:bg-sky-950/60 dark:text-sky-300",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export function PriorityBadge({ priority }: { priority: ComplaintPriority | null }) {
  const { tPriority } = useLanguage();
  if (!priority) {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        {tPriority(null)}
      </Badge>
    );
  }
  const map: Record<
    ComplaintPriority,
    { variant: VariantProps<typeof badgeVariants>["variant"]; Icon: React.ComponentType<{ className?: string }> }
  > = {
    Urgent: { variant: "destructive", Icon: Flame },
    High: { variant: "warning", Icon: AlertTriangle },
    Medium: { variant: "info", Icon: AlertOctagon },
    Low: { variant: "secondary", Icon: Clock },
  };
  const { variant, Icon } = map[priority];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {tPriority(priority)}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const { tStatus } = useLanguage();
  const map: Record<
    ComplaintStatus,
    { variant: VariantProps<typeof badgeVariants>["variant"]; Icon: React.ComponentType<{ className?: string }> }
  > = {
    Pending: { variant: "secondary", Icon: Clock },
    New: { variant: "teal", Icon: Sparkles },
    "In Progress": { variant: "info", Icon: Loader2 },
    "Waiting for Customer": { variant: "warning", Icon: Clock },
    Resolved: { variant: "success", Icon: CheckCircle2 },
    Closed: { variant: "outline", Icon: CheckCircle2 },
  };
  const { variant, Icon } = map[status] || { variant: "secondary", Icon: Clock };
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {tStatus(status)}
    </Badge>
  );
}

export function ProcessingBadge({ state }: { state: ProcessingState }) {
  const { tProcessing } = useLanguage();
  const map: Record<
    ProcessingState,
    {
      variant: VariantProps<typeof badgeVariants>["variant"];
      Icon: React.ComponentType<{ className?: string }>;
      spin?: boolean;
    }
  > = {
    Queued: { variant: "outline", Icon: Clock },
    Transcribing: { variant: "info", Icon: Loader2, spin: true },
    Translating: { variant: "info", Icon: Loader2, spin: true },
    Analyzing: { variant: "info", Icon: Sparkles },
    Completed: { variant: "teal", Icon: CheckCircle2 },
    Failed: { variant: "destructive", Icon: XCircle },
  };
  const { variant, Icon, spin } = map[state] || { variant: "outline", Icon: Clock };
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" className={spin ? "animate-spin" : undefined} />
      {tProcessing(state)}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  const { tRole } = useLanguage();
  const map: Record<
    UserRole,
    {
      variant: VariantProps<typeof badgeVariants>["variant"];
      Icon: React.ComponentType<{ className?: string }>;
    }
  > = {
    customer: { variant: "secondary", Icon: UserIcon },
    support_agent: { variant: "teal", Icon: UserCheck },
    admin: { variant: "default", Icon: Shield },
  };
  const { variant, Icon } = map[role];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {tRole(role)}
    </Badge>
  );
}
