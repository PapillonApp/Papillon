import { describe, expect, it } from "@jest/globals";

import type { MagicIndexProgress } from "@/stores/magicIndex";

import { isMagicWorking, magicProgress } from "./progress";

const progress = (values: Partial<MagicIndexProgress>): MagicIndexProgress => ({
  homework: { done: 0, total: 0 },
  grade: { done: 0, total: 0 },
  news: { done: 0, total: 0 },
  message: { done: 0, total: 0 },
  absence: { done: 0, total: 0 },
  punishment: { done: 0, total: 0 },
  observation: { done: 0, total: 0 },
  ...values,
});

describe("magicProgress", () => {
  it("knows nothing while collecting", () => {
    const result = magicProgress({ phase: "collecting", progress: progress({}) });
    expect(result.ratio).toBe(0);
    expect(result.remainingMs).toBeUndefined();
  });

  it("names the type being analysed and estimates the time left from the pace so far", () => {
    const result = magicProgress(
      { phase: "analyzing", progress: progress({ homework: { done: 10, total: 10 }, grade: { done: 2, total: 10 } }), analyzingSince: 0 },
      60_000
    );
    expect(result.current).toBe("grade");
    expect(result.done).toBe(12);
    expect(result.total).toBe(20);
    expect(result.remainingMs).toBe(40_000);
    expect(result.ratio).toBeGreaterThan(0.5);
    expect(result.ratio).toBeLessThan(0.6);
  });

  it("does not guess before the first item is done", () => {
    expect(magicProgress({ phase: "analyzing", progress: progress({ news: { done: 0, total: 4 } }), analyzingSince: 0 }, 5000).remainingMs).toBeUndefined();
  });

  it("is nearly full while linking and full when done", () => {
    expect(magicProgress({ phase: "linking", progress: progress({}) }).ratio).toBeGreaterThan(0.9);
    expect(magicProgress({ phase: "done", progress: progress({}) }).ratio).toBe(1);
  });

  it("treats only collecting, analysing and linking as work in progress", () => {
    expect(["idle", "collecting", "analyzing", "linking", "done", "error"].filter(phase => isMagicWorking(phase as never))).toEqual([
      "collecting",
      "analyzing",
      "linking",
    ]);
  });
});
