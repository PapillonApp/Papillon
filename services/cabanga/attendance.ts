import { Cabanga as CabangaSession, Remark } from "cabangajs";

import { Absence as SharedAbsence, Attendance, Observation, ObservationType } from "../shared/attendance";

type CabangaAbsence = Awaited<ReturnType<CabangaSession["getAbsences"]>>[number];

const SLOT_MINUTES = 50;

export async function getAttendance(
  session: CabangaSession,
  accountId: string,
  schoolYear: number
): Promise<Attendance> {
  const absences = await session.getAbsences(schoolYear)
  const remarks = await session.getRemarksList(schoolYear)

  return {
    createdByAccount: accountId,
    absences: toSharedAbsences(absences, accountId),
    delays: [],
    punishments: [],
    observations: toSharedObservations(remarks, accountId),
  };
}

function startOfAbsence(date: string, hour: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const match = /^(\d{1,2}):(\d{2})/.exec(hour);
  if (!match) {
    return new Date(year, month - 1, day);
  }
  return new Date(year, month - 1, day, Number(match[1]), Number(match[2]));
}

function toSharedAbsences(
  absences: CabangaAbsence[],
  accountId: string
): SharedAbsence[] {
  const days = new Map<string, Map<number, { start: Date; report: CabangaAbsence }>>();

  for (const report of absences) {
    const start = startOfAbsence(report.date, report.hour);
    const dayKey = start.toDateString();

    const slots = days.get(dayKey) ?? new Map();
    const existing = slots.get(start.getTime());

    if (
      !existing ||
      (report.creationDate &&
        existing.report.creationDate &&
        report.creationDate < existing.report.creationDate)
    ) {
      slots.set(start.getTime(), { start, report });
    }

    days.set(dayKey, slots);
  }

  return [...days.values()]
    .map((slots) => {
      const times = [...slots.values()]
        .map((slot) => slot.start)
        .sort((a, b) => a.getTime() - b.getTime());

      const from = times[0];
      const last = times[times.length - 1];

      return {
        id: from.toISOString().slice(0, 10),
        from,
        to: new Date(last.getTime() + SLOT_MINUTES * 60_000),
        timeMissed: times.length * SLOT_MINUTES,
        justified: true,
        createdByAccount: accountId,
      };
    })
    .sort((a, b) => a.from.getTime() - b.from.getTime());
}

function toSharedObservations(remarks: Remark[], accountId: string): Observation[] {
  return remarks.map((r) => {
    const givenAt = startOfAbsence(r.date, r.hour)
    return {
      id: r.id,
      givenAt,
      sectionName: [r.authorFirstName, r.authorLastName].filter(Boolean).join(" ") || "Cabanga",
      sectionType: remark.type === "DISCIPLINARY"
        ? ObservationType.LogBookIssue
        : ObservationType.Observation,
      shouldParentsJustify: false,
      reason: r.text,
    }
  })
}
