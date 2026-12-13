import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Loading from "@/app/loading";
import { InitialSplashGate } from "@/components/shared/initial-splash-gate";
import { SentinelLoader } from "@/components/shared/sentinel-loader";

describe("Page level-one heading (Issue #4: page-has-heading-one)", () => {
  it("renders a single <h1> during InitialSplashGate splash and root loading.tsx", () => {
    const splashHtml = renderToStaticMarkup(
      createElement(
        InitialSplashGate as ComponentType<{ durationMs?: number }>,
        { durationMs: 2000 },
        createElement("main", null, createElement("h1", null, "Landing")),
      ),
    );
    expect(splashHtml.match(/<h1[\s>]/g) ?? []).toHaveLength(1);
    expect(splashHtml).toContain("GAJASENTINEL");

    const loadingHtml = renderToStaticMarkup(createElement(Loading));
    expect(loadingHtml.match(/<h1[\s>]/g) ?? []).toHaveLength(1);
  });

  it("keeps <span> instead of <h1> when SentinelLoader renders inline (fullScreen={false})", () => {
    const inlineHtml = renderToStaticMarkup(
      createElement(SentinelLoader, { fullScreen: false }),
    );
    expect(inlineHtml.match(/<h1[\s>]/g) ?? []).toHaveLength(0);
  });
});
