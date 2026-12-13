import type { ReactNode } from "react";
import { BrandMark } from "@/components/shared/brand-mark";
import { SITE_CONFIG } from "@/config/site";

interface AuthSplitShellProps {
  children: ReactNode;
  editorialHeadline: string;
  editorialSubheadline: string;
  editorialDescription: string;
}

export function AuthSplitShell({
  children,
  editorialHeadline,
  editorialSubheadline,
  editorialDescription,
}: AuthSplitShellProps) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col lg:flex-row">
      {/* Left (~45%): Authentication Form Area */}
      <main className="w-full lg:w-[45%] flex flex-col justify-between px-5 py-6 sm:px-10 sm:py-8 lg:px-12 xl:px-16 bg-surface border-b lg:border-b-0 lg:border-r border-border">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <BrandMark size={32} className="shrink-0" />
          <div>
            <div className="text-[16px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
              {SITE_CONFIG.name}
            </div>
            <div className="text-[12px] text-text-muted leading-tight mt-0.5">
              {SITE_CONFIG.tagline}
            </div>
          </div>
        </div>

        {/* Form Slot */}
        <div className="my-auto py-8 sm:py-10 w-full max-w-[400px] mx-auto lg:mx-0">
          {children}
        </div>

        {/* Minimal Footer */}
        <div className="pt-4 border-t border-border-subtle flex items-center justify-between text-[12px] text-text-muted">
          <span>{SITE_CONFIG.officialName}</span>
          <span>Coexistence &amp; Field Coordination</span>
        </div>
      </main>

      {/* Right (~55%): Restrained Ivory & Sage Editorial Visual Panel (hidden on mobile) */}
      <aside
        aria-label="Platform overview"
        className="hidden lg:flex lg:w-[55%] relative overflow-hidden bg-[#EEF1EA] flex-col justify-between p-12 xl:p-16"
      >
        {/* Subtle Ivory & Sage Topographic Cartography Composition */}
        <svg
          viewBox="0 0 800 900"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <rect width="800" height="900" fill="#EEF1EA" />
          {/* Soft sage reserve canopies */}
          <path
            d="M420 -40 C 560 40, 740 80, 840 240 L 840 -40 Z"
            fill="#E2ECE4"
          />
          <path
            d="M-40 540 C 120 470, 290 500, 410 610 C 510 700, 560 820, 640 940 L -40 940 Z"
            fill="#E3ECE5"
          />
          {/* Quiet elevation contour lines */}
          <path
            d="M-30 220 C 160 175, 310 250, 490 210 C 640 175, 740 215, 840 190"
            fill="none"
            stroke="#D6DFD3"
            strokeWidth="1.5"
          />
          <path
            d="M-30 270 C 175 230, 325 305, 510 265 C 660 230, 755 270, 840 245"
            fill="none"
            stroke="#DCE4DA"
            strokeWidth="1.25"
          />
          <path
            d="M120 920 C 210 770, 360 725, 515 745 C 645 762, 745 705, 840 650"
            fill="none"
            stroke="#CFDBCE"
            strokeWidth="1.5"
          />
          {/* Subtle corridor dashed path */}
          <path
            d="M80 680 C 210 620, 310 510, 445 470 C 565 435, 665 340, 740 230"
            fill="none"
            stroke="#8DAA91"
            strokeWidth="1.75"
            strokeDasharray="6 6"
          />
          {/* Restrained corridor waypoint nodes */}
          <circle cx="445" cy="470" r="5" fill="#245C43" />
          <circle
            cx="445"
            cy="470"
            r="16"
            fill="none"
            stroke="#8DAA91"
            strokeWidth="1.25"
          />
          <circle cx="620" cy="365" r="4" fill="#68785B" />
        </svg>

        {/* Top Editorial Marker */}
        <div className="relative z-10">
          <span className="inline-flex items-center gap-2 rounded-xl bg-[#EFF2EC] border border-white/60 px-3 py-1.5 text-[12px] font-medium text-[#566259] shadow-[5px_5px_12px_rgba(42,56,45,0.12),-4px_-4px_10px_rgba(255,255,255,0.9)]">
            <span
              className="h-2 w-2 rounded-full bg-[#245C43]"
              aria-hidden="true"
            />
            {editorialSubheadline}
          </span>
        </div>

        {/* Editorial Statement */}
        <div className="relative z-10 max-w-lg">
          <div className="rounded-2xl p-8 xl:p-9 bg-[#EFF2EC] border border-white/60 shadow-[8px_8px_18px_rgba(42,56,45,0.14),-7px_-7px_16px_rgba(255,255,255,0.92),inset_1px_1px_1px_rgba(255,255,255,0.72)]">
            <h2 className="whitespace-pre-line text-[30px] xl:text-[34px] font-semibold tracking-[-0.025em] leading-[1.18] text-[#202820]">
              {editorialHeadline}
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[#626D65]">
              {editorialDescription}
            </p>
            <div className="mt-6 pt-5 border-t border-[#E6EAE4] grid grid-cols-3 gap-4 text-[12px]">
              <div>
                <div className="font-medium text-[#202820]">Citizens</div>
                <div className="mt-0.5 text-[#525D55]">
                  Sightings &amp; alerts
                </div>
              </div>
              <div>
                <div className="font-medium text-[#202820]">Officers</div>
                <div className="mt-0.5 text-[#525D55]">
                  Verification &amp; triage
                </div>
              </div>
              <div>
                <div className="font-medium text-[#202820]">Responders</div>
                <div className="mt-0.5 text-[#525D55]">
                  Field coordination
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle Coordinate Caption */}
        <div className="relative z-10 flex items-center justify-between text-[12px] text-[#525D55] font-mono">
          <span>{SITE_CONFIG.officialName}</span>
          <span>Forest Corridor Coordination</span>
        </div>
      </aside>
    </div>
  );
}
