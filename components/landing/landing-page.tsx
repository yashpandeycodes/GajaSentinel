"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Compass,
  FileCheck2,
  MapPin,
  Menu,
  Radio,
  ShieldCheck,
  Sparkles,
  Trees,
  Users,
  X,
} from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { BrandMark } from "@/components/shared/brand-mark";
import { ThemeToggle } from "@/components/shared/theme-toggle";

const HERO_SCENARIOS = [
  {
    id: "similipal",
    label: "Similipal Buffer",
    badge: "Sal Forest Buffer · Dawn Patrol",
    corridorTitle: "Northern Range Corridor",
    incidentCode: "INC-001 · OFFICER_VERIFIED",
    severity: "CRITICAL",
    severityClass: "bg-danger/10 text-danger",
    summary:
      "7-elephant herd confirmed near Salbari paddy boundary. Khadkai timber bridge obstructed; perimeter road clear.",
    settlementLabel: "Nearest Settlement",
    settlementValue: "Salbari · 1.59 km",
    unitLabel: "Proposed Unit",
    unitValue: "Gaja-Alpha-1 · 14m",
    tradeoffNote:
      "Option A routes via CLEAR perimeter road (14m) and preserves Gaja-Bravo-2 in reserve.",
  },
  {
    id: "satkosia",
    label: "Satkosia Gorge",
    badge: "Mahanadi Riverine · Monsoon Watch",
    corridorTitle: "East Range Firebreak",
    incidentCode: "INC-008 · ROUTE_OBSTRUCTED",
    severity: "HIGH",
    severityClass: "bg-warning/15 text-warning",
    summary:
      "Bull elephant moving toward Kendua corridor. River track flooded; Commander proposes 4x4 firebreak detour.",
    settlementLabel: "Exposed Village",
    settlementValue: "Kendua · 3.63 km",
    unitLabel: "Rerouted Unit",
    unitValue: "Gaja-Bravo-2 · 18m",
    tradeoffNote:
      "Option B deploys 4x4 drone recon while issuing a precautionary dusk advisory to 620 residents.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Report Submitted",
    tag: "UNVERIFIED_REPORT",
    description:
      "Citizens in English or Odia, or buffer sensors, log a discrete sighting without triggering automated AI actions.",
  },
  {
    step: "02",
    title: "Officer Verifies",
    tag: "OFFICER_VERIFIED",
    description:
      "An authorized forest officer reviews evidence and confirms the sighting, unlocking Commander evaluation.",
  },
  {
    step: "03",
    title: "Commander Evaluates",
    tag: "PENDING_REVIEW",
    description:
      "AI runs deterministic village exposure and route-obstruction checks to draft ranked response options.",
  },
  {
    step: "04",
    title: "Officer Approves",
    tag: "HUMAN_AUTHORITY",
    description:
      "Officers approve, modify, or reject patrol dispatches and community alerts before any field action occurs.",
  },
] as const;

const ODISHA_CORRIDORS = [
  {
    name: "Similipal–Hadgarh–Kuldiha",
    region: "Mayurbhanj & Balasore",
    focus: "Sal forest buffer & paddy-edge early warning",
  },
  {
    name: "Satkosia–Mahanadi Gorge",
    region: "Angul & Nayagarh",
    focus: "Riverine crossing & timber-bridge routing",
  },
  {
    name: "Chandaka–Dampara",
    region: "Khordha & Cuttack Fringe",
    focus: "Peri-urban fringe alerts & rapid crowd safety",
  },
  {
    name: "Keonjhar–Bonai Belt",
    region: "Northern Mineral Corridor",
    focus: "Herd trajectory monitoring & patrol coordination",
  },
] as const;

