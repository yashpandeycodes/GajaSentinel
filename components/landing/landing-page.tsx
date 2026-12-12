import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  MapPin,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { SITE_CONFIG } from "@/config/site";

const CAPABILITIES = [
  {
    icon: Sparkles,
    title: "Event-Driven AI Commander",
    description:
      "Evaluates verified sightings, route obstructions, and risk escalations—never wasting cycles on raw GPS noise.",
  },
  {
    icon: Compass,
    title: "Deterministic Exposure & Routing",
    description:
      "Computes village proximity tiers and checks corridor passability before proposing patrol routes.",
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
      "Submit elephant sighting reports with location context and receive officer-approved safety advisories.",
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

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="gs-btn-primary flex h-10 w-10 items-center justify-center rounded-xl font-display text-sm font-bold tracking-wider">
              {SITE_CONFIG.shortName}
            </div>
            <div>
              <div className="font-display text-[15px] font-bold tracking-tight text-foreground">
                {SITE_CONFIG.officialName}
              </div>
              <div className="text-[11px] font-medium text-text-secondary">
                {SITE_CONFIG.tagline}
              </div>
            </div>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-[13px] font-medium text-text-secondary"
          >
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
              Operational Roles
            </a>
            <a
              href="#safeguards"
              className="hover:text-foreground transition-colors"
            >
              Safeguards
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="gs-btn-secondary inline-flex h-10 items-center justify-center rounded-xl px-4 text-[13px] font-semibold"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="gs-btn-primary hidden sm:inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-16 lg:pb-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-7 space-y-6">
              <div className="gs-surface-soft inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-primary">
                <span className="h-2 w-2 rounded-full bg-primary" />
                <span>{SITE_CONFIG.divisionLabel}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold leading-[1.12] tracking-tight text-foreground">
                Coordinated Forest Response.{" "}
                <span className="text-primary">
                  Human Authority at Every Step.
                </span>
              </h1>

              <p className="max-w-xl text-[15px] sm:text-[16px] leading-relaxed text-text-secondary">
                {SITE_CONFIG.officialName} connects field sightings, village
                exposure analysis, and route intelligence into an event-driven
                AI Forest Intelligence Commander—supporting forest officers
                without replacing them.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href="/login"
                  className="gs-btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-[14px] font-semibold"
                >
                  <span>Open Command Portal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/register"
                  className="gs-btn-secondary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-[14px] font-semibold"
                >
                  <span>Register Citizen Account</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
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
                  <span>Draft-Only AI Proposals</span>
                </div>
                <div className="gs-surface-soft rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] font-medium text-foreground">
                  <MapPin
                    className="h-4 w-4 text-olive shrink-0"
                    aria-hidden="true"
                  />
                  <span>Corridor-Aware Routing</span>
                </div>
              </div>
            </div>

            {/* Sculpted Neumorphic Operational Preview Card */}
            <div className="lg:col-span-5">
              <div className="gs-surface-raised rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-text-muted">
                      Commander Advisory Preview
                    </p>
                    <h2 className="font-display text-[17px] font-semibold text-foreground mt-0.5">
                      Northern Buffer Corridor
                    </h2>
                  </div>
                  <span className="gs-surface-soft rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium text-primary">
                    {SITE_CONFIG.demoIndicator}
                  </span>
                </div>

                {/* Recessed Telemetry Well */}
                <div className="gs-surface-recessed rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-mono font-medium text-foreground">
                      INC-001 · OFFICER_VERIFIED
                    </span>
                    <span className="rounded-md bg-danger/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-danger">
                      CRITICAL
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-text-secondary">
                    7-elephant herd confirmed near Salbari boundary. Timber
                    bridge obstructed; perimeter road clear.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="rounded-lg bg-surface/80 px-3 py-2 border border-border-subtle">
                      <div className="text-[11px] text-text-muted">
                        Nearest Settlement
                      </div>
                      <div className="font-mono text-[12px] font-semibold text-foreground mt-0.5">
                        Salbari · 1.59 km
                      </div>
                    </div>
                    <div className="rounded-lg bg-surface/80 px-3 py-2 border border-border-subtle">
                      <div className="text-[11px] text-text-muted">
                        Recommended Unit
                      </div>
                      <div className="font-mono text-[12px] font-semibold text-primary mt-0.5">
                        Gaja-Alpha-1 · 14m
                      </div>
                    </div>
                  </div>
                </div>

                {/* Officer Approval Notice */}
                <div className="gs-surface-soft rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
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
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="gs-surface-raised rounded-2xl p-5 flex flex-col gap-3"
                >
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
              );
            })}
          </div>
        </section>

        {/* Operational Roles Section */}
        <section id="roles" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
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
              {ROLE_PORTALS.map((portal) => (
                <Link
                  key={portal.role}
                  href="/login"
                  className="gs-floating rounded-xl p-4 flex flex-col justify-between gap-3"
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
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Safeguards Banner */}
        <section
          id="safeguards"
          className="mx-auto max-w-6xl px-4 pt-4 pb-16 sm:px-6"
        >
          <div className="rounded-2xl bg-primary text-white p-6 sm:p-8 shadow-floating border border-primary-hover flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl space-y-1.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/75">
                Operational Guardrails
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                AI Recommends. Forest Officers Decide.
              </h2>
              <p className="text-[13px] sm:text-[14px] text-white/85 leading-relaxed">
                No automated patrol dispatches, no unapproved community alerts,
                and strict separation between unverified reports and
                officer-verified sightings.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-surface px-5 py-2.5 text-[14px] font-semibold text-primary hover:bg-primary-soft transition-colors shrink-0 shadow-sm"
            >
              <span>Launch Platform</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/70 bg-sidebar">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-[12px] text-text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <span className="font-display font-semibold text-foreground">
              {SITE_CONFIG.officialName}
            </span>{" "}
            · {SITE_CONFIG.tagline}
          </div>
          <div className="flex items-center gap-5">
            <Link
              href="/login"
              className="hover:text-foreground transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="hover:text-foreground transition-colors"
            >
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
