import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  formatBandwidthLimit,
  normalizePreferences,
  toggleFavorite,
} from "./preferences";

describe("launcher preferences helpers", () => {
  it("normalizes unknown themes, negative caps, and duplicate favorites", () => {
    const prefs = normalizePreferences({
      theme: "neon" as never,
      bandwidthLimitBps: -50,
      favorites: ["urban-sprawl", "urban-sprawl", ""],
      launchArgs: { "urban-sprawl": "  --fps 120 ", ahd: "   " },
    });
    expect(prefs.theme).toBe("midnight");
    expect(prefs.bandwidthLimitBps).toBe(0);
    expect(prefs.favorites).toEqual(["urban-sprawl"]);
    expect(prefs.launchArgs).toEqual({ "urban-sprawl": "--fps 120" });
  });

  it("toggles favorites cleanly and formats bandwidth limits", () => {
    const added = toggleFavorite(DEFAULT_PREFERENCES, "urban-sprawl");
    expect(added.favorites).toEqual(["urban-sprawl"]);
    expect(toggleFavorite(added, "urban-sprawl").favorites).toEqual([]);
    expect(formatBandwidthLimit(0)).toBe("Unlimited");
    expect(formatBandwidthLimit(10 * 1024 * 1024)).toBe("10 MB/s");
  });
});