const CAPABILITIES = [
  {
    icon: Sparkles,
    title: "Event-Driven AI Commander",
    description:
      "Evaluates officer-verified sightings, route obstructions, and risk escalations—never wasting cycles on raw GPS noise.",
  },
  {
    icon: Compass,
    title: "Deterministic Exposure & Routing",
    description:
      "Computes village proximity tiers and checks laterite/forest track passability before proposing patrol routes.",
  },
  {
    icon: ShieldCheck,
    title: "Officer-in-the-Loop Authority",
    description:
      "AI drafts patrol assignments and community alerts as proposals only. Forest officers approve every action.",
  },
  {
    icon: Radio,
    title: "Realtime Field Coordination",
    description:
      "Synchronizes verified incident timelines, responder availability, and division-wide situational awareness.",
  },
] as const;

const ROLE_PORTALS = [
  {
    role: "Citizen",
    title: "Community & Fringe Residents",
    description:
      "Submit elephant sighting reports with location context in English or Odia and receive officer-approved safety advisories.",
    badge: "Public Safety",
  },
  {
    role: "Forest Officer",
    title: "Command & Verification",
    description:
      "Verify incoming reports, review AI Commander response options, and approve patrol dispatches or alerts.",
    badge: "Decision Authority",
  },
  {
    role: "Field Responder",
    title: "Rapid Response Patrols",
    description:
      "View assigned corridors, obstruction warnings, and update on-scene status in real time.",
    badge: "Field Ops",
  },
  {
    role: "System Admin",
    title: "Division Governance",
    description:
      "Manage authorized personnel, role access, and operational corridor configuration.",
    badge: "Administration",
  },
] as const;

