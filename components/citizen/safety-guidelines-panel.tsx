"use client";

import Image from "next/image";
import { ShieldAlert } from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useLocale } from "@/hooks/use-locale";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";

export function SafetyGuidelinesPanel() {
  const { locale } = useLocale();
  const { guidelines } = getCitizenMessages(locale);

  return (
    <section id="guidelines" aria-labelledby="safety-guidelines-heading">
      <SurfaceCard elevation="soft" padding="md" className="space-y-4">
        <div className="grid gap-5 md:grid-cols-12 md:items-center">
          <div className="md:col-span-7 space-y-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft border border-[#CADCCA] dark:border-primary/35 text-primary dark:text-[#58C491]">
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
          </div>

          <div className="md:col-span-5">
            <div className="group overflow-hidden rounded-xl border border-border bg-surface-recessed">
              <Image
                src="/images/citizen-safety-guide.jpg"
                alt="Illustration showing safe distance between a village home and a passing elephant along a forest boundary"
                width={960}
                height={540}
                className="h-44 sm:h-48 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
              />
            </div>
          </div>
        </div>

        <p className="border-t border-border pt-2.5 text-[12px] text-text-muted">
          {guidelines.disclaimer}
        </p>
      </SurfaceCard>
    </section>
  );
}
