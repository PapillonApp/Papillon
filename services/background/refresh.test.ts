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
    await expect(runBackgroundRefresh(() => false)).resolves.toBe(true);
    expect(mockState.calls).toEqual(["timetable:50", "periods", "grades", "news"]);
  });

  it("fetches both weeks when tomorrow is in the next week", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 19, 18, 0), doNotFake: ["nextTick", "setImmediate"] });
    await runBackgroundRefresh(() => false);
    expect(mockState.calls.slice(0, 2)).toEqual(["timetable:50", "timetable:51"]);
  });

  it("does nothing without an account", async () => {
    mockState.account = "";
    await expect(runBackgroundRefresh(() => false)).resolves.toBe(false);
    expect(mockState.calls).toEqual([]);
  });

  it("stops as soon as the time is up", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 14, 6, 45), doNotFake: ["nextTick", "setImmediate"] });
    let remaining = 2;
    await expect(runBackgroundRefresh(() => remaining-- <= 0)).resolves.toBe(false);
    expect(mockState.calls).toEqual(["timetable:50"]);
  });

  it("skips grades when there is no current period", async () => {
    mockState.period = undefined;
    await runBackgroundRefresh(() => false);
    expect(mockState.calls).not.toContain("grades");
    expect(mockState.calls).toContain("news");
  });

  it("lets a failing step reject so the task is reported as failed", async () => {
    mockState.failOn = "periods";
    await expect(runBackgroundRefresh(() => false)).rejects.toThrow("periods failed");
    expect(mockState.calls).not.toContain("news");
  });
});
