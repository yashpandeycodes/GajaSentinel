"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Globe, Info } from "lucide-react";
import { RoleRouteGuard } from "@/components/auth/role-route-guard";
import { BrandMark } from "@/components/shared/brand-mark";
import { IconResolver } from "@/components/shared/icon-resolver";
import { SUPPORTED_LOCALES, type SupportedLocale } from "@/config/locales";
import { getNavigationForRole } from "@/config/navigation";
import { getDashboardPathForRole } from "@/config/roles";
import { SITE_CONFIG } from "@/config/site";
import { useLocale } from "@/hooks/use-locale";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type { UserRole } from "@/types";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { AccountMenu } from "./account-menu";
import { NotificationMenu } from "./notification-menu";

interface FieldShellProps {
  role: Extract<UserRole, "CITIZEN" | "RESPONDER">;
  children: ReactNode;
}

/**
 * Mobile-first simplified shell for Citizen and Field Responder experiences.
 * Avoids forcing the full officer command-centre sidebar onto field screens.
 */
export function FieldShell({ role, children }: FieldShellProps) {
  const pathname = usePathname();
  const { locale, setLocale } = useLocale();
  const citizenMessages = getCitizenMessages(locale);

  const navigation = getNavigationForRole(role);
  const rawPrimaryItems = navigation.sections.flatMap(
    (section) => section.items,
  );

  // Localise Citizen navigation labels while preserving exact routes
  const citizenLabelMap: Record<string, string> = {
    "citizen-overview": citizenMessages.nav.overview,
    "citizen-report": citizenMessages.nav.reportSighting,
    "citizen-reports": citizenMessages.nav.myReports,
    "citizen-alerts": citizenMessages.nav.safetyAlerts,
  };

  const primaryItems = rawPrimaryItems.map((item) => ({
    ...item,
    displayLabel:
      role === "CITIZEN" ? (citizenLabelMap[item.id] ?? item.label) : item.label,
  }));

  const homeHref = getDashboardPathForRole(role);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground pb-20 lg:pb-0">
      {/* Compact Header */}
      <header className="sticky top-0 z-30 h-16 border-b border-border bg-sidebar/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-5 min-w-0">
            <Link
              href={homeHref}
              className="flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none"
            >
              <BrandMark size={28} className="shrink-0" />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
                  {SITE_CONFIG.name}
                </div>
                <div className="text-[11px] text-text-muted truncate leading-tight">
                  {role === "CITIZEN"
                    ? citizenMessages.dashboard.portalLabel
                    : navigation.workspaceLabel}
                </div>
              </div>
            </Link>

            {/* Desktop Horizontal Navigation */}
            <nav
              aria-label={`${navigation.workspaceLabel} navigation`}
              className="hidden lg:flex items-center gap-1"
            >
              {primaryItems.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium transition-colors ${
                      isActive
                        ? "bg-primary-soft text-primary dark:text-[#58C491] border border-[#CADCCA] dark:border-primary/35"
                        : "text-text-secondary hover:bg-surface-secondary hover:text-foreground border border-transparent"
                    }`}
                  >
                    <IconResolver
                      name={item.icon}
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-primary" : "text-text-secondary"
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.displayLabel}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {role === "CITIZEN" && (
              <div className="flex items-center">
                <label htmlFor="citizen-locale-select" className="sr-only">
                  Language
                </label>
                <div className="gs-floating inline-flex items-center gap-1.5 rounded-xl px-2.5 h-9">
                  <Globe
                    className="h-3.5 w-3.5 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <select
                    id="citizen-locale-select"
                    value={locale}
                    onChange={(event) =>
                      setLocale(event.target.value as SupportedLocale)
                    }
                    className="bg-transparent text-[12px] font-medium text-foreground focus:outline-none cursor-pointer"
                    aria-label="Select language"
                  >
                    {SUPPORTED_LOCALES.map((option) => (
                      <option key={option.code} value={option.code}>
                        {option.nativeLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <NotificationMenu workspaceRole={role} />
            <ThemeToggle className="!h-9 !w-9" />
            <AccountMenu workspaceRole={role} />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <div className="mx-auto max-w-6xl p-4 sm:p-6">
          <RoleRouteGuard workspaceRole={role}>
            {role === "CITIZEN" && citizenMessages.localeNotice && (
              <div
                role="note"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#EAD7B1] bg-[#FBF7EE] p-3 text-[12px] text-[#7D5112] leading-relaxed"
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{citizenMessages.localeNotice}</span>
              </div>
            )}
            <div key={pathname} className="gs-animate-fade-up">
              {children}
            </div>
          </RoleRouteGuard>
        </div>
      </main>

      {/* Mobile & Tablet Bottom Navigation Bar */}
      <nav
        aria-label={`${navigation.workspaceLabel} mobile navigation`}
        className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-sidebar/95 backdrop-blur-sm lg:hidden"
      >
        <div
          className="grid gap-1 px-2 py-1.5"
          style={{
            gridTemplateColumns: `repeat(${primaryItems.length}, minmax(0, 1fr))`,
          }}
        >
          {primaryItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 px-1 text-[11px] font-medium transition-colors min-h-[44px] ${
                  isActive
                    ? "bg-primary-soft text-primary"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <IconResolver
                  name={item.icon}
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? "text-primary" : "text-text-secondary"
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate max-w-full">{item.displayLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
