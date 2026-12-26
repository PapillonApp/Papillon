import { getDateRangeOfWeek } from "@/database/useHomework";
import { Cabanga as CabangaSession } from "cabangajs";
import { format } from "date-fns";
import { Homework } from "../shared/homework";

export async function getHomeworks(session: CabangaSession, accountId: string, weekNumber: number): Promise<Homework[]> {
  const { start, end } = getDateRangeOfWeek(weekNumber)
  const response = await session.getAssignments(format(start, "yyyy-MM-dd"), format(end, "yyyy-MM-dd"))

  const filteredAssignments = response.filter((a) => Boolean(a.homework?.trim()));

  const homeworks: Homework[] = filteredAssignments.map(a => ({
    id: String(a.id),
    subject: a.lessonSubject ?? a.lessonName,
    content: a.homework ?? "",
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
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hours, minutes] = timeStr.split(":").map(Number);

  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}
