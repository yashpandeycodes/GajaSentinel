import type { ReactNode } from "react";
import type { SemanticTone } from "@/config/tokens";

interface StatusBadgeProps {
  tone?: SemanticTone;
  children: ReactNode;
  showDot?: boolean;
  className?: string;
}

const TONE_STYLES: Record<SemanticTone, { badge: string; dot: string }> = {
  success: {
    badge: "bg-[#E6F2EB] text-[#226644] border-[#C5DFCF]",
    dot: "bg-success",
  },
  info: {
    badge: "bg-[#E9EFF6] text-[#355680] border-[#CBD8E8]",
    dot: "bg-info",
  },
  warning: {
    badge: "bg-[#F8F0DF] text-[#946016] border-[#EAD7B1]",
    dot: "bg-warning",
  },
  critical: {
    badge: "bg-[#F9EAEA] text-[#9E3232] border-[#ECCACA]",
    dot: "bg-danger",
  },
  olive: {
    badge: "bg-[#EFF2EC] text-[#526146] border-[#D2DACB]",
    dot: "bg-[#68785B]",
  },
  neutral: {
    badge: "bg-surface-secondary text-text-secondary border-border",
    dot: "bg-text-muted",
  },
};

export function StatusBadge({
  tone = "neutral",
  children,
  showDot = false,
  className = "",
}: StatusBadgeProps) {
  const styles = TONE_STYLES[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium border ${styles.badge} ${className}`.trim()}
    >
      {showDot && (
        <span
          className={`h-1.5 w-1.5 rounded-full shrink-0 ${styles.dot}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
