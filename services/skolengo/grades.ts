import { Grade as SkolengoGrade, Kind,Skolengo, Subject as SkolengoSubjects } from "skolengojs";

import { error } from "@/utils/logger/logger";

import { Grade, GradeScore, Period, PeriodGrades, Subject } from "../shared/grade";

export async function fetchSkolengoGradesForPeriod(session: Skolengo, accountId: string, period: string, kid?: Skolengo): Promise<PeriodGrades> {
  const getGrades = async (sessionToUse: Skolengo, kidName?: string): Promise<PeriodGrades> => {
    const subjects = await sessionToUse.GetGradesForPeriod(period)
    const studentOverall = getOverallAverage(subjects, "value")
    const classAverage = getOverallAverage(subjects, "average")

    return {
      createdByAccount: accountId,
      studentOverall,
      classAverage,
      subjects: mapSkolengoSubjects(subjects, accountId, kidName)
    }
  }
  if (session.kind === Kind.STUDENT) {
    return getGrades(session)
  } 
  if (kid) {
    return getGrades(kid, `${kid.firstName} ${kid.lastName}`)
  }
  error("Kid is not valid")
	
}

export async function fetchSkolengoGradePeriods(session: Skolengo, accountId: string): Promise<Period[]> {
  const result: Period[] = []
	
  if (session.kind === Kind.STUDENT) {
    const periods = (await session.GetGradesSettings()).periods
    for (const period of periods) {
      result.push({
        name: period.label,
        id: period.id,
        start: period.startDate,
        end: period.endDate,
        createdByAccount: accountId
      })
    }
  } else {
    for (const kid of session.kids ?? []) {
      const periods = (await kid.GetGradesSettings()).periods
      for (const period of periods) {
        result.push({
          name: period.label,
          id: period.id,
          start: period.startDate,
          end: period.endDate,
          createdByAccount: accountId,
          kidName: `${kid.firstName} ${kid.lastName}`
        })
      }		
    }
  }
  return result
}

// skolengojs reports a missing average as 10/20: a subject without any grade has none.
function hasGrades(subject: SkolengoSubjects): boolean {
  return subject.grades.some(grade => grade.isGraded)
}

function getOverallAverage(subjects: SkolengoSubjects[], key: "value" | "average"): GradeScore {
  let sum = 0
  let coefficients = 0
  for (const subject of subjects.filter(hasGrades)) {
    sum += (subject[key] / subject.outOf) * 20 * subject.coefficient
    coefficients += subject.coefficient
  }

  return coefficients > 0
    ? { value: sum / coefficients }
    : { value: 0, disabled: true, status: "N/A" }
}

function mapSkolengoGrades(grades: SkolengoGrade[], accountId: string, kidName?: string): Grade[] {
  return grades.map(grade => ({
    id: grade.id,
    subjectId: grade.subject?.id ?? "",
    subjectName: grade.subject?.label ?? "",
    description: grade.title ?? "",
    givenAt: grade.date,
    outOf: { value: grade.outOf },
    coefficient: grade.coefficient,
    studentScore: { value: grade.value, disabled: !grade.isGraded, status: grade.notGradedReason },
    createdByAccount: accountId,
    kidName: kidName
  }))
}

function mapSkolengoSubjects(subjects: SkolengoSubjects[], accountId: string, kidName?: string): Subject[] {
  return subjects.map(subject => ({
    id: subject.id,
    name: subject.name,
    classAverage: hasGrades(subject) ? { value: subject.average } : { value: 0, disabled: true, status: "N/A" },
    studentAverage: hasGrades(subject) ? { value: subject.value } : { value: 0, disabled: true, status: "N/A" },
    outOf: { value: subject.outOf },
    grades: mapSkolengoGrades(subject.grades, accountId, kidName)
  }))
}
