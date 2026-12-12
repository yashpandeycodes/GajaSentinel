"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { IconResolver } from "@/components/shared/icon-resolver";
import { SITE_CONFIG } from "@/config/site";
import type { NavItem, RoleNavigationConfig } from "@/types";

export interface SidebarUserSummary {
  displayName: string;
  subtitle: string;
  initials: string;
  isDemo?: boolean;
}

interface SidebarProps {
  navigation: RoleNavigationConfig;
  userSummary: SidebarUserSummary;
  homeHref: string;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

interface SidebarNavItemProps {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}

function SidebarNavItem({
  item,
  isActive,
  collapsed,
  onNavigate,
}: SidebarNavItemProps) {
  const isAvailable = item.availability === "available";

  const baseClasses = `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
    collapsed ? "justify-center px-2" : ""
  }`;

  const stateClasses = isActive
    ? "bg-primary-soft text-primary dark:text-[#58C491] shadow-[inset_2px_2px_6px_rgba(36,92,67,0.12),inset_-2px_-2px_6px_rgba(255,255,255,0.75)] dark:shadow-[inset_2px_2px_5px_#121417,inset_-2px_-2px_4px_#2a2f36] border border-[#CADCCA] dark:border-primary/35"
    : isAvailable
      ? "text-text-secondary hover:bg-surface-secondary hover:text-foreground border border-transparent"
      : "text-text-muted hover:bg-surface-secondary/70 hover:text-text-secondary border border-transparent cursor-not-allowed";

  const content = (
    <>
      <IconResolver
        name={item.icon}
        className={`h-[18px] w-[18px] shrink-0 transition-colors ${
          isActive
            ? "text-primary"
            : isAvailable
              ? "text-text-secondary group-hover:text-foreground"
              : "text-text-muted"
        }`}
        strokeWidth={isActive ? 2 : 1.75}
        aria-hidden="true"
      />
      {!collapsed && (
        <span className="truncate flex-1 text-left">{item.label}</span>
      )}
    </>
  );

  if (isAvailable) {
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        aria-current={isActive ? "page" : undefined}
        className={`${baseClasses} ${stateClasses}`}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      title={item.description ?? item.label}
      className={`${baseClasses} ${stateClasses} w-full`}
    >
      {content}
    </button>
  );
}

function SidebarContent({
  navigation,
  userSummary,
  homeHref,
  collapsed,
  onToggleCollapse,
  onCloseMobile,
  isMobileDrawer = false,
}: Omit<SidebarProps, "mobileOpen"> & { isMobileDrawer?: boolean }) {
  const pathname = usePathname();
  const isCompact = collapsed && !isMobileDrawer;

  return (
    <div className="flex h-full flex-col bg-sidebar border-r border-border">
      {/* Brand Lockup Header */}
      <div
        className={`flex h-16 items-center border-b border-border-subtle px-3.5 ${
          isCompact ? "justify-center" : "justify-between"
        }`}
      >
        <Link
          href={homeHref}
          onClick={isMobileDrawer ? onCloseMobile : undefined}
          className="flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none"
        >
          <BrandMark size={30} className="shrink-0" />
          {!isCompact && (
            <div className="min-w-0">
              <div className="text-[15px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
                {SITE_CONFIG.name}
              </div>
              <div className="text-[11px] font-normal text-text-muted truncate leading-tight mt-0.5">
                {navigation.workspaceLabel}
              </div>
            </div>
          )}
        </Link>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="gs-floating rounded-lg p-1.5 text-text-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          !isCompact && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary hover:text-foreground transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Compact Expand Control */}
      {isCompact && (
        <div className="flex justify-center border-b border-border-subtle py-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="gs-floating rounded-lg p-1.5 text-text-secondary hover:text-foreground"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Sections */}
      <nav
        aria-label={`${navigation.workspaceLabel} navigation`}
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {navigation.sections.map((section) => (
          <div key={section.id} className="space-y-1">
            {!isCompact && (
              <div className="px-3 pb-1 text-[11px] font-medium text-text-muted">
                {section.title}
              </div>
            )}
            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive =
                  item.availability === "available" && pathname === item.href;
                return (
                  <SidebarNavItem
                    key={item.id}
                    item={item}
                    isActive={isActive}
                    collapsed={isCompact}
                    onNavigate={isMobileDrawer ? onCloseMobile : undefined}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Profile Link & Compact Session Summary */}
      <div className="border-t border-border-subtle p-3 space-y-2.5">
        <SidebarNavItem
          item={navigation.settingsItem}
          isActive={
            navigation.settingsItem.availability === "available" &&
            pathname === navigation.settingsItem.href
          }
          collapsed={isCompact}
          onNavigate={isMobileDrawer ? onCloseMobile : undefined}
        />

        <div
          className={`rounded-xl bg-surface-secondary/75 border border-border-subtle p-2 flex items-center gap-2.5 ${
            isCompact ? "justify-center" : ""
          }`}
          title={
            isCompact
              ? `${userSummary.displayName} · ${userSummary.subtitle}`
              : undefined
          }
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft border border-[#CADCCA] dark:border-primary/35 text-[12px] font-semibold text-primary dark:text-[#58C491]">
            {userSummary.initials}
          </div>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium text-foreground leading-tight">
                {userSummary.displayName}
              </div>
              <div className="truncate text-[11px] text-text-muted leading-tight mt-0.5">
                {userSummary.subtitle}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function Sidebar({
  navigation,
  userSummary,
  homeHref,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  return (
    <>
      {/* Desktop & Tablet persistent collapsible sidebar */}
      <aside
        className={`hidden md:block h-full shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? "w-[68px]" : "w-[232px]"
        }`}
      >
        <div className="h-full">
          <SidebarContent
            navigation={navigation}
            userSummary={userSummary}
            homeHref={homeHref}
            collapsed={collapsed}
            onToggleCollapse={onToggleCollapse}
            onCloseMobile={onCloseMobile}
          />
        </div>
      </aside>

      {/* Mobile slide-out drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-foreground/25 backdrop-blur-[2px]"
          />
          <div className="relative z-10 h-full w-64 max-w-[82vw] shadow-floating">
            <SidebarContent
              navigation={navigation}
              userSummary={userSummary}
              homeHref={homeHref}
              collapsed={false}
              onToggleCollapse={onToggleCollapse}
              onCloseMobile={onCloseMobile}
              isMobileDrawer
            />
          </div>
        </div>
      )}
    </>
  );
}
