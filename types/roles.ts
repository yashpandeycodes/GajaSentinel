export type UserRole = "CITIZEN" | "OFFICER" | "RESPONDER" | "ADMIN";

export interface RoleDefinition {
  id: UserRole;
  label: string;
  shortLabel: string;
  workspaceLabel: string;
  description: string;
  defaultPath: string;
  shellVariant: "command" | "mobile-first";
}
