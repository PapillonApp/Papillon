import { getWeekNumberFromDate } from "@/database/useHomework";
import { initializeAccountManager } from "@/services/shared";
import { useAccountStore } from "@/stores/account";
import { getCurrentPeriod } from "@/utils/grades/helper/period";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RefreshStep = { name: string; ms: number; ok: boolean; error?: string };

export type RefreshResult = {
  success: boolean;
  stoppedBy?: "noAccount" | "deadline" | "error";
  steps: RefreshStep[];
};

export async function runBackgroundRefresh(isExpired: () => boolean): Promise<RefreshResult> {
  const steps: RefreshStep[] = [];

  const timed = async (name: string, task: () => Promise<unknown>): Promise<boolean> => {
    const startedAt = Date.now();
    try {
      await task();
      steps.push({ name, ms: Date.now() - startedAt, ok: true });
      return true;
    } catch (error) {
      steps.push({ name, ms: Date.now() - startedAt, ok: false, error: String(error) });
      return false;
    }
  };

  if (!useAccountStore.getState().lastUsedAccount) {
    return { success: false, stoppedBy: "noAccount", steps };
  }
  if (isExpired()) {
    return { success: false, stoppedBy: "deadline", steps };
  }

  let manager: Awaited<ReturnType<typeof initializeAccountManager>> | undefined;
  if (!(await timed("Connexion", async () => (manager = await initializeAccountManager())))) {
    return { success: false, stoppedBy: "error", steps };
  }

  const today = new Date();
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const weeks = [...new Map([today, tomorrow].map(date => [getWeekNumberFromDate(date), date]))];

  const plan: [string, () => Promise<unknown>][] = [
    ...weeks.map(([week, date]): [string, () => Promise<unknown>] => [`Emploi du temps, semaine ${week}`, () => manager!.getWeeklyTimetable(week, date)]),
    [
      "Notes",
      async () => {
        const period = getCurrentPeriod(await manager!.getGradesPeriods());
        if (period) {
          await manager!.getGradesForPeriod(period, period.createdByAccount);
        }
      },
    ],
    ["Actualités", () => manager!.getNews()],
  ];

  for (const [name, task] of plan) {
    if (isExpired()) {
      return { success: false, stoppedBy: "deadline", steps };
    }
    if (!(await timed(name, task))) {
      return { success: false, stoppedBy: "error", steps };
    }
  }
  return { success: true, steps };
}
