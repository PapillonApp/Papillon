import { createMMKV } from "react-native-mmkv";

import type { RefreshStep } from "@/services/background/refresh";

export type RefreshOutcome = "done" | "stopped" | "failed" | "skipped" | "disabled" | "expired" | "running";

export type RefreshRecord = {
  id: string;
  trigger: "ios" | "manual";
  startedAt: number;
  deadline: number;
  finishedAt?: number;
  outcome: RefreshOutcome;
  detail?: string;
  steps: RefreshStep[];
};

const MAX_RECORDS = 30;
const KEY = "records";

const storage = createMMKV({ id: "background-refresh-history" });
const listeners = new Set<() => void>();
let cache: RefreshRecord[] | undefined;

const changed = () => {
  cache = undefined;
  listeners.forEach(listener => listener());
};

export function getRefreshHistory(): RefreshRecord[] {
  if (cache) {
    return cache;
  }
  try {
    cache = JSON.parse(storage.getString(KEY) ?? "[]") as RefreshRecord[];
  } catch {
    cache = [];
  }
  return cache;
}

export function saveRefreshRecord(record: RefreshRecord): void {
  const records = [record, ...getRefreshHistory().filter(item => item.id !== record.id)].slice(0, MAX_RECORDS);
  storage.set(KEY, JSON.stringify(records));
  changed();
}

export function updateRefreshRecord(id: string, patch: Partial<RefreshRecord>): void {
  const current = getRefreshHistory().find(item => item.id === id);
  if (current) {
    saveRefreshRecord({ ...current, ...patch });
  }
}

export function clearRefreshHistory(): void {
  storage.remove(KEY);
  changed();
}

export function subscribeRefreshHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
