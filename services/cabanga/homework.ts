import { Cabanga as CabangaSession } from "cabangajs";
import { format } from "date-fns";

import { getDateRangeOfWeek } from "@/database/useHomework";

import { Homework } from "../shared/homework";

export async function getHomeworks(session: CabangaSession, accountId: string, weekNumber: number): Promise<Homework[]> {
  const { start, end } = getDateRangeOfWeek(weekNumber)
  const response = await session.getAssignments(format(start, "yyyy-MM-dd"), format(end, "yyyy-MM-dd"))

  const filteredAssignments = response.filter((a) => Boolean(a.homework?.trim()));

  const homeworks: Homework[] = filteredAssignments.map(a => ({
    id: String(a.id),
    subject: a.lessonName ?? "",
    content: a.homework ?? a.lessonSubject ?? "",
    dueDate: getDueDate(a.date, a.hour), // YYYY-MM-DD + hour
    isDone: a.done,
    attachments: [],
    evaluation: false,
    custom: false,
    createdByAccount: accountId,
  }))

  return homeworks
}

function getDueDate(date: string, hour: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = hour.split(":").map(Number);

  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}
