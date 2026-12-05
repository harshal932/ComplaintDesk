"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { PanelLeft, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";

/** Responsive shadcn/ui-aligned Sidebar layout primitives using navy + teal theme tokens. */
export function Sidebar({
  collapsed = false,
  className,
  ...props
}: React.ComponentProps<"aside"> & { collapsed?: boolean }) {
  return (
    <aside
      data-slot="sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out",
        collapsed ? "w-[68px]" : "w-64",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-header"
      className={cn(
        "flex h-14 shrink-0 items-center justify-between border-b border-sidebar-border px-4",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarContent({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      aria-label="Primary"
      data-slot="sidebar-content"
      className={cn("flex-1 space-y-1 overflow-y-auto px-3 py-4", className)}
      {...props}
    />
  );
}

export function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-group" className={cn("space-y-1", className)} {...props} />;
}

export function SidebarGroupLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group-label"
      className={cn(
        "px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-sidebar-foreground/60 uppercase",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul data-slot="sidebar-menu" className={cn("space-y-1", className)} {...props} />;
}

export function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-item" className={cn("list-none", className)} {...props} />;
}

export function SidebarMenuButton({
  isActive = false,
  collapsed = false,
  asChild = false,
  className,
  ...props
}: React.ComponentProps<"button"> & {
  isActive?: boolean;
  collapsed?: boolean;
  asChild?: boolean;
}) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="sidebar-menu-button"
      data-active={isActive ? "true" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg py-2 text-sm font-medium transition-colors duration-150",
        collapsed ? "justify-center px-2" : "px-3",
        isActive
          ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn("border-t border-sidebar-border p-3", className)}
      {...props}
    />
  );
}

export function SidebarCollapseButton({
  collapsed,
  onToggle,
  label,
}: {
  collapsed: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      title={label}
      className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground lg:inline-flex"
    >
      {collapsed ? (
        <PanelLeftOpen className="h-4 w-4" />
      ) : (
        <PanelLeftClose className="h-4 w-4" />
      )}
    </button>
  );
}

export function SidebarTrigger({
  className,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label="Open navigation"
      className={cn("h-8 w-8 shrink-0 lg:hidden", className)}
      {...props}
    >
      <PanelLeft className="h-4 w-4" />
    </Button>
  );
}
