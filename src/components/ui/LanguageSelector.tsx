"use client";

import React from "react";
import { Check, Languages } from "lucide-react";

import { LOCALE_OPTIONS } from "@/lib/i18n";
import { useLanguage } from "@/lib/i18n-context";
import { Button } from "@/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Compact language selector usable on both auth headers and workspace topbars. */
export function LanguageSelector() {
  const { locale, setLocale, t } = useLanguage();
  const activeOption = LOCALE_OPTIONS.find((item) => item.code === locale) ?? {
    code: "en" as const,
    shortLabel: "EN",
    nativeLabel: "English",
    englishLabel: "English",
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("shell.selectLangAria")}
          title={activeOption.nativeLabel}
          className="h-8 gap-1.5 px-2 text-xs font-medium"
        >
          <Languages className="h-3.5 w-3.5 text-teal" />
          <span>{activeOption.shortLabel}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={t("shell.langMenuAria")}>
        {LOCALE_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.code}
            onSelect={() => setLocale(option.code)}
            className="justify-between gap-3"
          >
            <span>{option.nativeLabel}</span>
            {option.code === locale && <Check className="h-3.5 w-3.5 text-teal" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
