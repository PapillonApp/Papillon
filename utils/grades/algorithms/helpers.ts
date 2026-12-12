import { Grade } from "@/services/shared/grade";

export type ScoreProperty = "studentScore" | "averageScore" | "minScore" | "maxScore";

export const getSubjectAverageByProperty = (
  subject: Grade[],
  property: ScoreProperty = "studentScore"
): number => {
  let calcGradesSum = 0;
  let calcOutOfSum = 0;
  const optionalGrades: { points: number; outOf: number }[] = [];

  for (let i = 0; i < subject.length; i++) {
    const grade = subject[i];
    const targetScore = grade[property];

    // Skip invalid grades
    if (
      !targetScore ||
      targetScore.disabled ||
      targetScore.value === null ||
      targetScore.value < 0 ||
      grade.coefficient === 0 ||
      typeof targetScore.value !== "number" ||
      !grade.outOf?.value
    ) {
      continue;
    }

    const coefficient = grade.coefficient || 1;
    const outOfValue = grade.outOf.value;
    const gradeValue = targetScore.value;

    let points = gradeValue * coefficient;
    let outOf = outOfValue * coefficient;

    // Normalize grades to /20 scale
    if (gradeValue > 20 || (coefficient < 1 && outOfValue - 20 >= -5) || outOfValue > 20) {
      points = (gradeValue / outOfValue) * 20 * coefficient;
      outOf = 20 * coefficient;
    }

    // Handle bonus grades (only for student scores)
    if (property === "studentScore" && grade.bonus) {
      calcGradesSum += Math.max(0, points - outOf / 2);
      continue;
    }

    // Handle optional grades (only for student scores)
    if (property === "studentScore" && grade.optional) {
      optionalGrades.push({ points, outOf });
      continue;
    }

    calcGradesSum += points;
    calcOutOfSum += outOf;
  }

  // Only keep optional grades that improve the average
  optionalGrades.sort((a, b) => b.points / b.outOf - a.points / a.outOf);
  for (const { points, outOf } of optionalGrades) {
    if (calcOutOfSum > 0 && points / outOf <= calcGradesSum / calcOutOfSum) {
      break;
    }
    calcGradesSum += points;
    calcOutOfSum += outOf;
  }

  if (calcOutOfSum > 0) {
    const result = Math.min((calcGradesSum / calcOutOfSum) * 20, 20);
    return isNaN(result) ? -1 : result;
  }

  return -1;
};

export const PapillonSubjectAvgByProperty = (
  grades: Grade[],
  property: ScoreProperty = "studentScore"
): number => {
  if (!grades?.length) {
    return 0;
  }

  const groupedBySubject: Record<string, Grade[]> = {};
  let countedSubjects = 0;
  let totalAverage = 0;

  // Group grades by subject
  for (let i = 0; i < grades.length; i++) {
    const grade = grades[i];
    const key = grade.subjectId;
    if (!groupedBySubject[key]) {
      groupedBySubject[key] = [];
    }
    groupedBySubject[key].push(grade);
  }

  const subjects = Object.values(groupedBySubject);

  // Calculate average for each subject
  for (let i = 0; i < subjects.length; i++) {
    const nAvg = getSubjectAverageByProperty(subjects[i], property);
    if (nAvg !== -1) {
      countedSubjects++;
      totalAverage += nAvg;
    }
  }

  return countedSubjects > 0 ? totalAverage / countedSubjects : 0;
};
