import type { UserRole } from "./roles";

export type NavIconName =
  | "layout-dashboard"
  | "map"
  | "alert-triangle"
  | "radio"
  | "compass"
  | "brain-circuit"
  | "shield-alert"
  | "users"
  | "trees"
  | "clipboard-list"
  | "settings"
  | "bell"
  | "send"
  | "navigation"
  | "user";

export type NavItemAvailability = "available" | "planned";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconName;
  availability: NavItemAvailability;
  badgeText?: string;
  description?: string;
}

export interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

export interface RoleNavigationConfig {
  role: UserRole;
  workspaceLabel: string;
  sections: NavSection[];
  settingsItem: NavItem;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}
