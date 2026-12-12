"use client";

import { ShieldAlert } from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useLocale } from "@/hooks/use-locale";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";

export function SafetyGuidelinesPanel() {
  const { locale } = useLocale();
  const { guidelines } = getCitizenMessages(locale);

  return (
    <section id="guidelines" aria-labelledby="safety-guidelines-heading">
      <SurfaceCard elevation="soft" padding="md" className="space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft border border-[#CADCCA] text-primary">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="safety-guidelines-heading"
              className="text-[16px] font-semibold text-foreground"
            >
              {guidelines.title}
            </h2>
            <p className="mt-0.5 text-[12px] text-text-secondary">
              {guidelines.subtitle}
            </p>
          </div>
        </div>

        <ul className="space-y-2 pt-1 text-[13px] text-foreground">
          {guidelines.items.map((item) => (
            <li key={item} className="flex items-start gap-2.5 leading-relaxed">
              <span
                className="mt-2 h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <p className="border-t border-border pt-2.5 text-[12px] text-text-muted">
          {guidelines.disclaimer}
        </p>
      </SurfaceCard>
    </section>
  );
}
