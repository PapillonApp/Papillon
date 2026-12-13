import { Grade, GradeScore } from "@/services/shared/grade";

const DAY_MS = 24 * 60 * 60 * 1000;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

const startOfDay = (date: Date | number) => {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

export function daysUntil(date: Date | number, now: Date): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY_MS);
}

export function priorityScore(input: {
  importance: number;
  difficulty: number;
  daysLeft: number;
  done: boolean;
  evaluationCoefficient?: number;
  subjectFragility?: number;
}): number {
  if (input.done) {
    return 0;
  }

  const urgency = input.daysLeft < 0 ? 1 : clamp(1 - input.daysLeft / 14, 0, 1);
  const importance = clamp(input.importance / 3, 0, 1);
  const difficulty = clamp((input.difficulty - 1) / 4, 0, 1);
  const stakes = clamp((input.evaluationCoefficient ?? 0) / 4, 0, 1);
  const fragility = clamp(input.subjectFragility ?? 0, 0, 1);

  return Math.round(
    100 * (0.35 * urgency + 0.25 * importance + 0.15 * difficulty + 0.15 * stakes + 0.1 * fragility)
  );
}

const usable = (score?: GradeScore) =>
  score !== undefined && !score.disabled && !score.status && Number.isFinite(score.value);

export const on20 = (score: GradeScore | undefined, outOf: GradeScore | undefined): number | undefined => {
  if (!usable(score)) {
    return undefined;
  }
  const max = usable(outOf) && outOf!.value > 0 ? outOf!.value : 20;
  return (score!.value / max) * 20;
};

type Weighted = { value: number; coefficient: number };

const gradeValues = (grades: Grade[]): (Weighted & { grade: Grade })[] =>
  grades.flatMap(grade => {
    const value = on20(grade.studentScore, grade.outOf);
    if (value === undefined || grade.optional) {
      return [];
    }
    return [{ value, coefficient: grade.coefficient > 0 ? grade.coefficient : 1, grade }];
  });

export function weightedAverage(values: Weighted[]): number | undefined {
  const total = values.reduce((sum, item) => sum + item.coefficient, 0);
  if (total === 0) {
    return undefined;
  }
  return values.reduce((sum, item) => sum + item.value * item.coefficient, 0) / total;
}

export type SubjectStats = {
  average?: number;
  classAverage?: number;
  classGap?: number;
  trend: number;
  volatility: number;
  count: number;
  totalCoefficient: number;
  medianCoefficient: number;
  lastGradeAt?: number;
  fragility: number;
};

export function subjectStats(grades: Grade[]): SubjectStats {
  const values = gradeValues(grades).sort(
    (a, b) => (a.grade.givenAt?.getTime() ?? 0) - (b.grade.givenAt?.getTime() ?? 0)
  );
  const average = weightedAverage(values);
  const classValues = grades.flatMap(grade => {
    const value = on20(grade.averageScore, grade.outOf);
    return value === undefined ? [] : [{ value, coefficient: grade.coefficient > 0 ? grade.coefficient : 1 }];
  });
  const classAverage = weightedAverage(classValues);

  const recent = values.slice(-5).map(item => item.value);
  let trend = 0;
  if (recent.length >= 2) {
    const meanX = (recent.length - 1) / 2;
    const meanY = recent.reduce((a, b) => a + b, 0) / recent.length;
    const numerator = recent.reduce((sum, y, x) => sum + (x - meanX) * (y - meanY), 0);
    const denominator = recent.reduce((sum, _, x) => sum + (x - meanX) ** 2, 0);
    trend = denominator === 0 ? 0 : numerator / denominator;
  }

  const mean = values.length ? values.reduce((sum, item) => sum + item.value, 0) / values.length : 0;
  const volatility = values.length
    ? Math.sqrt(values.reduce((sum, item) => sum + (item.value - mean) ** 2, 0) / values.length)
    : 0;

  const coefficients = values.map(item => item.coefficient).sort((a, b) => a - b);
  const medianCoefficient = coefficients.length ? coefficients[Math.floor(coefficients.length / 2)] : 1;

  const fragility =
    average === undefined
      ? 0
      : clamp((12 - average) / 6, 0, 1) * 0.6 +
        clamp(-trend / 2, 0, 1) * 0.25 +
        clamp(((classAverage ?? average) - average) / 4, 0, 1) * 0.15;

  return {
    average: average === undefined ? undefined : round(average),
    classAverage: classAverage === undefined ? undefined : round(classAverage),
    classGap: average !== undefined && classAverage !== undefined ? round(average - classAverage) : undefined,
    trend: round(trend),
    volatility: round(volatility),
    count: values.length,
    totalCoefficient: values.reduce((sum, item) => sum + item.coefficient, 0),
    medianCoefficient,
    lastGradeAt: values.at(-1)?.grade.givenAt?.getTime(),
    fragility: round(fragility),
  };
}

export type GradeInsight = {
  value?: number;
  deltaOwn?: number;
  deltaClass?: number;
  position?: number;
  impact?: number;
  surprise: boolean;
};

export function gradeInsight(grade: Grade, subjectGrades: Grade[]): GradeInsight {
  const value = on20(grade.studentScore, grade.outOf);
  if (value === undefined) {
    return { surprise: false };
  }

  const others = gradeValues(subjectGrades.filter(other => other.id !== grade.id));
  const before = weightedAverage(others);
  const after = weightedAverage([...others, { value, coefficient: grade.coefficient > 0 ? grade.coefficient : 1 }]);
  const classValue = on20(grade.averageScore, grade.outOf);
  const min = on20(grade.minScore, grade.outOf);
  const max = on20(grade.maxScore, grade.outOf);

  const previous = others
    .filter(other => (other.grade.givenAt?.getTime() ?? 0) < (grade.givenAt?.getTime() ?? 0))
    .slice(-3)
    .map(other => other.value);
  const expected = previous.length ? previous.reduce((a, b) => a + b, 0) / previous.length : undefined;

  return {
    value: round(value),
    deltaOwn: before === undefined ? undefined : round(value - before),
    deltaClass: classValue === undefined ? undefined : round(value - classValue),
    position: min !== undefined && max !== undefined && max > min ? round((value - min) / (max - min)) : undefined,
    impact: before === undefined || after === undefined ? undefined : round(after - before),
    surprise: expected !== undefined && Math.abs(value - expected) >= 4,
  };
}

export function evaluationStakes(coefficient: number, stats: SubjectStats): { down: number; up: number } | undefined {
  if (stats.average === undefined || stats.totalCoefficient === 0) {
    return undefined;
  }
  const total = stats.totalCoefficient + coefficient;
  const low = (stats.average * stats.totalCoefficient) / total;
  const high = (stats.average * stats.totalCoefficient + 20 * coefficient) / total;
  return { down: round(low - stats.average), up: round(high - stats.average) };
}

export function dayLoad(input: { courseMinutes: number; evaluations: number; homeworkMinutes: number }): number {
  return Math.round(
    100 *
      clamp(
        (0.4 * input.courseMinutes) / 480 + (0.35 * input.evaluations) / 2 + (0.25 * input.homeworkMinutes) / 120,
        0,
        1
      )
  );
}
