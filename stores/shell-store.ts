import { DEFAULT_ACTIVE_ROLE } from "@/config/navigation";
import type { ConnectionStatus, UserRole } from "@/types";

export interface ShellState {
  activeRole: UserRole;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  searchQuery: string;
  connectionStatus: ConnectionStatus;
}

export type ShellAction =
  | { type: "SET_ROLE"; role: UserRole }
  | { type: "TOGGLE_SIDEBAR" }
  | { type: "SET_SIDEBAR_COLLAPSED"; collapsed: boolean }
  | { type: "SET_MOBILE_NAV_OPEN"; open: boolean }
  | { type: "SET_SEARCH_QUERY"; query: string }
  | { type: "SET_CONNECTION_STATUS"; status: ConnectionStatus };

export function createInitialShellState(
  initialRole: UserRole = DEFAULT_ACTIVE_ROLE,
): ShellState {
  return {
    activeRole: initialRole,
    sidebarCollapsed: false,
    mobileNavOpen: false,
    searchQuery: "",
    connectionStatus: "standby",
  };
}

export function shellReducer(state: ShellState, action: ShellAction): ShellState {
  switch (action.type) {
    case "SET_ROLE":
      return { ...state, activeRole: action.role };
    case "TOGGLE_SIDEBAR":
      return { ...state, sidebarCollapsed: !state.sidebarCollapsed };
    case "SET_SIDEBAR_COLLAPSED":
      return { ...state, sidebarCollapsed: action.collapsed };
    case "SET_MOBILE_NAV_OPEN":
      return { ...state, mobileNavOpen: action.open };
    case "SET_SEARCH_QUERY":
      return { ...state, searchQuery: action.query };
    case "SET_CONNECTION_STATUS":
      return { ...state, connectionStatus: action.status };
  }
}
