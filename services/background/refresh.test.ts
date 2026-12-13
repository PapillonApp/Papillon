import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockState = {
  account: "student" as string | undefined,
  calls: [] as string[],
  failOn: undefined as string | undefined,
  period: { name: "T1", createdByAccount: "student" } as { name: string; createdByAccount: string } | undefined,
};

const step = (name: string) => async () => {
  mockState.calls.push(name);
  if (mockState.failOn === name) {
    throw new Error(`${name} failed`);
  }
  return [];
};

jest.mock("@/stores/account", () => ({ useAccountStore: { getState: () => ({ lastUsedAccount: mockState.account }) } }));
jest.mock("@/database/useHomework", () => ({ getWeekNumberFromDate: (date: Date) => (date.getDay() === 0 ? 51 : 50) }));
jest.mock("@/utils/grades/helper/period", () => ({ getCurrentPeriod: () => mockState.period }));
jest.mock("@/services/shared", () => ({
  initializeAccountManager: async () => ({
    getWeeklyTimetable: (week: number) => step(`timetable:${week}`)(),
    getGradesPeriods: step("periods"),
    getGradesForPeriod: step("grades"),
    getNews: step("news"),
  }),
}));

import { runBackgroundRefresh } from "./refresh";

beforeEach(() => {
  Object.assign(mockState, { account: "student", calls: [], failOn: undefined, period: { name: "T1", createdByAccount: "student" } });
  jest.useRealTimers();
});

describe("runBackgroundRefresh", () => {
  it("refreshes the timetable, grades and news", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 14, 6, 45), doNotFake: ["nextTick", "setImmediate"] });
    const result = await runBackgroundRefresh(() => false);
    expect(result.success).toBe(true);
    expect(mockState.calls).toEqual(["timetable:50", "periods", "grades", "news"]);
    expect(result.steps.map(step => step.name)).toEqual(["Connexion", "Emploi du temps, semaine 50", "Notes", "Actualités"]);
    expect(result.steps.every(step => step.ok && step.ms >= 0)).toBe(true);
  });

  it("fetches both weeks when tomorrow is in the next week", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 19, 18, 0), doNotFake: ["nextTick", "setImmediate"] });
    await runBackgroundRefresh(() => false);
    expect(mockState.calls.slice(0, 2)).toEqual(["timetable:50", "timetable:51"]);
  });

  it("does nothing without an account", async () => {
    mockState.account = "";
    await expect(runBackgroundRefresh(() => false)).resolves.toEqual({ success: false, stoppedBy: "noAccount", steps: [] });
    expect(mockState.calls).toEqual([]);
  });

  it("stops as soon as the time is up", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 14, 6, 45), doNotFake: ["nextTick", "setImmediate"] });
    let remaining = 2;
    const result = await runBackgroundRefresh(() => remaining-- <= 0);
    expect(result).toEqual(expect.objectContaining({ success: false, stoppedBy: "deadline" }));
    expect(mockState.calls).toEqual(["timetable:50"]);
  });

  it("skips grades when there is no current period", async () => {
    mockState.period = undefined;
    await runBackgroundRefresh(() => false);
    expect(mockState.calls).not.toContain("grades");
    expect(mockState.calls).toContain("news");
  });

  it("stops at a failing step and says which one", async () => {
    mockState.failOn = "periods";
    const result = await runBackgroundRefresh(() => false);
    expect(result.success).toBe(false);
    expect(result.stoppedBy).toBe("error");
    expect(result.steps.at(-1)).toEqual(expect.objectContaining({ name: "Notes", ok: false, error: expect.stringContaining("periods failed") }));
    expect(mockState.calls).not.toContain("news");
  });
});
