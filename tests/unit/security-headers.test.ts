import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("HTTP security headers (Issue #2: X-Frame-Options & Issue #5: Content-Security-Policy)", () => {
  it("configures X-Frame-Options: DENY on all routes via next.config.ts headers()", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const rules = await nextConfig.headers!();
    const globalRule = rules.find((rule) => rule.source === "/:path*");
    expect(globalRule).toBeDefined();

    const xFrameHeader = globalRule!.headers.find(
      (header) => header.key.toLowerCase() === "x-frame-options",
    );
    expect(xFrameHeader).toEqual({
      key: "X-Frame-Options",
      value: "DENY",
    });
  });

  it("configures Content-Security-Policy allowing app assets, OSM tiles, blob media, and Realtime WSS while hardening framing and objects", async () => {
    const rules = await nextConfig.headers!();
    const globalRule = rules.find((rule) => rule.source === "/:path*");
    expect(globalRule).toBeDefined();

    const cspHeader = globalRule!.headers.find(
      (header) => header.key.toLowerCase() === "content-security-policy",
    );
    expect(cspHeader).toBeDefined();
    expect(cspHeader!.value).toContain("default-src 'self'");
    expect(cspHeader!.value).toContain("frame-ancestors 'none'");
    expect(cspHeader!.value).toContain("object-src 'none'");
    expect(cspHeader!.value).toContain("base-uri 'self'");
    expect(cspHeader!.value).toContain("form-action 'self'");
    expect(cspHeader!.value).toContain("https://*.tile.openstreetmap.org");
    expect(cspHeader!.value).toContain("media-src 'self' blob: data:");
    expect(cspHeader!.value).toContain("connect-src 'self' https: wss:");
  });

  it("configures X-Content-Type-Options, Permissions-Policy (preserving self sensor access), and Referrer-Policy", async () => {
    const rules = await nextConfig.headers!();
    const globalRule = rules.find((rule) => rule.source === "/:path*");
    expect(globalRule).toBeDefined();

    const byKey = new Map(
      globalRule!.headers.map((h) => [h.key.toLowerCase(), h.value]),
    );

    expect(byKey.get("x-content-type-options")).toBe("nosniff");
    expect(byKey.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(byKey.get("permissions-policy")).toBe(
      "geolocation=(self), microphone=(self), camera=(self)",
    );
  });
});
