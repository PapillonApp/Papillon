import { t } from "i18next";

import type { MagicCollectStep, MagicIndexPhase } from "@/stores/magicIndex";
import type { MagicProgress } from "@/utils/magic/progress";

export type MagicCollect = { step: MagicCollectStep; done: number; total: number };

export const collectCount = (collect?: MagicCollect) =>
  collect ? t("Magic_Status_Collect_Count", { done: collect.done + 1, total: collect.total }) : undefined;

export function statusTitle(phase: MagicIndexPhase, progress: MagicProgress, collect?: MagicCollect): string {
  switch (phase) {
    case "collecting":
      return collect ? t(`Magic_Status_Collect_${collect.step}`) : t("Magic_Status_Collecting");
    case "analyzing":
      return progress.current
        ? t("Magic_Status_Analyzing", { what: t(`Magic_Status_Type_${progress.current}`) })
        : t("Magic_Status_Linking");
    case "linking":
      return t("Magic_Status_Linking");
    case "error":
      return t("Magic_Status_Error");
    case "done":
      return t("Magic_Status_Done");
    default:
      return t("Magic_Status_Idle");
  }
}

export function remainingText(phase: MagicIndexPhase, progress: MagicProgress): string | undefined {
  if (phase === "linking" || (phase === "analyzing" && progress.remainingMs !== undefined && progress.remainingMs < 45_000)) {
    return t("Magic_Status_Remaining_Soon");
  }
  if (phase !== "analyzing" && phase !== "collecting") {
    return undefined;
  }
  if (progress.remainingMs === undefined) {
    return t("Magic_Status_Remaining_Unknown");
  }
  return t("Magic_Status_Remaining", { count: Math.max(1, Math.round(progress.remainingMs / 60_000)) });
}
