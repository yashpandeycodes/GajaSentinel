import type { ReactNode } from "react";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";
import { getAuthMessages } from "@/lib/i18n/auth-messages";

export default function AuthLayout({ children }: { children: ReactNode }) {
  const messages = getAuthMessages("en");

  return (
    <AuthSplitShell
      editorialHeadline={messages.editorialHeadline}
      editorialSubheadline={messages.editorialSubheadline}
      editorialDescription={messages.editorialDescription}
    >
      {children}
    </AuthSplitShell>
  );
}
