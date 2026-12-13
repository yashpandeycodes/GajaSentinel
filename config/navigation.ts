import type { NavItem, RoleNavigationConfig, UserRole } from "@/types";

const SHARED_PROFILE_ITEM: NavItem = {
  id: "profile",
  label: "Profile",
  href: "/profile",
  icon: "user",
  availability: "available",
  description: "Account details, language, and device preferences",
};

const CITIZEN_NAVIGATION: RoleNavigationConfig = {
  role: "CITIZEN",
  workspaceLabel: "Community Safety",
  sections: [
    {
      id: "citizen-primary",
      title: "Community",
      items: [
        {
          id: "citizen-overview",
          label: "Overview",
          href: "/citizen/dashboard",
          icon: "layout-dashboard",
          availability: "available",
          description: "Local sighting summary and safety status",
        },
        {
          id: "citizen-report",
          label: "Report Sighting",
          href: "/citizen/report-sighting",
          icon: "send",
          availability: "available",
          description: "Submit an elephant sighting to forest control",
        },
        {
          id: "citizen-reports",
          label: "My Reports",
          href: "/citizen/my-reports",
          icon: "clipboard-list",
          availability: "available",
          description: "Track verification status of submitted sightings",
        },
        {
          id: "citizen-alerts",
          label: "Safety Alerts",
          href: "/citizen/alerts",
          icon: "bell",
          availability: "available",
          description: "Nearby movement advisories for your locality",
        },
      ],
    },
  ],
  settingsItem: SHARED_PROFILE_ITEM,
};

const OFFICER_NAVIGATION: RoleNavigationConfig = {
  role: "OFFICER",
  workspaceLabel: "Officer Command",
  sections: [
    {
      id: "officer-operations",
      title: "Operations",
      items: [
        {
          id: "officer-overview",
          label: "Operations Overview",
          href: "/officer/dashboard",
          icon: "layout-dashboard",
          availability: "available",
          description: "Command overview, active queue, and corridor posture",
        },
        {
          id: "officer-map",
          label: "Live Map",
          href: "/officer/map",
          icon: "map",
          availability: "available",
          description: "Geospatial operational view and unit positions",
        },
        {
          id: "officer-incidents",
          label: "Incident Management",
          href: "/officer/incidents",
          icon: "alert-triangle",
          availability: "available",
          description: "Verification queue and dispatch coordination",
        },
        {
          id: "officer-intelligence",
          label: "AI Commander",
          href: "/officer/intelligence",
          icon: "brain-circuit",
          availability: "available",
          description: "Corridor movement forecasts and advisory drafts",
        },
        {
          id: "officer-responders",
          label: "Field Responders",
          href: "/officer/responders",
          icon: "radio",
          availability: "available",
          description: "Patrol availability and sector assignments",
        },
        {
          id: "officer-analytics",
          label: "Hotspot Analytics",
          href: "/officer/analytics",
          icon: "compass",
          availability: "available",
          description: "Historical conflict trends, response times, and hotspot risk",
        },
      ],
    },
    {
      id: "officer-community",
      title: "Community",
      items: [
        {
          id: "officer-alerts",
          label: "Village Alerts",
          href: "/officer/alerts",
          icon: "bell",
          availability: "available",
          description: "Settlement safety broadcasts and advisories",
        },
      ],
    },
  ],
  settingsItem: SHARED_PROFILE_ITEM,
};

const RESPONDER_NAVIGATION: RoleNavigationConfig = {
  role: "RESPONDER",
  workspaceLabel: "Field Response",
  sections: [
    {
      id: "responder-field",
      title: "Field Operations",
      items: [
        {
          id: "responder-overview",
          label: "Overview",
          href: "/responder/dashboard",
          icon: "layout-dashboard",
          availability: "available",
          description: "Readiness status and active sector briefing",
        },
        {
          id: "responder-assignments",
          label: "Current Assignment",
          href: "/responder/assignments",
          icon: "navigation",
          availability: "available",
          description: "Active dispatch coordinates and field check-in",
        },
        {
          id: "responder-history",
          label: "Assignment History",
          href: "/responder/history",
          icon: "clipboard-list",
          availability: "available",
          description: "Completed patrol dispatches and logs",
        },
      ],
    },
  ],
  settingsItem: SHARED_PROFILE_ITEM,
};

const ADMIN_NAVIGATION: RoleNavigationConfig = {
  role: "ADMIN",
  workspaceLabel: "Administration",
  sections: [
    {
      id: "admin-governance",
      title: "Platform Governance",
      items: [
        {
          id: "admin-overview",
          label: "Overview",
          href: "/admin/dashboard",
          icon: "layout-dashboard",
          availability: "available",
          description: "System posture and division coverage summary",
        },
        {
          id: "admin-users",
          label: "User Management",
          href: "/admin/users",
          icon: "users",
          availability: "available",
          description: "Provision officer, responder, and admin accounts",
        },
        {
          id: "admin-areas",
          label: "Operational Areas",
          href: "/admin/areas",
          icon: "trees",
          availability: "available",
          description: "Forest divisions, geofences, villages, and unit coverage",
        },
        {
          id: "admin-analytics",
          label: "Analytics & Hotspots",
          href: "/admin/analytics",
          icon: "compass",
          availability: "available",
          description: "Conflict trends, response SLAs, and seasonal risk estimates",
        },
        {
          id: "admin-settings",
          label: "System Settings",
          href: "/admin/settings",
          icon: "settings",
          availability: "available",
          description: "Platform configuration and operational defaults",
        },
      ],
    },
  ],
  settingsItem: SHARED_PROFILE_ITEM,
};

const NAVIGATION_BY_ROLE: Record<UserRole, RoleNavigationConfig> = {
  CITIZEN: CITIZEN_NAVIGATION,
  OFFICER: OFFICER_NAVIGATION,
  RESPONDER: RESPONDER_NAVIGATION,
  ADMIN: ADMIN_NAVIGATION,
};

export const DEFAULT_ACTIVE_ROLE: UserRole = "OFFICER";

export function getNavigationForRole(role: UserRole): RoleNavigationConfig {
  return NAVIGATION_BY_ROLE[role];
}
