import { describe, expect, it } from "vitest";
import {
  activeDownloads,
  dueAutoUpdates,
  applyProgress,
  moveDownloadUp,
  newDownload,
  nextToStart,
  pauseDownloadState,
  resumeDownloadState,
  SPARKLINE_SAMPLES,
} from "./downloads";

describe("download queue helpers", () => {
  it("tracks rolling speed history bounded to SPARKLINE_SAMPLES", () => {
    let item = newDownload("ahd", "A House Divided", "update", "2.11.0");
    item = applyProgress(item, 0, 100_000, 0);
    for (let i = 1; i <= SPARKLINE_SAMPLES + 10; i += 1) {
      item = applyProgress(item, i * 2_000, 100_000, i * 500);
    }
    expect(item.speedHistory?.length).toBe(SPARKLINE_SAMPLES);
    expect(item.speed).toBeGreaterThan(0);
  });

  it("supports pausing, resuming, and keeping paused items visible as active", () => {
    const running = { ...newDownload("ahd", "AHD", "update", "2.0.0"), status: "running" as const, speed: 500 };
    const paused = pauseDownloadState([running], "ahd");
    expect(paused[0]?.status).toBe("paused");
    expect(paused[0]?.speed).toBeNull();
    expect(activeDownloads(paused)).toHaveLength(1);
    expect(nextToStart(paused)).toBeNull();

    const resumed = resumeDownloadState(paused, "ahd");
    expect(resumed[0]?.status).toBe("queued");
    expect(nextToStart(resumed)).toBe("ahd");
  });

  it("reorders queued items without disturbing running downloads", () => {
    const queue = [
      { ...newDownload("ahd", "AHD", "update", "1.0.0"), status: "running" as const },
      newDownload("cw", "CW", "install", "1.9.0"),
      newDownload("us", "Urban Sprawl", "install", "1.6.0"),
    ];
    const reordered = moveDownloadUp(queue, "us");
    expect(reordered.map((i) => i.id)).toEqual(["ahd", "us", "cw"]);
    expect(moveDownloadUp(reordered, "ahd").map((i) => i.id)).toEqual(["ahd", "us", "cw"]);
  });
});

describe("automatic updates", () => {
  const andy = { id: "andy", autoUpdate: true };
  const game = { id: "game" };
  it("takes only programs that ask for it, and each version once", () => {
    const newer = () => "3.4.0";
    expect(dueAutoUpdates([andy, game], newer, new Set())).toEqual([{ product: andy, version: "3.4.0" }]);
    expect(dueAutoUpdates([andy], newer, new Set(["andy 3.4.0"]))).toEqual([]);
    expect(dueAutoUpdates([andy], () => null, new Set())).toEqual([]);
  });
});
