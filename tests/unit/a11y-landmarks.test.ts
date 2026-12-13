import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Loading from "@/app/loading";
import { InitialSplashGate } from "@/components/shared/initial-splash-gate";

describe("Document main landmark (Issue #3: landmark-one-main)", () => {
  it("renders a single <main> landmark during InitialSplashGate initial splash", () => {
    const html = renderToStaticMarkup(
      createElement(
        InitialSplashGate as ComponentType<{ durationMs?: number }>,
        { durationMs: 2000 },
        createElement("main", null, "Landing content"),
      ),
    );
    const mainMatches = html.match(/<main[\s>]/g) ?? [];
    expect(mainMatches).toHaveLength(1);
  });

  it("renders a single <main> landmark in root app/loading.tsx", () => {
    const html = renderToStaticMarkup(createElement(Loading));
    const mainMatches = html.match(/<main[\s>]/g) ?? [];
    expect(mainMatches).toHaveLength(1);
  });
});
