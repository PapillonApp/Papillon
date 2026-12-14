import { Grade } from "@/services/shared/grade";
import { getSubjectAverageByProperty, ScoreProperty } from "./helpers";

export const getSubjectAverage = (subject: Grade[], key: ScoreProperty = "studentScore"): number =>
  getSubjectAverageByProperty(subject, key);

const PapillonSubjectAvg = (grades: Grade[], key: ScoreProperty = "studentScore"): number => {
  if (!grades?.length) {
    return -1;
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
    const nAvg = getSubjectAverage(subjects[i], key);
    if (nAvg !== -1) {
      countedSubjects++;
      totalAverage += nAvg;
    }
  }

  return countedSubjects > 0 ? totalAverage / countedSubjects : -1;
};

export default PapillonSubjectAvg;