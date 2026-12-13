import { createMMKV } from "react-native-mmkv";

import type { MagicCollectStep, MagicRunReason } from "@/stores/magicIndex";

import type { SourceType } from "./types";

const storage = createMMKV({ id: "magic-index-telemetry" });
const MAX_RUNS = 25;
const MAX_CALLS = 40;

export type MagicFlags = {
  forceRules: boolean;
  skipEmbeddings: boolean;
  skipArbitration: boolean;
  recordPrompts: boolean;
};

const DEFAULT_FLAGS: MagicFlags = {
  forceRules: false,
  skipEmbeddings: false,
  skipArbitration: false,
  recordPrompts: false,
};

export function getMagicFlags(): MagicFlags {
  try {
    return { ...DEFAULT_FLAGS, ...JSON.parse(storage.getString("flags") ?? "{}") };
  } catch {
    return DEFAULT_FLAGS;
  }
}

export function setMagicFlag<K extends keyof MagicFlags>(flag: K, value: MagicFlags[K]): MagicFlags {
  const next = { ...getMagicFlags(), [flag]: value };
  storage.set("flags", JSON.stringify(next));
  return next;
}

export type ModelCall = {
  at: number;
  kind: SourceType | "arbitration";
  items: number;
  promptChars: number;
  durationMs: number;
  ok: boolean;
  returned?: number;
  error?: string;
  prompt?: string;
  response?: string;
};

export type RunReport = {
  id: string;
  startedAt: number;
  reason?: MagicRunReason;
  backfill?: { step: MagicCollectStep; label: string; ms: number; ok: boolean; error?: string }[];
  finishedAt?: number;
  durationMs?: number;
  refresh?: string;
  engine: "model" | "rules";
  outcome: "done" | "cancelled" | "error";
  error?: string;
  phases: Record<string, number>;
  items: { collected: number; stale: number; removed: number; byType: Partial<Record<SourceType, { stale: number; model: number; rules: number }>> };
  model: { calls: number; failures: number; totalMs: number; maxMs: number; promptChars: number };
  arbitrations: { asked: number; cached: number; ambiguous: number };
  vectors: { computed: number; stored: number; dimension: number | null; durationMs: number; available: boolean };
  graph: { entities: number; links: number; byRelation: Record<string, number>; byKind: Record<string, number> };
  flags: MagicFlags;
};

let calls: ModelCall[] = [];

export function recordCall(call: ModelCall): void {
  calls = [call, ...calls].slice(0, MAX_CALLS);
}

export const getModelCalls = (): ModelCall[] => calls;

export function clearModelCalls(): void {
  calls = [];
}

export function saveRunReport(report: RunReport): void {
  storage.set("runs", JSON.stringify([report, ...getRunReports()].slice(0, MAX_RUNS)));
}

export function getRunReports(): RunReport[] {
  try {
    return JSON.parse(storage.getString("runs") ?? "[]") as RunReport[];
  } catch {
    return [];
  }
}

export function clearRunReports(): void {
  storage.remove("runs");
}
