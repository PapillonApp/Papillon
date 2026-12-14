import { create } from "zustand";

import type { SourceType } from "@/utils/magic/index/types";

export type MagicIndexPhase = "idle" | "collecting" | "analyzing" | "linking" | "done" | "error";

export type MagicIndexProgress = Record<SourceType, { done: number; total: number }>;

export type MagicRunReason = "first" | "enrich" | "sync" | "opening" | "foreground" | "manual";

export type MagicCollectStep = "timetable" | "homework" | "grades" | "news" | "messages" | "attendance";

const emptyProgress = (): MagicIndexProgress => ({
  homework: { done: 0, total: 0 },
  grade: { done: 0, total: 0 },
  news: { done: 0, total: 0 },
  message: { done: 0, total: 0 },
  absence: { done: 0, total: 0 },
  punishment: { done: 0, total: 0 },
  observation: { done: 0, total: 0 },
});

type MagicIndexState = {
  phase: MagicIndexPhase;
  engine: "model" | "rules";
  reason: MagicRunReason;
  startedAt?: number;
  analyzingSince?: number;
  collect?: { step: MagicCollectStep; done: number; total: number };
  progress: MagicIndexProgress;
  links: number;
  revision: number;
  lastRunAt?: number;
  error?: string;
  start: (engine: "model" | "rules", reason?: MagicRunReason) => void;
  setTotals: (totals: Partial<Record<SourceType, number>>) => void;
  advance: (type: SourceType, count: number) => void;
  setPhase: (phase: MagicIndexPhase, error?: string) => void;
  setCollect: (collect?: { step: MagicCollectStep; done: number; total: number }) => void;
  committed: (links?: number) => void;
};

export const useMagicIndexStore = create<MagicIndexState>(set => ({
  phase: "idle",
  engine: "rules",
  reason: "manual",
  progress: emptyProgress(),
  links: 0,
  revision: 0,
  start: (engine, reason = "manual") =>
    set({ phase: "collecting", engine, reason, progress: emptyProgress(), error: undefined, startedAt: Date.now(), analyzingSince: undefined, collect: undefined }),
  setTotals: totals =>
    set(state => {
      const progress = { ...state.progress };
      for (const [type, total] of Object.entries(totals) as [SourceType, number][]) {
        progress[type] = { done: 0, total };
      }
      return { progress, phase: "analyzing", analyzingSince: Date.now(), collect: undefined };
    }),
  advance: (type, count) =>
    set(state => ({
      progress: {
        ...state.progress,
        [type]: { ...state.progress[type], done: Math.min(state.progress[type].total, state.progress[type].done + count) },
      },
    })),
  setPhase: (phase, error) =>
    set(state => ({ phase, error, lastRunAt: phase === "done" ? Date.now() : state.lastRunAt })),
  setCollect: collect => set({ collect }),
  committed: links => set(state => ({ revision: state.revision + 1, links: links ?? state.links })),
}));