function OdishaIkatDivider() {
  return (
    <div aria-hidden="true" className="mx-auto max-w-6xl px-4 sm:px-6">
      <div className="flex items-center gap-3 py-2">
        <div className="h-px flex-1 bg-border" />
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rotate-45 bg-primary/70" />
          <span className="h-2 w-2 rotate-45 border border-warning/80 bg-warning/20" />
          <span className="h-1.5 w-1.5 rotate-45 bg-primary/70" />
        </div>
        <div className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

function Reveal({
  children,
  delayMs = 0,
  className = "",
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -24px 0px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0 ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2.5"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNavbar, setShowNavbar] = useState(false);
  const videoHeroRef = useRef<HTMLElement | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<
    (typeof HERO_SCENARIOS)[number]["id"]
  >("similipal");
  const [isPreviewPaused, setIsPreviewPaused] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const heroBottom = videoHeroRef.current?.getBoundingClientRect().bottom;
      const shouldShow =
        heroBottom !== undefined
          ? heroBottom <= 140
          : window.scrollY > window.innerHeight * 0.72;
      setShowNavbar((prev) => (prev === shouldShow ? prev : shouldShow));
      if (!shouldShow) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  useEffect(() => {
    if (isPreviewPaused) return;
    const timer = window.setInterval(() => {
      setActiveScenarioId((prev) =>
        prev === "similipal" ? "satkosia" : "similipal",
      );
    }, 7000);
    return () => window.clearInterval(timer);
  }, [isPreviewPaused]);

  const activeScenario =
    HERO_SCENARIOS.find((item) => item.id === activeScenarioId) ??
    HERO_SCENARIOS[0];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Navigation (appears on scroll below opening video) */}
      <header
        className={`fixed inset-x-0 top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur-md transition-all duration-300 ease-out ${
          showNavbar
            ? "translate-y-0 opacity-100 visible"
            : "-translate-y-full opacity-0 pointer-events-none invisible"
        }`}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3 group">
            <BrandMark
              size={40}
              className="shrink-0 transition-transform duration-200 group-hover:scale-[1.03]"
            />
            <div>
              <div className="font-display text-[15px] font-bold tracking-tight text-foreground">
                {SITE_CONFIG.officialName}
              </div>
              <div className="text-[11px] font-medium text-text-secondary">
                Odisha Forest Operations &amp; Intelligence
              </div>
            </div>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-[13px] font-medium text-text-secondary"
          >
            <a
              href="#workflow"
              className="hover:text-foreground transition-colors"
            >
              How It Works
            </a>
            <a
              href="#corridors"
              className="hover:text-foreground transition-colors"
            >
              Odisha Corridors
            </a>
            <a
              href="#capabilities"
              className="hover:text-foreground transition-colors"
            >
              Capabilities
            </a>
            <a
              href="#roles"
              className="hover:text-foreground transition-colors"
            >
              Roles
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/login"
              className="gs-btn-secondary hidden sm:inline-flex h-10 items-center justify-center rounded-xl px-4 text-[13px] font-semibold"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="gs-btn-primary hidden sm:inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold"
            >
              <span>Report / Register</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="gs-btn-secondary md:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="gs-animate-drawer md:hidden border-t border-border/70 bg-background px-4 py-4 space-y-3">
            <nav className="flex flex-col gap-2 text-[14px] font-medium text-text-secondary">
              <a
                href="#workflow"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-surface-secondary hover:text-foreground"
              >
                How It Works
              </a>
              <a
                href="#corridors"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-surface-secondary hover:text-foreground"
              >
                Odisha Corridors
              </a>
              <a
                href="#capabilities"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-surface-secondary hover:text-foreground"
              >
                Capabilities
              </a>
              <a
                href="#roles"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-3 py-2 hover:bg-surface-secondary hover:text-foreground"
              >
                Operational Roles
              </a>
            </nav>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="gs-btn-secondary inline-flex h-10 items-center justify-center rounded-xl text-[13px] font-semibold"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="gs-btn-primary inline-flex h-10 items-center justify-center rounded-xl text-[13px] font-semibold"
              >
                Register
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Opening Forest Corridor Video Stage */}
        <section
          ref={videoHeroRef}
          aria-label="GajaSentinel introduction"
          className="relative overflow-hidden border-b border-border/60 bg-[#13100C] min-h-[100svh] flex items-center justify-center"
        >
          {/* Full-bleed background elephant corridor video */}
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            poster="/images/odisha-corridor-hero.jpg"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full transform-gpu object-cover object-[50%_42%] opacity-90 contrast-[1.08] saturate-[1.12] brightness-[0.92]"
          >
            <source
              src="/videos/odisha-corridor-opening.mp4"
              type="video/mp4"
            />
          </video>

          {/* Warm umber readability scrim + cinema edge vignette matched to golden-hour footage */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#13100B]/55 via-[#13100B]/22 to-[#13100B]/74"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 74% 76% at 50% 48%, transparent 35%, rgba(16, 13, 9, 0.76) 100%)",
            }}
          />

          {/* Fine organic film-grain layer to soften upscaled compression banding */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.04] mix-blend-overlay"
          >
            <filter id="gsVideoFilmGrain">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves="3"
                stitchTiles="stitch"
              />
            </filter>
            <rect width="100%" height="100%" filter="url(#gsVideoFilmGrain)" />
          </svg>

          {/* Centered Editorial Title First, Supporting Text Sequentially After */}
          <div className="relative z-10 mx-auto max-w-5xl px-6 py-16 text-center flex flex-col items-center gap-5">
            {/* Soft warm focus halo directly behind the project name */}
            <div
              aria-hidden="true"
              className="gs-hero-spotlight pointer-events-none absolute inset-x-4 top-1/2 -z-10 h-44 -translate-y-1/2 rounded-full blur-2xl"
              style={{
                background:
                  "radial-gradient(ellipse at center, rgba(16, 13, 9, 0.65) 0%, rgba(244, 207, 123, 0.14) 52%, transparent 78%)",
              }}
            />

            {/* 2. Eyebrow appears after the project name finishes landing */}
            <span
              style={{ animationDelay: "1020ms" }}
              className="gs-hero-fade-down inline-flex items-center gap-2.5 rounded-full border border-[#F4CF7B]/35 bg-[#15120D]/75 px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#FAF3E3] backdrop-blur-sm"
            >
              <span
                className="gs-pulse-dot h-2 w-2 rounded-full bg-[#F4CF7B] text-[#F4CF7B]"
                aria-hidden="true"
              />
              <span>Odisha Forest Corridor Network</span>
            </span>

            {/* 1. Bold, highlighted project name enters FIRST */}
            <h1
              aria-label={SITE_CONFIG.officialName}
              className="font-display text-4xl sm:text-6xl lg:text-[80px] font-extrabold uppercase tracking-[0.14em]"
            >
              <span className="sr-only">{SITE_CONFIG.officialName}</span>
              <span
                aria-hidden="true"
                className="inline-flex flex-wrap justify-center rounded-2xl border border-[#F4CF7B]/20 bg-[#14110C]/40 px-5 py-2 sm:px-8 sm:py-2.5 backdrop-blur-[2px] shadow-[0_14px_44px_rgba(0,0,0,0.45)]"
              >
                {SITE_CONFIG.officialName.split("").map((char, idx) => (
                  <span
                    key={`${char}-${idx}`}
                    style={{ animationDelay: `${80 + idx * 52}ms` }}
                    className={`gs-hero-char ${
                      idx < 4 ? "text-[#FFFDF7]" : "text-[#F4CF7B]"
                    }`}
                  >
                    {char}
                  </span>
                ))}
              </span>
            </h1>

            {/* Expanding warm sunlit gold divider line */}
            <div
              aria-hidden="true"
              className="gs-hero-rule-expand h-[2px] w-52 sm:w-80 rounded-full"
            />

            {/* 3. Supporting tagline reveals after title & highlight bar */}
            <p
              style={{ animationDelay: "1260ms" }}
              className="gs-animate-fade-up max-w-xl rounded-full border border-[#F4CF7B]/25 bg-[#15120D]/70 px-5 py-1.5 text-[14px] sm:text-[16px] font-medium leading-relaxed text-[#FFF8EA] backdrop-blur-sm"
            >
              Human&ndash;Elephant Conflict Intelligence &amp; Dynamic Forest
              Response
            </p>

            {/* 4. Scroll cue appears last */}
            <a
              href="#overview"
              style={{ animationDelay: "1480ms" }}
              className="gs-animate-fade-up group mt-2 inline-flex items-center gap-2 rounded-xl border border-[#F4CF7B]/45 bg-[#15120D]/78 px-5 py-2.5 text-[13px] font-semibold text-[#FFF9EB] backdrop-blur-sm transition-all duration-200 hover:bg-[#251F15]/90 hover:border-[#F4CF7B]/80"
            >
              <span>Explore Command Overview</span>
              <ArrowDown
                className="gs-scroll-hint h-4 w-4 text-[#F4CF7B]"
                aria-hidden="true"
              />
            </a>
          </div>
        </section>

        {/* Hero Section */}
        <section
          id="overview"
          className="mx-auto max-w-6xl scroll-mt-16 px-4 pt-16 pb-14 sm:px-6 lg:pt-20 lg:pb-16"
        >
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-6 space-y-6 gs-animate-fade-up">
              <div className="flex flex-wrap items-center gap-2">
                <div className="gs-surface-soft inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-primary">
                  <Trees className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>Odisha Elephant Corridor Network</span>
                </div>
                <span className="gs-surface-recessed inline-flex items-center rounded-full px-3 py-1.5 text-[11px] font-medium text-text-secondary">
                  ଓଡ଼ିଆ &amp; English Citizen Support
                </span>
              </div>

              <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.12] tracking-tight text-foreground">
                Protecting Odisha&apos;s Corridors.{" "}
                <span className="text-primary">
                  Coordinated by Forest Officers.
                </span>
              </h2>

              <p className="max-w-xl text-[15px] sm:text-[16px] leading-relaxed text-text-secondary">
                From Similipal&apos;s sal forests to Satkosia&apos;s riverine
                crossings, {SITE_CONFIG.officialName} unifies citizen sightings,
                village exposure analysis, and route intelligence into an
                advisory AI Forest Intelligence Commander.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href="/login"
                  className="gs-btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-[14px] font-semibold"
                >
                  <span>Command &amp; Citizen Sign In</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/register"
                  className="gs-btn-secondary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-[14px] font-semibold"
                >
                  <span>Report Sighting (New Citizen)</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="gs-surface-soft rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] font-medium text-foreground">
                  <CheckCircle2
                    className="h-4 w-4 text-success shrink-0"
                    aria-hidden="true"
                  />
                  <span>Officer-Verified Triggers</span>
                </div>
                <div className="gs-surface-soft rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] font-medium text-foreground">
                  <ShieldCheck
                    className="h-4 w-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span>Draft-Only AI Alerts</span>
                </div>
                <div className="gs-surface-soft rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] font-medium text-foreground">
                  <MapPin
                    className="h-4 w-4 text-warning shrink-0"
                    aria-hidden="true"
                  />
                  <span>Laterite Track Routing</span>
                </div>
              </div>
            </div>

            {/* Hero Visual + Interactive Neumorphic Advisory Card */}
            <div className="lg:col-span-6 gs-animate-fade-up gs-delay-1">
              <div
                onMouseEnter={() => setIsPreviewPaused(true)}
                onMouseLeave={() => setIsPreviewPaused(false)}
                className="gs-surface-raised rounded-2xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-text-muted">
                    <span
                      className="gs-pulse-dot h-2 w-2 rounded-full bg-success text-success"
                      aria-hidden="true"
                    />
                    <span>Interactive Advisory Preview</span>
                  </span>
                  <div
                    role="group"
                    aria-label="Select illustrative Odisha scenario"
                    className="gs-surface-recessed inline-flex items-center gap-1 rounded-xl p-1"
                  >
                    {HERO_SCENARIOS.map((scenario) => {
                      const active = scenario.id === activeScenario.id;
                      return (
                        <button
                          key={scenario.id}
                          type="button"
                          onClick={() => {
                            setIsPreviewPaused(true);
                            setActiveScenarioId(scenario.id);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                            active
                              ? "bg-surface text-primary shadow-floating"
                              : "text-text-secondary hover:text-foreground"
                          }`}
                        >
                          {scenario.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="group relative overflow-hidden rounded-xl border border-border-subtle">
                  <Image
                    src="/images/odisha-corridor-hero.jpg"
                    alt="Asian elephant herd moving through a misty sal forest corridor in Odisha at dawn"
                    width={1200}
                    height={675}
                    priority
                    className="h-52 sm:h-60 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                  {/* Subtle animated corridor vector overlay */}
                  <svg
                    viewBox="0 0 180 72"
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-3 h-14 w-36 opacity-85"
                  >
                    <path
                      d="M12 52 C 48 46, 82 22, 126 26 C 146 28, 158 18, 168 12"
                      fill="none"
                      stroke="rgba(255,255,255,0.45)"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M12 52 C 48 46, 82 22, 126 26 C 146 28, 158 18, 168 12"
                      fill="none"
                      stroke="#A7E3C1"
                      strokeWidth="1.75"
                      strokeDasharray="6 6"
                      className="gs-corridor-trace"
                    />
                    <circle cx="12" cy="52" r="3" fill="#FFFFFF" opacity="0.85" />
                    <circle cx="126" cy="26" r="3.5" fill="#48BB78" />
                    <circle cx="168" cy="12" r="2.5" fill="#F0C27B" />
                  </svg>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#162118]/85 via-[#162118]/40 to-transparent p-4 flex items-end justify-between gap-2">
                    <div key={`${activeScenario.id}-caption`} className="gs-animate-swap">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-white/90">
                        {activeScenario.badge}
                      </p>
                      <p className="font-display text-[15px] font-semibold text-white">
                        {activeScenario.corridorTitle}
                      </p>
                    </div>
                    <span className="rounded-lg bg-white/15 backdrop-blur-sm border border-white/20 px-2.5 py-1 font-mono text-[11px] font-medium text-white shrink-0">
                      {SITE_CONFIG.demoIndicator}
                    </span>
                  </div>
                </div>

                {/* Recessed Telemetry Well */}
                <div
                  key={activeScenario.id}
                  className="gs-surface-recessed gs-animate-swap rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-mono font-medium text-foreground">
                      {activeScenario.incidentCode}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${activeScenario.severityClass}`}
                    >
                      {activeScenario.severity}
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-text-secondary">
                    {activeScenario.summary}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="rounded-lg bg-surface/85 px-3 py-2 border border-border-subtle">
                      <div className="text-[11px] text-text-muted">
                        {activeScenario.settlementLabel}
                      </div>
                      <div className="font-mono text-[12px] font-semibold text-foreground mt-0.5">
                        {activeScenario.settlementValue}
                      </div>
                    </div>
                    <div className="rounded-lg bg-surface/85 px-3 py-2 border border-border-subtle">
                      <div className="text-[11px] text-text-muted">
                        {activeScenario.unitLabel}
                      </div>
                      <div className="font-mono text-[12px] font-semibold text-primary mt-0.5">
                        {activeScenario.unitValue}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-text-muted pt-0.5">
                    {activeScenario.tradeoffNote}
                  </p>
                </div>

                <div className="gs-surface-soft rounded-xl px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className="h-4 w-4 text-warning shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-[12px] font-medium text-foreground">
                      Status: <span className="font-mono">PENDING_REVIEW</span>
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-primary">
                    Officer Approval Required
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <OdishaIkatDivider />

        {/* How It Works Workflow Strip */}
        <section id="workflow" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-8">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                Operational Workflow
              </p>
              <h2 className="font-display text-2xl sm:text-[28px] font-bold text-foreground mt-1">
                From Field Sighting to Officer-Approved Action
              </h2>
            </div>
            <div className="gs-surface-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12px] font-medium text-primary shrink-0">
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>Zero Unchecked Automation</span>
            </div>
          </div>

          <div className="relative">
            {/* Subtle connecting trace behind desktop workflow cards */}
            <div
              aria-hidden="true"
              className="pointer-events-none hidden lg:block absolute inset-x-10 top-10 h-px bg-gradient-to-r from-primary/20 via-primary/50 to-primary/20"
            />
            <div className="relative z-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((item, idx) => (
                <Reveal key={item.step} delayMs={idx * 60}>
                  <div className="gs-surface-raised h-full rounded-2xl p-5 flex flex-col justify-between gap-3 transition-transform duration-200 hover:-translate-y-0.5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="gs-surface-recessed rounded-lg px-2.5 py-1 font-mono text-[12px] font-bold text-primary">
                          {item.step}
                        </span>
                        <span className="font-mono text-[10px] font-medium text-text-muted">
                          {item.tag}
                        </span>
                      </div>
                      <h3 className="font-display text-[15px] font-semibold text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-[13px] leading-relaxed text-text-secondary">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <OdishaIkatDivider />

        {/* Odisha Corridors Strip */}
        <section id="corridors" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <div className="group gs-surface-raised rounded-2xl p-3">
                <div className="overflow-hidden rounded-xl border border-border-subtle">
                  <Image
                    src="/images/odisha-forest-patrol.jpg"
                    alt="Odisha forest range watchtower and patrol vehicle along a red-laterite forest track"
                    width={1200}
                    height={675}
                    className="h-60 sm:h-72 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="px-2 pt-3 pb-1 flex items-center justify-between text-[12px]">
                  <span className="font-display font-semibold text-foreground">
                    Range Watchtower &amp; Rapid Patrol
                  </span>
                  <span className="font-mono text-[11px] text-text-muted">
                    Laterite Track Ops
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  Regional Context · Odisha
                </p>
                <h2 className="font-display text-2xl sm:text-[28px] font-bold text-foreground mt-1">
                  Tailored for Eastern India&apos;s Active Elephant Corridors
                </h2>
                <p className="mt-2 text-[14px] text-text-secondary leading-relaxed">
                  Designed around real forest-fringe challenges—monsoon mud
                  restrictions, timber bridge blockages, agricultural crop
                  boundaries, and rapid community advisories.
                </p>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {ODISHA_CORRIDORS.map((corridor, idx) => (
                  <Reveal key={corridor.name} delayMs={idx * 60}>
                    <div className="group gs-surface-soft h-full rounded-xl p-4 space-y-1.5 transition-transform duration-200 hover:-translate-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-[14px] font-semibold text-foreground">
                          {corridor.name}
                        </h3>
                        <ArrowRight
                          className="h-3.5 w-3.5 text-primary/70 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="font-mono text-[11px] font-medium text-primary">
                        {corridor.region}
                      </p>
                      <p className="text-[12px] text-text-secondary leading-relaxed">
                        {corridor.focus}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        <OdishaIkatDivider />

        {/* Capabilities Section */}
        <section
          id="capabilities"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6"
        >
          <div className="max-w-2xl mb-8">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
              Architecture
            </p>
            <h2 className="font-display text-2xl sm:text-[28px] font-bold text-foreground mt-1">
              Built for High-Stakes Forest Operations
            </h2>
            <p className="mt-2 text-[14px] text-text-secondary leading-relaxed">
              Every module separates deterministic geospatial calculations and
              human command authority from AI-assisted synthesis.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delayMs={idx * 60}>
                  <div className="gs-surface-raised h-full rounded-2xl p-5 flex flex-col gap-3 transition-transform duration-200 hover:-translate-y-0.5">
                    <div className="gs-surface-recessed flex h-10 w-10 items-center justify-center rounded-xl text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-[15px] font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="text-[13px] leading-relaxed text-text-secondary">
                      {item.description}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* Operational Roles Section */}
        <section id="roles" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="gs-surface-raised rounded-2xl p-6 sm:p-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-7">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  Role-Scoped Workspaces
                </p>
                <h2 className="font-display text-2xl font-bold text-foreground mt-1">
                  One Network, Four Dedicated Views
                </h2>
              </div>
              <Link
                href="/login"
                className="gs-btn-secondary inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold shrink-0"
              >
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Sign In to Your Role</span>
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ROLE_PORTALS.map((portal, idx) => (
                <Reveal key={portal.role} delayMs={idx * 60}>
                  <Link
                    href="/login"
                    className="group gs-floating h-full rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-[15px] font-semibold text-foreground">
                          {portal.role}
                        </span>
                        <span className="gs-surface-soft rounded-md px-2 py-0.5 text-[10px] font-semibold text-primary">
                          {portal.badge}
                        </span>
                      </div>
                      <p className="text-[12px] font-medium text-text-muted">
                        {portal.title}
                      </p>
                      <p className="text-[13px] leading-relaxed text-text-secondary">
                        {portal.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-primary pt-1">
                      <span>Open portal</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Safeguards Banner */}
        <section className="mx-auto max-w-6xl px-4 pt-4 pb-16 sm:px-6">
          <div className="rounded-2xl bg-primary dark:bg-surface text-white dark:text-foreground p-6 sm:p-8 shadow-floating border border-primary-hover dark:border-border flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl space-y-1.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/75 dark:text-primary">
                Operational Guardrails
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white dark:text-foreground">
                AI Recommends. Forest Officers Decide.
              </h2>
              <p className="text-[13px] sm:text-[14px] text-white/85 dark:text-text-secondary leading-relaxed">
                No automated patrol dispatches, no unapproved community alerts,
                and strict separation between unverified reports and
                officer-verified sightings.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-surface dark:bg-primary px-5 py-2.5 text-[14px] font-semibold text-primary dark:text-white hover:bg-primary-soft dark:hover:bg-primary-hover transition-colors shrink-0 shadow-sm"
            >
              <span>Launch Platform</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/80 bg-sidebar">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand & Mission */}
            <div className="lg:col-span-5 space-y-4">
              <Link href="/" className="inline-flex items-center gap-3">
                <BrandMark size={40} className="shrink-0" />
                <div>
                  <div className="font-display text-[15px] font-bold tracking-tight text-foreground">
                    {SITE_CONFIG.officialName}
                  </div>
                  <div className="text-[11px] font-medium text-text-secondary">
                    Odisha Forest Operations &amp; Intelligence
                  </div>
                </div>
              </Link>

              <p className="max-w-sm text-[13px] leading-relaxed text-text-secondary">
                Event-driven human–elephant conflict intelligence and dynamic
                forest response coordination—built to support Odisha&apos;s
                forest officers with verifiable, human-approved decisions.
              </p>

              <div className="gs-surface-soft inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] font-medium text-primary">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>Advisory AI · Officer Authority Enforced</span>
              </div>
            </div>

            {/* Platform Navigation */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Platform
              </h3>
              <ul className="space-y-2.5 text-[13px] text-text-secondary">
                <li>
                  <a
                    href="#workflow"
                    className="hover:text-foreground transition-colors"
                  >
                    How It Works
                  </a>
                </li>
                <li>
                  <a
                    href="#corridors"
                    className="hover:text-foreground transition-colors"
                  >
                    Odisha Corridors
                  </a>
                </li>
                <li>
                  <a
                    href="#capabilities"
                    className="hover:text-foreground transition-colors"
                  >
                    Capabilities
                  </a>
                </li>
                <li>
                  <a
                    href="#roles"
                    className="hover:text-foreground transition-colors"
                  >
                    Operational Roles
                  </a>
                </li>
              </ul>
            </div>

            {/* Portals */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Access
              </h3>
              <ul className="space-y-2.5 text-[13px] text-text-secondary">
                <li>
                  <Link
                    href="/login"
                    className="hover:text-foreground transition-colors"
                  >
                    Command Sign In
                  </Link>
                </li>
                <li>
                  <Link
                    href="/register"
                    className="hover:text-foreground transition-colors"
                  >
                    Citizen Register
                  </Link>
                </li>
                <li>
                  <Link
                    href="/officer/intelligence"
                    className="hover:text-foreground transition-colors"
                  >
                    AI Commander
                  </Link>
                </li>
                <li>
                  <Link
                    href="/officer/map"
                    className="hover:text-foreground transition-colors"
                  >
                    Corridor Map
                  </Link>
                </li>
              </ul>
            </div>

            {/* Regional Scope */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Corridor Coverage
              </h3>
              <div className="gs-surface-recessed rounded-xl p-3.5 space-y-2 text-[12px]">
                <div className="font-medium text-foreground">
                  Similipal · Satkosia · Chandaka · Keonjhar
                </div>
                <p className="text-text-secondary leading-relaxed">
                  {SITE_CONFIG.divisionLabel}
                </p>
                <div className="flex items-center gap-2 pt-0.5 font-mono text-[11px] text-primary">
                  <span className="gs-pulse-dot h-2 w-2 rounded-full bg-success text-success" />
                  <span>{SITE_CONFIG.demoIndicator}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="mt-10 flex flex-col gap-3 border-t border-border-subtle pt-6 text-[12px] text-text-muted sm:flex-row sm:items-center sm:justify-between">
            <div>
              © 2026{" "}
              <span className="font-display font-semibold text-foreground">
                {SITE_CONFIG.officialName}
              </span>
              . Human–Elephant Conflict Response Network.
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span>Odisha Forest Corridor Initiative</span>
              <span aria-hidden="true">·</span>
              <span>Human-in-the-Loop</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
