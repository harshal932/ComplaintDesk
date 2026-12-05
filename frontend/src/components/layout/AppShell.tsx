"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AudioWaveform,
  BarChart3,
  ChevronDown,
  Command as CommandIcon,
  FileAudio,
  LayoutDashboard,
  ListChecks,
  LogIn,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import type { TranslationKey } from "@/lib/i18n";
import { useLanguage } from "@/lib/i18n-context";
import { NotificationBell } from "@/components/layout/NotificationBell";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/Button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Sidebar,
  SidebarCollapseButton,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { LanguageSelector } from "@/components/ui/LanguageSelector";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  roles: Array<"customer" | "support_agent" | "admin">;
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    labelKey: "nav.customerDashboard",
    icon: LayoutDashboard,
    roles: ["customer"],
    exact: true,
  },
  {
    href: "/submit",
    labelKey: "nav.submitComplaint",
    icon: FileAudio,
    roles: ["customer"],
  },
  {
    href: "/complaints",
    labelKey: "nav.myComplaints",
    icon: ListChecks,
    roles: ["customer"],
  },
  {
    href: "/admin",
    labelKey: "nav.staffDashboard",
    icon: ShieldCheck,
    roles: ["support_agent", "admin"],
    exact: true,
  },
  {
    href: "/admin/complaints",
    labelKey: "nav.complaintsQueue",
    icon: ListChecks,
    roles: ["support_agent", "admin"],
  },
  {
    href: "/admin/analytics",
    labelKey: "nav.analytics",
    icon: BarChart3,
    roles: ["admin"],
  },
  {
    href: "/admin/users",
    labelKey: "nav.usersRoles",
    icon: Users,
    roles: ["admin"],
  },
  {
    href: "/admin/settings",
    labelKey: "nav.systemSettings",
    icon: SlidersHorizontal,
    roles: ["admin"],
  },
  {
    href: "/settings",
    labelKey: "nav.accountSettings",
    icon: Settings,
    roles: ["customer", "support_agent", "admin"],
  },
];

export interface BreadcrumbItemConfig {
  label: string;
  href?: string;
}

