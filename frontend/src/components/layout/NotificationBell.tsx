"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Check, CheckCheck, ExternalLink, Inbox } from "lucide-react";

import { notificationsApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import type { NotificationItem } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";

export function NotificationBell() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await notificationsApi.list();
      setItems(res.items);
      setUnread(res.unread_count);
    } catch {
      // Ignore transient poll errors
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => clearInterval(timer);
  }, [user, load]);

  async function handleMarkRead(id: string) {
    try {
      await notificationsApi.markRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnread((prev) => Math.max(0, prev - 1));
    } catch {
      // ignore
    }
  }

  async function handleMarkAllRead() {
    try {
      await notificationsApi.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnread(0);
    } catch {
      // ignore
    }
  }

  const baseDetailPath = user?.role === "customer" ? "/complaints" : "/admin/complaints";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("notif.aria")}
          aria-expanded={open}
          className="relative"
        >
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-teal px-1 text-[10px] font-bold text-teal-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent aria-label={t("notif.listAria")} className="w-80 overflow-hidden p-0">
        <div className="flex items-center justify-between px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">{t("notif.title")}</span>
            <Badge variant={unread > 0 ? "teal" : "secondary"}>
              {t("notif.unread", { count: unread })}
            </Badge>
          </div>
          {unread > 0 && (
            <Button variant="ghost" size="sm" onClick={() => void handleMarkAllRead()} className="h-7 px-2 text-[11px]">
              <CheckCheck className="h-3.5 w-3.5" />
              {t("notif.markAll")}
            </Button>
          )}
        </div>
        <Separator />

        <div className="max-h-72 divide-y divide-border overflow-y-auto">
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center text-xs text-muted-foreground">
              <Inbox className="h-5 w-5 text-muted-foreground/70" />
              <span>{t("notif.empty")}</span>
            </div>
          ) : (
            items.map((n) => (
              <div
                key={n.id}
                className={`p-3 text-xs transition-colors ${
                  n.is_read ? "bg-card" : "bg-accent/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-foreground">{n.title}</p>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-teal hover:underline"
                    >
                      <Check className="h-3 w-3" />
                      {t("notif.read")}
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-muted-foreground">{n.message}</p>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{new Date(n.created_at).toLocaleString()}</span>
                  {n.complaint_id && (
                    <Link
                      href={`${baseDetailPath}/${n.complaint_id}`}
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
                    >
                      {t("notif.open")}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
