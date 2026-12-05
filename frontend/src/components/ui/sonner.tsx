"use client";

import React from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { useTheme } from "@/lib/theme-context";

/** Application-wide Sonner Toaster synced automatically to the active light/dark theme. */
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={resolvedTheme}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        classNames: {
          toast:
            "border border-border bg-card text-card-foreground shadow-lg rounded-lg",
          description: "text-muted-foreground",
        },
      }}
      {...props}
    />
  );
}
