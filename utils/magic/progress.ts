import type { MagicIndexPhase, MagicIndexProgress } from "@/stores/magicIndex";

import { ORDER } from "./index/diff";
import type { SourceType } from "./index/types";

export type MagicProgressState = {
  phase: MagicIndexPhase;
  progress: MagicIndexProgress;
  analyzingSince?: number;
};

export type MagicProgress = {
  done: number;
  total: number;
  ratio: number;
  current?: SourceType;
  remainingMs?: number;
};

const LINKING_SHARE = 0.08;

export const isMagicWorking = (phase: MagicIndexPhase) =>
  phase === "collecting" || phase === "analyzing" || phase === "linking";

export function magicProgress(state: MagicProgressState, now = Date.now()): MagicProgress {
  const values = ORDER.map(type => ({ type, ...state.progress[type] }));
  const total = values.reduce((sum, value) => sum + value.total, 0);
  const done = values.reduce((sum, value) => sum + value.done, 0);
  const current = values.find(value => value.done < value.total)?.type;

  if (state.phase === "done") {
    return { done, total, ratio: 1 };
  }
  if (state.phase !== "analyzing" && state.phase !== "linking") {
    return { done, total, ratio: 0, current };
  }
  if (state.phase === "linking" || total === 0) {
    return { done, total, ratio: 1 - LINKING_SHARE / 2 };
  }

  const ratio = (done / total) * (1 - LINKING_SHARE);
  const elapsed = state.analyzingSince !== undefined ? now - state.analyzingSince : 0;
  const remainingMs = done > 0 && elapsed > 0 ? (elapsed / done) * (total - done) : undefined;
  return { done, total, ratio, current, remainingMs };
}
