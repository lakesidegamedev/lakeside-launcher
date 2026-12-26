import { describe, expect, it } from "vitest";
import { computeAchievementStats, filterAchievements } from "./achievements";

const SAMPLE = [
  { id: "goal-settle", name: "First Settlement", description: "Reach 300 residents.", earnedAt: "2026-12-26T05:00:00Z" },
  { id: "goal-water", name: "Clean Water", description: "Build a water tower.", earnedAt: null },
  { id: "metropolis-25k", name: "Metropolis", description: "Grow a city to 25,000.", earnedAt: null },
];

describe("achievements helpers", () => {
  it("computes completion stats and ring offsets", () => {
    const stats = computeAchievementStats(SAMPLE, 20);
    expect(stats.unlocked).toBe(1);
    expect(stats.total).toBe(3);
    expect(stats.percent).toBe(33);
    expect(stats.ringOffset).toBeGreaterThan(0);
    expect(stats.ringOffset).toBeLessThan(stats.ringCircumference);
    expect(computeAchievementStats([]).percent).toBe(0);
  });

  it("filters by status and search query with unlocked first", () => {
    expect(filterAchievements(SAMPLE, "unlocked", "").map((a) => a.id)).toEqual(["goal-settle"]);
    expect(filterAchievements(SAMPLE, "locked", "").map((a) => a.id)).toEqual(["goal-water", "metropolis-25k"]);
    expect(filterAchievements(SAMPLE, "all", "water").map((a) => a.id)).toEqual(["goal-water"]);
    expect(filterAchievements(SAMPLE, "all", "")[0]?.id).toBe("goal-settle");
  });
});
