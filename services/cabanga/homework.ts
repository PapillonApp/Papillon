import { Attribution, Cabanga as CabangaSession } from "cabangajs";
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
    ref: a
  }))

  return homeworks
}

function getDueDate(date: string, hour: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = hour.split(":").map(Number);

  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

export async function setHomeworkData(session: CabangaSession, accountId: string, homework: Homework, state: boolean | undefined): Promise<Homework> {
  if (homework.ref != undefined && !(homework.ref instanceof Attribution)) {
    // Rejects it if it is not an Attribution (from cabangajs)
    // This is just for typing, as it should not happen
    return homework
  } else {
    const newRef = await session.setAssignmentData(homework.ref, state)

    return {
      id: homework.id,
      subject: homework.subject,
      content: homework.content,
      dueDate: homework.dueDate,
      isDone: newRef.done,
      attachments: homework.attachments,
      evaluation: homework.evaluation,
      custom: homework.custom,
      createdByAccount: homework.createdByAccount,
      ref: newRef,
    }
  }
}
