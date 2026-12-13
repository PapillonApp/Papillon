import { Absence, Attendance, Observation, ObservationType, Punishment } from "@/services/shared/attendance";
import { Message } from "@/services/shared/chat";
import { Grade, Period, PeriodGrades } from "@/services/shared/grade";
import { Homework } from "@/services/shared/homework";
import { News } from "@/services/shared/news";
import { CourseDay } from "@/services/shared/timetable";
import { generateId } from "@/utils/generateId";

import { subjectKeyOf } from "./subjects";
import { nodeKeyOf, SourceItem, SourceType } from "./types";

export const MAX_TEXT = 800;

export const plainText = (html: string | undefined): string =>
  (html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim();

export type MessageThread = { chatId: string; subject: string; messages: Message[] };

export type SourceSnapshot = {
  homeworks: Homework[];
  grades: PeriodGrades[];
  news: News[];
  threads: MessageThread[];
  attendance: Attendance[];
  courses: CourseDay[];
  periods: Period[];
};

const item = <T extends SourceType>(
  sourceType: T,
  sourceId: string,
  fields: Omit<SourceItem<T>, "sourceType" | "sourceId" | "nodeKey" | "contentHash" | "subjectKey"> & { hashOf?: string }
): SourceItem<T> => {
  const text = fields.text.slice(0, MAX_TEXT);
  const { hashOf, ...rest } = fields;
  const date = fields.date && Number.isFinite(fields.date.getTime()) ? fields.date : undefined;
  return {
    ...rest,
    date,
    text,
    sourceType,
    sourceId,
    nodeKey: nodeKeyOf(sourceType, sourceId),
    subjectKey: subjectKeyOf(fields.subject),
    contentHash: generateId(`${sourceType}|${fields.subject ?? ""}|${date?.getTime() ?? ""}|${hashOf ?? text}`),
  };
};

export function homeworkItems(homeworks: Homework[]): SourceItem<"homework">[] {
  return homeworks.map(homework =>
    item("homework", homework.id, {
      subject: homework.subject,
      text: plainText(homework.content),
      date: homework.dueDate,
      computed: {
        done: homework.isDone,
        evaluationFlag: homework.evaluation,
        custom: homework.custom,
        attachments: homework.attachments?.length ?? 0,
      },
      hashOf: `${plainText(homework.content)}|${homework.evaluation}`,
    })
  );
}

export function allGrades(grades: PeriodGrades[]): Grade[] {
  return grades.flatMap(period => period.subjects.flatMap(subject => subject.grades ?? []));
}

export function gradeItems(grades: PeriodGrades[]): SourceItem<"grade">[] {
  return allGrades(grades).map(grade =>
    item("grade", grade.id, {
      subject: grade.subjectName,
      title: grade.description,
      text: grade.description ?? "",
      date: grade.givenAt ? new Date(grade.givenAt) : undefined,
      computed: { coefficient: grade.coefficient },
      hashOf: `${grade.description}|${grade.studentScore?.value}|${grade.coefficient}`,
    })
  );
}

export function newsItems(news: News[]): SourceItem<"news">[] {
  return news.map(entry =>
    item("news", entry.id, {
      title: entry.title,
      text: `${entry.title ?? ""}\n${plainText(entry.content)}`.trim(),
      date: new Date(entry.createdAt),
      computed: {
        author: entry.author,
        acknowledged: entry.acknowledged,
        question: entry.question ?? false,
        attachments: entry.attachments?.length ?? 0,
      },
    })
  );
}

export function messageItems(threads: MessageThread[], since: Date): SourceItem<"message">[] {
  return threads.flatMap(thread =>
    thread.messages
      .filter(message => new Date(message.date).getTime() >= since.getTime())
      .map(message =>
        item("message", message.id, {
          title: thread.subject,
          text: `${thread.subject}\n${plainText(message.content)}`.trim(),
          date: new Date(message.date),
          computed: { author: message.author, chatId: thread.chatId, attachments: message.attachments?.length ?? 0 },
        })
      )
  );
}

const absenceItem = (absence: Absence) =>
  item("absence", absence.id, {
    text: absence.reason ?? "",
    date: new Date(absence.from),
    computed: {
      from: new Date(absence.from).getTime(),
      to: new Date(absence.to).getTime(),
      justified: absence.justified,
      needsJustification: !absence.justified,
      minutesMissed: absence.timeMissed,
    },
    hashOf: `${absence.reason}|${absence.justified}|${new Date(absence.to).getTime()}`,
  });

const punishmentItem = (punishment: Punishment) =>
  item("punishment", punishment.id, {
    title: punishment.nature,
    text: [punishment.nature, punishment.reason?.text, punishment.reason?.circumstances, punishment.homework?.text]
      .filter(Boolean)
      .join("\n"),
    date: new Date(punishment.givenAt),
    computed: {
      givenBy: punishment.givenBy,
      exclusion: punishment.exclusion,
      duringLesson: punishment.duringLesson,
      durationMinutes: punishment.duration,
    },
  });

const observationItem = (observation: Observation) =>
  item("observation", observation.id, {
    subject: observation.subjectName,
    title: observation.sectionName,
    text: [observation.sectionName, observation.reason].filter(Boolean).join("\n"),
    date: new Date(observation.givenAt),
    computed: {
      sectionType: ObservationType[observation.sectionType],
      shouldParentsJustify: observation.shouldParentsJustify,
    },
  });

export function attendanceItems(attendance: Attendance[]): SourceItem[] {
  return attendance.flatMap(entry => [
    ...(entry.absences ?? []).map(absenceItem),
    ...(entry.punishments ?? []).map(punishmentItem),
    ...(entry.observations ?? []).map(observationItem),
  ]);
}

export function collectItems(snapshot: SourceSnapshot, now: Date): SourceItem[] {
  const messagesSince = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  const seen = new Set<string>();
  return [
    ...homeworkItems(snapshot.homeworks),
    ...gradeItems(snapshot.grades),
    ...newsItems(snapshot.news),
    ...messageItems(snapshot.threads, messagesSince),
    ...attendanceItems(snapshot.attendance),
  ].filter(source => {
    if (seen.has(source.nodeKey)) {
      return false;
    }
    seen.add(source.nodeKey);
    return true;
  });
}
