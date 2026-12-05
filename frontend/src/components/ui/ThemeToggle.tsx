"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";

export function ThemeToggle() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, updateUserProfile } = useAuth();
  const isDark = resolvedTheme === "dark";

  function handleToggle() {
    const next = isDark ? "light" : "dark";
    toggleTheme();
    if (user) {
      void updateUserProfile({ theme_preference: next }).catch(() => {
        // Local preference remains applied even if network sync fails
      });
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={handleToggle}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors ${
        isDark ? "border-border bg-secondary" : "border-input bg-muted"
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 items-center justify-center rounded-full bg-card text-foreground shadow-xs transition-transform ${
          isDark ? "translate-x-5" : "translate-x-0"
        }`}
      >
        {isDark ? <Moon className="h-3 w-3 text-teal" /> : <Sun className="h-3 w-3 text-primary" />}
      </span>
    </button>
  );
}
