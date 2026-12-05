"use client";

import React, { useEffect, useState } from "react";

import { authApi } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n-context";
import { Button } from "@/components/ui/Button";

export function GoogleOAuthButton({ label }: { label?: string }) {
  const { t } = useLanguage();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const buttonText = label ?? t("auth.continueGoogle");

  useEffect(() => {
    let active = true;
    authApi
      .getGoogleOAuthStatus()
      .then((res) => {
        if (active) setConfigured(res.configured);
      })
      .catch(() => {
        if (active) setConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleGoogleRedirect() {
    if (!configured) return;
    window.location.href = authApi.getGoogleOAuthStartUrl();
  }

  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={configured !== true}
        onClick={handleGoogleRedirect}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
          <path
            fill="currentColor"
            d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
          />
        </svg>
        {buttonText}
      </Button>
      {configured === false && (
        <p className="text-center text-[11px] text-muted-foreground">
          {t("auth.oauthDisabledPrefix")}{" "}
          <code className="font-mono">GOOGLE_OAUTH_CLIENT_ID</code> /{" "}
          <code className="font-mono">GOOGLE_OAUTH_CLIENT_SECRET</code>
          {t("auth.oauthDisabledSuffix")}
        </p>
      )}
    </div>
  );
}
