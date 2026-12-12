"use client";

import {
  createContext,
  useCallback,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";
import { DEFAULT_ACTIVE_ROLE } from "@/config/navigation";
import {
  createInitialShellState,
  shellReducer,
  type ShellState,
} from "@/stores/shell-store";
import type { ConnectionStatus, UserRole } from "@/types";

export interface ShellContextValue {
  state: ShellState;
  setActiveRole: (role: UserRole) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileNavOpen: (open: boolean) => void;
  setSearchQuery: (query: string) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
}

export const ShellContext = createContext<ShellContextValue | null>(null);

interface ShellProviderProps {
  children: ReactNode;
  initialRole?: UserRole;
}

export function ShellProvider({
  children,
  initialRole = DEFAULT_ACTIVE_ROLE,
}: ShellProviderProps) {
  const [state, dispatch] = useReducer(
    shellReducer,
    initialRole,
    createInitialShellState,
  );

  const setActiveRole = useCallback((role: UserRole) => {
    dispatch({ type: "SET_ROLE", role });
  }, []);

  const toggleSidebar = useCallback(() => {
    dispatch({ type: "TOGGLE_SIDEBAR" });
  }, []);

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    dispatch({ type: "SET_SIDEBAR_COLLAPSED", collapsed });
  }, []);

  const setMobileNavOpen = useCallback((open: boolean) => {
    dispatch({ type: "SET_MOBILE_NAV_OPEN", open });
  }, []);

  const setSearchQuery = useCallback((query: string) => {
    dispatch({ type: "SET_SEARCH_QUERY", query });
  }, []);

  const setConnectionStatus = useCallback((status: ConnectionStatus) => {
    dispatch({ type: "SET_CONNECTION_STATUS", status });
  }, []);

  const value = useMemo<ShellContextValue>(
    () => ({
      state,
      setActiveRole,
      toggleSidebar,
      setSidebarCollapsed,
      setMobileNavOpen,
      setSearchQuery,
      setConnectionStatus,
    }),
    [
      state,
      setActiveRole,
      toggleSidebar,
      setSidebarCollapsed,
      setMobileNavOpen,
      setSearchQuery,
      setConnectionStatus,
    ],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}
