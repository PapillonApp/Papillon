import { getWeekNumberFromDate } from "@/database/useHomework";
import { initializeAccountManager } from "@/services/shared";
import { useAccountStore } from "@/stores/account";
import { getCurrentPeriod } from "@/utils/grades/helper/period";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function runBackgroundRefresh(isExpired: () => boolean): Promise<boolean> {
  if (!useAccountStore.getState().lastUsedAccount || isExpired()) {
    return false;
  }

  const manager = await initializeAccountManager();
  const today = new Date();
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const weeks = [...new Map([today, tomorrow].map(date => [getWeekNumberFromDate(date), date]))];

  const steps: (() => Promise<unknown>)[] = [
    ...weeks.map(([week, date]) => () => manager.getWeeklyTimetable(week, date)),
    async () => {
      const period = getCurrentPeriod(await manager.getGradesPeriods());
      if (period) {
        await manager.getGradesForPeriod(period, period.createdByAccount);
      }
    },
    () => manager.getNews(),
  ];

  for (const step of steps) {
    if (isExpired()) {
      return false;
    }
    await step();
  }
  return true;
}
