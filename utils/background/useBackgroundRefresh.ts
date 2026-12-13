import * as PapillonKit from "@getpapillon/papillonkit";
import { useEffect } from "react";
import { Platform } from "react-native";

import { RefreshResult, runBackgroundRefresh } from "@/services/background/refresh";
import { isExperimentEnabled, useExperiment } from "@/utils/devmode/experiments";
import { log, warn } from "@/utils/logger/logger";

import { getRefreshHistory, RefreshRecord, saveRefreshRecord, updateRefreshRecord } from "./history";

const LOGIN_MARGIN_MS = 10_000;

export type NativeRefreshStatus = {
  enabled?: boolean;
  registered?: boolean;
  nextDate?: string | null;
  lastStartedAt?: string | null;
  lastFinishedAt?: string | null;
  lastSuccess?: boolean | null;
  lastEndReason?: string | null;
};

type NativeSwitch = {
  setEnabled?: (enabled: boolean) => Promise<void>;
  status?: () => NativeRefreshStatus | Promise<NativeRefreshStatus>;
};

export const backgroundRefreshSupported = Platform.OS === "ios" && PapillonKit.features?.backgroundRefresh === true;

const nativeSwitch = (): NativeSwitch | undefined =>
  (PapillonKit as unknown as { backgroundRefresh?: NativeSwitch }).backgroundRefresh;

export const nativeSwitchAvailable = () => typeof nativeSwitch()?.setEnabled === "function";

export async function readNativeRefreshStatus(): Promise<NativeRefreshStatus | undefined> {
  const status = nativeSwitch()?.status;
  return typeof status === "function" ? await status() : undefined;
}

export function applyBackgroundRefreshSwitch(enabled: boolean): void {
  nativeSwitch()
    ?.setEnabled?.(enabled)
    .catch(error => warn(`Background refresh switch failed: ${error}`));
}

const outcomeOf = (result: RefreshResult): Pick<RefreshRecord, "outcome" | "detail"> => {
  if (result.success) {
    return { outcome: "done" };
  }
  switch (result.stoppedBy) {
    case "noAccount":
      return { outcome: "skipped", detail: "Aucun compte connecté" };
    case "deadline":
      return { outcome: "stopped", detail: "Plus assez de temps avant la limite fixée par iOS" };
    default:
      return { outcome: "failed", detail: result.steps.at(-1)?.error };
  }
};

export async function performBackgroundRefresh(
  id: string,
  trigger: RefreshRecord["trigger"],
  deadline: number,
  isExpired: () => boolean
): Promise<boolean> {
  const startedAt = Date.now();
  saveRefreshRecord({ id, trigger, startedAt, deadline, outcome: "running", steps: [] });
  let result: RefreshResult;
  try {
    result = await runBackgroundRefresh(isExpired);
  } catch (error) {
    result = { success: false, stoppedBy: "error", steps: [{ name: "Rafraîchissement", ms: Date.now() - startedAt, ok: false, error: String(error) }] };
  }
  const current = getRefreshHistory().find(record => record.id === id);
  updateRefreshRecord(id, {
    finishedAt: Date.now(),
    steps: result.steps,
    ...(current?.outcome === "expired" ? {} : outcomeOf(result)),
  });
  log(`Background refresh ${result.success ? "done" : `stopped (${result.stoppedBy})`} in ${Date.now() - startedAt} ms`);
  return result.success;
}

const useListener = () => {
  const enabled = useExperiment("backgroundRefresh");

  useEffect(() => {
    applyBackgroundRefreshSwitch(enabled);
  }, [enabled]);

  useEffect(() => {
    const expired = new Set<string>();

    const refresh = PapillonKit.backgroundRefresh.addRefreshListener(({ id, deadline }) => {
      if (!isExperimentEnabled("backgroundRefresh")) {
        saveRefreshRecord({
          id,
          trigger: "ios",
          startedAt: Date.now(),
          deadline,
          finishedAt: Date.now(),
          outcome: "disabled",
          detail: "Désactivé dans le mode développeur",
          steps: [],
        });
        PapillonKit.backgroundRefresh.complete(id, false).catch(error => warn(`Background refresh could not complete: ${error}`));
        return;
      }

      const isExpired = () => expired.has(id) || Date.now() >= deadline - LOGIN_MARGIN_MS;
      performBackgroundRefresh(id, "ios", deadline, isExpired)
        .then(success => PapillonKit.backgroundRefresh.complete(id, success))
        .catch(error => warn(`Background refresh could not complete: ${error}`));
    });

    const expiration = PapillonKit.backgroundRefresh.addExpirationListener(({ id }) => {
      expired.add(id);
      const record = getRefreshHistory().find(item => item.id === id);
      if (record?.outcome === "running") {
        updateRefreshRecord(id, { outcome: "expired", finishedAt: Date.now(), detail: "iOS a repris la main avant la fin" });
      }
    });

    return () => {
      refresh.remove();
      expiration.remove();
    };
  }, []);
};

export const useBackgroundRefresh = backgroundRefreshSupported ? useListener : () => {};
