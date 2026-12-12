import { Info } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";

interface SampleDataNoticeProps {
  label?: string;
  className?: string;
}

export function SampleDataNotice({
  label = SITE_CONFIG.demoIndicator,
  className = "",
}: SampleDataNoticeProps) {
  return (
    <span
      className={`gs-surface-soft inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] font-medium text-text-secondary ${className}`.trim()}
    >
      <Info className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