export function AppShell({
  title,
  breadcrumbs,
  actions,
  children,
}: {
  title: string;
  breadcrumbs?: BreadcrumbItemConfig[];
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const visibleNav = user ? NAV_ITEMS.filter((item) => item.roles.includes(user.role)) : [];
  const brandHref = user?.role === "customer" ? "/dashboard" : "/admin";

  useEffect(() => {
    try {
      if (window.localStorage.getItem("complaintdesk_sidebar_collapsed") === "true") {
        setSidebarCollapsed(true);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("complaintdesk_sidebar_collapsed", String(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      router.replace("/login");
    } finally {
      setLoggingOut(false);
    }
  }

  function renderSidebarInner(collapsed: boolean, showDesktopToggle: boolean) {
    return (
      <>
        <SidebarHeader className={collapsed ? "justify-center px-2" : undefined}>
          <Link
            href={brandHref}
            onClick={() => setMobileOpen(false)}
            className="flex min-w-0 items-center gap-2.5 font-semibold text-sidebar-accent-foreground"
            title={collapsed ? t("app.name") : undefined}
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal text-teal-foreground shadow-xs">
              <AudioWaveform className="h-4 w-4" />
            </span>
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-sm tracking-tight">{t("app.name")}</span>
                <span className="block truncate text-[10px] font-normal text-sidebar-foreground/60">
                  {t("app.tagline")}
                </span>
              </div>
            )}
          </Link>
          {showDesktopToggle && !collapsed && (
            <SidebarCollapseButton
              collapsed={false}
              onToggle={toggleSidebarCollapsed}
              label="Collapse sidebar"
            />
          )}
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            {!collapsed && <SidebarGroupLabel>{t("shell.workspace")}</SidebarGroupLabel>}
            <SidebarMenu>
              {visibleNav.map((item) => {
                const active = item.exact
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      collapsed={collapsed}
                      title={collapsed ? t(item.labelKey) : undefined}
                    >
                      <Link href={item.href} onClick={() => setMobileOpen(false)}>
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        {user && (
          <SidebarFooter className={collapsed ? "flex flex-col items-center gap-2 px-2" : undefined}>
            {showDesktopToggle && collapsed && (
              <SidebarCollapseButton
                collapsed={true}
                onToggle={toggleSidebarCollapsed}
                label="Expand sidebar"
              />
            )}
            {!collapsed && (
              <div className="mb-2.5 rounded-lg bg-sidebar-accent/70 px-2.5 py-2">
                <p className="truncate text-xs font-medium text-sidebar-accent-foreground">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-sidebar-foreground/70">{user.email}</p>
              </div>
            )}
            <Button
              variant="ghost"
              size={collapsed ? "icon" : "sm"}
              loading={loggingOut}
              onClick={handleLogout}
              title={collapsed ? t("shell.signOut") : undefined}
              aria-label={collapsed ? t("shell.signOut") : undefined}
              className={
                collapsed
                  ? "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  : "w-full justify-start text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              }
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && t("shell.signOut")}
            </Button>
          </SidebarFooter>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <div
        className={`hidden transition-[width] duration-200 ease-out lg:block lg:shrink-0 ${
          sidebarCollapsed ? "lg:w-[68px]" : "lg:w-64"
        }`}
      >
        <Sidebar collapsed={sidebarCollapsed} className="fixed inset-y-0 left-0 z-20">
          {renderSidebarInner(sidebarCollapsed, true)}
        </Sidebar>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
          <SheetHeader className="sr-only">
            <SheetTitle>{t("shell.navMenuTitle")}</SheetTitle>
          </SheetHeader>
          {renderSidebarInner(false, false)}
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-2.5 border-b border-border bg-card/95 px-4 py-2 backdrop-blur sm:px-6">
          <div className="flex min-w-[160px] flex-1 items-center gap-3">
            <SidebarTrigger onClick={() => setMobileOpen(true)} />
            <div className="min-w-0 flex-1">
              {breadcrumbs && breadcrumbs.length > 0 && (
                <Breadcrumb className="mb-0.5 hidden sm:block">
                  <BreadcrumbList>
                    {breadcrumbs.map((crumb, idx) => (
                      <React.Fragment key={`${crumb.label}-${idx}`}>
                        {idx > 0 && <BreadcrumbSeparator />}
                        <BreadcrumbItem>
                          {crumb.href ? (
                            <BreadcrumbLink asChild>
                              <Link href={crumb.href}>{crumb.label}</Link>
                            </BreadcrumbLink>
                          ) : (
                            <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                          )}
                        </BreadcrumbItem>
                      </React.Fragment>
                    ))}
                  </BreadcrumbList>
                </Breadcrumb>
              )}
              <h1 className="truncate text-base font-semibold tracking-tight text-foreground">
                {title}
              </h1>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 sm:gap-2.5">
            {actions}

            {user && visibleNav.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCommandOpen(true)}
                aria-label={t("shell.quickNavAria")}
                className="hidden gap-1.5 text-muted-foreground md:inline-flex"
              >
                <Search className="h-3.5 w-3.5" />
                <span>{t("shell.jump")}</span>
                <kbd className="inline-flex items-center gap-0.5 rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                  <CommandIcon className="h-2.5 w-2.5" />K
                </kbd>
              </Button>
            )}

            <LanguageSelector />
            <ThemeToggle />
            {user && <NotificationBell />}

            <div className="border-l border-border pl-2.5 sm:pl-3">
              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-secondary"
                    >
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-teal text-[10px] font-semibold text-teal-foreground">
                        {user.name.trim().charAt(0).toUpperCase() || "U"}
                      </span>
                      <span className="max-w-[140px] truncate">{user.name}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" aria-label={t("shell.userMenuAria")}>
                    <DropdownMenuLabel className="font-normal">
                      <p className="truncate text-xs font-semibold text-foreground">{user.name}</p>
                      <p className="truncate text-[11px] font-normal text-muted-foreground">
                        {user.email}
                      </p>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href={brandHref}>
                        <LayoutDashboard className="h-3.5 w-3.5" />
                        <span>{t("shell.dashboard")}</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/settings">
                        <Settings className="h-3.5 w-3.5" />
                        <span>{t("shell.settings")}</span>
                      </Link>
                    </DropdownMenuItem>
                    {user.role === "admin" && (
                      <DropdownMenuItem asChild>
                        <Link href="/admin/settings">
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>{t("shell.systemSettings")}</span>
                        </Link>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={loggingOut}
                      onSelect={() => void handleLogout()}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{loggingOut ? t("shell.loggingOut") : t("shell.logout")}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button variant="outline" size="sm" asChild>
                  <Link href="/login">
                    <LogIn className="h-3.5 w-3.5" />
                    <span>{t("shell.login")}</span>
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </header>

        {user && visibleNav.length > 1 && (
          <div className="hidden border-b border-border/70 bg-card/60 px-6 py-1.5 xl:block">
            <div className="mx-auto flex w-full max-w-7xl items-center">
              <NavigationMenu aria-label="Workspace shortcuts">
                <NavigationMenuList>
                  {visibleNav.map((item) => {
                    const active = item.exact
                      ? pathname === item.href
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                      <NavigationMenuItem key={item.href}>
                        <NavigationMenuLink
                          asChild
                          active={active}
                          className={navigationMenuTriggerStyle()}
                        >
                          <Link
                            href={item.href}
                            className={
                              active
                                ? "gap-1.5 bg-accent text-accent-foreground"
                                : "gap-1.5 text-muted-foreground"
                            }
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{t(item.labelKey)}</span>
                          </Link>
                        </NavigationMenuLink>
                      </NavigationMenuItem>
                    );
                  })}
                </NavigationMenuList>
              </NavigationMenu>
            </div>
          </div>
        )}

        <main className="animate-saas-enter mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>

      <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
        <CommandInput placeholder={t("shell.cmdPlaceholder")} />
        <CommandList>
          <CommandEmpty>{t("shell.cmdEmpty")}</CommandEmpty>
          <CommandGroup heading={t("shell.cmdHeading")}>
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.href}
                  onSelect={() => {
                    setCommandOpen(false);
                    router.push(item.href);
                  }}
                >
                  <Icon className="h-3.5 w-3.5 text-teal" />
                  <span>{t(item.labelKey)}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}
