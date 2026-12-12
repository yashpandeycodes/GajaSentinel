import type { AuthenticatedUser, RoleDefinition, UserRole } from "@/types";

export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  CITIZEN: {
    id: "CITIZEN",
    label: "Citizen",
    shortLabel: "Citizen",
    workspaceLabel: "Community Safety",
    description: "Report elephant sightings and receive nearby safety alerts.",
    defaultPath: "/citizen/dashboard",
    shellVariant: "mobile-first",
  },
  OFFICER: {
    id: "OFFICER",
    label: "Forest Officer",
    shortLabel: "Officer",
    workspaceLabel: "Officer Command",
    description: "Verify incidents, coordinate patrol units, and oversee corridor risk.",
    defaultPath: "/officer/dashboard",
    shellVariant: "command",
  },
  RESPONDER: {
    id: "RESPONDER",
    label: "Field Responder",
    shortLabel: "Responder",
    workspaceLabel: "Field Response",
    description: "Receive assignments and share authorised field GPS updates.",
    defaultPath: "/responder/dashboard",
    shellVariant: "mobile-first",
  },
  ADMIN: {
    id: "ADMIN",
    label: "Super Admin",
    shortLabel: "Admin",
    workspaceLabel: "Administration",
    description: "Manage personnel accounts, roles, and operational forest areas.",
    defaultPath: "/admin/dashboard",
    shellVariant: "command",
  },
};

export const ALL_USER_ROLES: readonly UserRole[] = [
  "CITIZEN",
  "OFFICER",
  "RESPONDER",
  "ADMIN",
];

export function getRoleDefinition(role: UserRole): RoleDefinition {
  return ROLE_DEFINITIONS[role];
}

export function getDashboardPathForRole(role: UserRole): string {
  return ROLE_DEFINITIONS[role].defaultPath;
}

/**
 * Fictional development-only user profiles for Demo Mode.
 * Never used for real authentication or production builds.
 */
export const DEMO_USER_PROFILES: Record<UserRole, AuthenticatedUser> = {
  CITIZEN: {
    id: "demo-citizen-01",
    fullName: "R. Patnaik (Demo)",
    email: "citizen@example.com",
    role: "CITIZEN",
    areaLabel: "Dhenkanal Buffer North",
    initials: "RP",
    isDemoAccount: true,
  },
  OFFICER: {
    id: "demo-officer-01",
    fullName: "A. Deshmukh (Demo)",
    email: "officer@example.com",
    role: "OFFICER",
    areaLabel: "Division Alpha",
    initials: "AD",
    isDemoAccount: true,
  },
  RESPONDER: {
    id: "demo-responder-01",
    fullName: "K. Murmu (Demo)",
    email: "responder@example.com",
    role: "RESPONDER",
    areaLabel: "Rapid Unit R-02 · Sector B4",
    initials: "KM",
    isDemoAccount: true,
  },
  ADMIN: {
    id: "demo-admin-01",
    fullName: "S. Kulkarni (Demo)",
    email: "admin@example.com",
    role: "ADMIN",
    areaLabel: "Central Forest Command",
    initials: "SK",
    isDemoAccount: true,
  },
};
