import { describe, expect, it, jest } from "@jest/globals";

jest.mock("@/utils/logger/logger", () => ({ warn: jest.fn() }));
jest.mock("../DatabaseProvider", () => ({}));

import { getDateRangeOfWeek, getWeekNumberFromDate } from "../useHomework";

describe("getWeekNumberFromDate", () => {
  it.each([2024, 2025, 2026, 2027, 2028, 2029, 2030])("matches getDateRangeOfWeek every day of %i", year => {
    for (let date = new Date(year, 0, 1, 12); date.getFullYear() === year; date.setDate(date.getDate() + 1)) {
      const { start, end } = getDateRangeOfWeek(getWeekNumberFromDate(date), year);
      expect(date >= start && date <= end).toBe(true);
    }
  });

  it("keeps Sunday in its own week", () => {
    expect(getWeekNumberFromDate(new Date(2026, 11, 13))).toBe(getWeekNumberFromDate(new Date(2026, 11, 7)));
  });
});
