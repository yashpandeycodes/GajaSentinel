import { AlertCircle, ShieldAlert, WifiOff } from "lucide-react";
import type { AuthenticationError } from "@/types";

interface SessionStatusBannerProps {
  error: AuthenticationError;
}

export function SessionStatusBanner({ error }: SessionStatusBannerProps) {
  const isWarning =
    error.code === "SESSION_EXPIRED" ||
    error.code === "BACKEND_NOT_CONFIGURED";
  const isNetwork = error.code === "NETWORK_ERROR";

  const containerClasses = isWarning
    ? "bg-[#F8F0DF] border-[#EAD7B1] text-[#7D5112] dark:bg-warning/15 dark:border-warning/35 dark:text-[#F0C27B]"
    : "bg-[#F9EAEA] border-[#ECCACA] text-[#8E2B2B] dark:bg-danger/15 dark:border-danger/35 dark:text-[#F49B9E]";

  const Icon = isNetwork
    ? WifiOff
    : error.code === "ACCESS_DENIED"
      ? ShieldAlert
      : AlertCircle;

  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-[13px] leading-snug ${containerClasses}`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">{error.message}</p>
      </div>
    </div>
  );
}
