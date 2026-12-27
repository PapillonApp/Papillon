import { Cabanga as CabangaSession } from "cabangajs";

import { getSubjectAverage } from "@/utils/grades/algorithms/subject";

import { Grade, GradeScore, Period, PeriodGrades, Subject } from "../shared/grade";

type Evaluation = Awaited<ReturnType<CabangaSession["getEvaluations"]>>[number];

export async function getGrades(accountId: string, session: CabangaSession, _period: Period, schoolYear: number): Promise<PeriodGrades> {
  const response = await session.getEvaluations(schoolYear)

  const grades = response.map(e => evaluationToGrade(e, accountId));

  const bySubject = new Map<string, Grade[]>();
  for (const grade of grades) {
    const list = bySubject.get(grade.subjectId) ?? [];
    list.push(grade);
    bySubject.set(grade.subjectId, list);
  }

  const subjects: Subject[] = [...bySubject.entries()].map(([subjectId, subjectGrades]) => {
    const average = getSubjectAverage(subjectGrades);
    return {
      id: subjectId,
      name: subjectGrades[0]?.subjectName ?? subjectId,
      studentAverage: average >= 0
        ? { value: average }
        : { value: 0, disabled: true },
      classAverage: { value: 0, disabled: true }, // not provided by Cabanga
      outOf: { value: 20 },
      grades: subjectGrades,
    };
  });

  const overall = getSubjectAverage(grades);
  const disabledScore: GradeScore = { value: 0, disabled: true };

  return {
    createdByAccount: accountId,
    studentOverall: overall >= 0 ? { value: overall } : disabledScore,
    classAverage: disabledScore,
    subjects,
  };
}

function evaluationToGrade(e: Evaluation, accountId: string): Grade {
  return {
    id: String(e.evaluationId),
    subjectId: e.subject,
    subjectName: e.subject,
    description: e.title,
    givenAt: new Date(e.date),
    outOf: { value: e.maximumScore },
    studentScore: e.score >= 0
      ? { value: e.score }
      : { value: 0, disabled: true },
    coefficient: 1,
    createdByAccount: accountId,
    skills: e.studentEvaluationCompetencesScoresView?.map(c => ({
      name: c.name,
      description: c.code,
      score: c.score,
    })),
  };
}
