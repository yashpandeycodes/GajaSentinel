import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channels = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function blendRgba(
  fg: [number, number, number],
  bg: [number, number, number],
  alpha: number,
): [number, number, number] {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ];
}

function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number],
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractRootToken(css: string, name: string): string {
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  if (!rootMatch) {
    throw new Error(":root block not found in app/globals.css");
  }
  const tokenMatch = rootMatch[1].match(
    new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`),
  );
  if (!tokenMatch) {
    throw new Error(`Token ${name} not found in :root`);
  }
  return tokenMatch[1];
}

describe("WCAG 2 AA color contrast (Issue #1)", () => {
  const rootDir = process.cwd();
  const globalsCss = fs.readFileSync(
    path.join(rootDir, "app/globals.css"),
    "utf8",
  );
  const landingTsx = fs.readFileSync(
    path.join(rootDir, "components/landing/landing-page.tsx"),
    "utf8",
  );
  const authShellTsx = fs.readFileSync(
    path.join(rootDir, "components/auth/auth-split-shell.tsx"),
    "utf8",
  );

  it("ensures all light-mode theme foreground/semantic tokens meet >= 4.5:1 on all light surfaces", () => {
    const surfaces = [
      "--background",
      "--sidebar",
      "--surface",
      "--surface-secondary",
      "--surface-recessed",
    ].map((t) => hexToRgb(extractRootToken(globalsCss, t)));

    const foregroundTokens = [
      "--foreground",
      "--text-secondary",
      "--text-muted",
      "--primary",
      "--success",
      "--warning",
      "--danger",
      "--info",
    ].map((t) => ({ name: t, rgb: hexToRgb(extractRootToken(globalsCss, t)) }));

    for (const fg of foregroundTokens) {
      for (const bg of surfaces) {
        expect(contrastRatio(fg.rgb, bg), `${fg.name}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  it("ensures landing-page tinted CRITICAL and HIGH scenario badges meet >= 4.5:1 over recessed surface", () => {
    const recessed = hexToRgb(extractRootToken(globalsCss, "--surface-recessed"));
    const danger = hexToRgb(extractRootToken(globalsCss, "--danger"));
    const warning = hexToRgb(extractRootToken(globalsCss, "--warning"));

    // CRITICAL pill uses bg-danger/10 text-danger on .gs-surface-recessed
    expect(contrastRatio(danger, blendRgba(danger, recessed, 0.1))).toBeGreaterThanOrEqual(
      4.5,
    );
    // HIGH pill uses bg-warning/15 text-warning on .gs-surface-recessed
    expect(
      contrastRatio(warning, blendRgba(warning, recessed, 0.15)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("ensures landing hero photo caption uses a bottom gradient with high-contrast white text", () => {
    expect(landingTsx).toContain("from-[#162118]/85 via-[#162118]/40 to-transparent");
    expect(landingTsx).toContain("text-white/90");
    expect(landingTsx).not.toContain("bg-[#162118]/90 bg-gradient-to-t");
  });

  it("ensures auth split shell secondary captions meet >= 4.5:1 instead of #737D75", () => {
    expect(authShellTsx).not.toContain("#737D75");
    const panelBg = hexToRgb("#EEF1EA");
    const cardBg = hexToRgb("#EFF2EC");
    const captionRgb = hexToRgb("#525D55");
    expect(contrastRatio(captionRgb, panelBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(captionRgb, cardBg)).toBeGreaterThanOrEqual(4.5);
  });
});
