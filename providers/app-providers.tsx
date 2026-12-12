"use client";

import type { ReactNode } from "react";
import type { UserRole } from "@/types";
import { AuthProvider } from "./auth-provider";
import { CitizenProvider } from "./citizen-provider";
import { LocaleProvider } from "./locale-provider";
import { ShellProvider } from "./shell-provider";

interface AppProvidersProps {
  children: ReactNode;
  initialRole?: UserRole;
}

export function AppProviders({ children, initialRole }: AppProvidersProps) {
  return (
    <LocaleProvider>
      <AuthProvider>
        <CitizenProvider>
          <ShellProvider initialRole={initialRole}>{children}</ShellProvider>
        </CitizenProvider>
      </AuthProvider>
    </LocaleProvider>
  );
}
