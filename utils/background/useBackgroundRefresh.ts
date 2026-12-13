import * as PapillonKit from "@getpapillon/papillonkit";
import { useEffect } from "react";

import { runBackgroundRefresh } from "@/services/background/refresh";
import { log, warn } from "@/utils/logger/logger";

const LOGIN_MARGIN_MS = 10_000;

const useListener = () => {
  useEffect(() => {
    const expired = new Set<string>();

    const refresh = PapillonKit.backgroundRefresh.addRefreshListener(({ id, deadline }) => {
      const startedAt = Date.now();
      const isExpired = () => expired.has(id) || Date.now() >= deadline - LOGIN_MARGIN_MS;

      runBackgroundRefresh(isExpired)
        .catch(error => {
          warn(`Background refresh failed: ${error}`);
          return false;
        })
        .then(success => {
          log(`Background refresh ${success ? "done" : "stopped"} in ${Date.now() - startedAt} ms`);
          return PapillonKit.backgroundRefresh.complete(id, success);
        })
        .catch(error => warn(`Background refresh could not complete: ${error}`));
    });

    const expiration = PapillonKit.backgroundRefresh.addExpirationListener(({ id }) => {
      expired.add(id);
    });

    return () => {
      refresh.remove();
      expiration.remove();
    };
  }, []);
};

export const useBackgroundRefresh = PapillonKit.features.backgroundRefresh ? useListener : () => {};
