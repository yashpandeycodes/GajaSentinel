"use client";

import type { ReactNode } from "react";
import type { UserRole } from "@/types";
import { AuthProvider } from "./auth-provider";
import { CitizenProvider } from "./citizen-provider";
import { LocaleProvider } from "./locale-provider";
import { OperationsProvider } from "./operations-provider";
import { RealtimeProvider } from "./realtime-provider";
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
          <OperationsProvider>
            <ShellProvider initialRole={initialRole}>
              <RealtimeProvider>{children}</RealtimeProvider>
            </ShellProvider>
          </OperationsProvider>
        </CitizenProvider>
      </AuthProvider>
    </LocaleProvider>
  );
}
