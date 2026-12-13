import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEVICE_PREFERENCES,
  getServerDevicePreferencesSnapshot,
  resetDevicePreferences,
  updateDevicePreferences,
} from "@/lib/preferences/device-preferences";

describe("device-preferences", () => {
  it("returns deterministic server snapshot defaults", () => {
    expect(getServerDevicePreferencesSnapshot()).toEqual(
      DEFAULT_DEVICE_PREFERENCES,
    );
  });

  it("updates non-sensitive locale and accessibility flags and resets cleanly", () => {
    const updated = updateDevicePreferences({
      locale: "or",
      reducedMotion: true,
      strongFocusRing: true,
    });
    expect(updated).toEqual({
      locale: "or",
      reducedMotion: true,
      strongFocusRing: true,
    });

    const reset = resetDevicePreferences();
    expect(reset).toEqual(DEFAULT_DEVICE_PREFERENCES);
  });
});
