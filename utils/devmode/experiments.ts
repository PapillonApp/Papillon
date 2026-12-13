import { useSyncExternalStore } from "react";
import { createMMKV } from "react-native-mmkv";

export type Experiment = "magic" | "backgroundRefresh";

const storage = createMMKV({ id: "papillon-experiments" });
const listeners = new Set<() => void>();

export const isExperimentEnabled = (experiment: Experiment): boolean => storage.getBoolean(experiment) === true;

export function setExperimentEnabled(experiment: Experiment, enabled: boolean): void {
  storage.set(experiment, enabled);
  listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useExperiment = (experiment: Experiment): boolean =>
  useSyncExternalStore(subscribe, () => isExperimentEnabled(experiment));
