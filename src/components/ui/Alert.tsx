import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";

import { cn } from "@/lib/utils";

type AlertKind = "error" | "success" | "warning" | "info";

const STYLES: Record<AlertKind, { box: string; Icon: React.ComponentType<{ className?: string }> }> = {
  error: {
    box: "border-red-200 bg-red-50 text-red-900 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200",
    Icon: AlertCircle,
  },
  success: {
    box: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200",
    Icon: CheckCircle2,
  },
  warning: {
    box: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-200",
    Icon: AlertTriangle,
  },
  info: {
    box: "border-teal/30 bg-accent text-accent-foreground",
    Icon: Info,
  },
};

export function AlertTitle({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("font-semibold leading-none tracking-tight", className)} {...props} />;
}

export function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mt-1 text-xs leading-relaxed", className)} {...props} />;
}

/**
 * shadcn-styled Alert supporting both legacy kind/title props and structured typography.
 */
export function Alert({
  kind = "info",
  title,
  children,
  className = "",
}: {
  kind?: AlertKind;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { box, Icon } = STYLES[kind];
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={cn("rounded-lg border p-3.5 text-sm shadow-xs", box, className)}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          {title && <AlertTitle>{title}</AlertTitle>}
          <div className={title ? "mt-1 text-xs leading-relaxed" : "text-xs leading-relaxed"}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
