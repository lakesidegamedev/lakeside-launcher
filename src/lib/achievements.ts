import type { Achievement } from "./tauri";

export type AchievementFilter = "all" | "unlocked" | "locked";

export interface AchievementStats {
  unlocked: number;
  total: number;
  percent: number;
  ringCircumference: number;
  ringOffset: number;
}

export function computeAchievementStats(
  achievements: readonly Achievement[],
  radius = 20,
): AchievementStats {
  const total = achievements.length;
  const unlocked = achievements.filter((entry) => Boolean(entry.earnedAt)).length;
  const percent = total > 0 ? Math.round((unlocked / total) * 100) : 0;
  const ringCircumference = 2 * Math.PI * radius;
  const ringOffset = ringCircumference * (1 - percent / 100);
  return { unlocked, total, percent, ringCircumference, ringOffset };
}

export function filterAchievements(
  achievements: readonly Achievement[],
  filter: AchievementFilter,
  query: string,
): Achievement[] {
  const q = query.trim().toLowerCase();
  return achievements
    .filter((entry) => {
      if (filter === "unlocked" && !entry.earnedAt) return false;
      if (filter === "locked" && entry.earnedAt) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.id.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => Number(Boolean(b.earnedAt)) - Number(Boolean(a.earnedAt)));
}
