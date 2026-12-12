import { Grade } from "@/services/shared/grade";
import { describe, expect, it } from "@jest/globals";

import { getSubjectAverageByProperty } from "./helpers";
import PapillonSubjectAvg, { getSubjectAverage } from "./subject";
import PapillonWeightedAvg from "./weighted";

const grade = (
  value: number,
  options: Partial<Pick<Grade, "subjectId" | "coefficient" | "bonus" | "optional">> & {
    outOf?: number;
    disabled?: boolean;
    average?: number;
  } = {}
): Grade => ({
  id: `${Math.random()}`,
  subjectId: options.subjectId ?? "math",
  subjectName: options.subjectId ?? "math",
  description: "",
  coefficient: options.coefficient ?? 1,
  bonus: options.bonus,
  optional: options.optional,
  outOf: { value: options.outOf ?? 20 },
  studentScore: { value, disabled: options.disabled },
  averageScore: options.average === undefined ? undefined : { value: options.average },
  createdByAccount: "test",
});

describe("optional grades", () => {
  it("ignores optional grades that lower the average", () => {
    expect(getSubjectAverage([grade(10), grade(8, { optional: true }), grade(9, { optional: true })])).toBe(10);
  });

  it("keeps only the optional grades that raise the average", () => {
    expect(getSubjectAverage([grade(10), grade(14, { optional: true }), grade(11, { optional: true })])).toBe(12);
  });

  it("takes coefficients into account", () => {
    expect(getSubjectAverage([grade(10), grade(16, { optional: true, coefficient: 2 })])).toBe(14);
  });

  it("uses the best optional grade when there is nothing else", () => {
    expect(getSubjectAverage([grade(12, { optional: true }), grade(8, { optional: true })])).toBe(12);
  });

  it("applies to the weighted and subject overall averages", () => {
    const grades = [
      grade(10),
      grade(6, { optional: true }),
      grade(14, { subjectId: "french" }),
    ];
    expect(PapillonWeightedAvg(grades)).toBe(12);
    expect(PapillonSubjectAvg(grades)).toBe(12);
  });

  it("does not apply to the class average", () => {
    expect(getSubjectAverageByProperty([grade(0, { average: 10 }), grade(0, { optional: true, average: 8 })], "averageScore")).toBe(9);
  });
});

describe("bonus grades", () => {
  it("adds only the points above 10/20", () => {
    expect(getSubjectAverage([grade(12), grade(16), grade(17, { bonus: true })])).toBe(17.5);
    expect(getSubjectAverage([grade(12), grade(8, { bonus: true })])).toBe(12);
  });

  it("converts the bonus to /20", () => {
    expect(getSubjectAverage([grade(10), grade(32, { bonus: true, outOf: 40 })])).toBe(16);
  });

  it("does not make an average on its own", () => {
    expect(getSubjectAverage([grade(17, { bonus: true })])).toBe(-1);
  });
});

it("skips disabled grades", () => {
  expect(getSubjectAverage([grade(10), grade(2, { disabled: true })])).toBe(10);
});
