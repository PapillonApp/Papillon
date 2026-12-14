import { useMagicIndexStore } from "@/stores/magicIndex";
import { warn } from "@/utils/logger/logger";
import { getSubjectName } from "@/utils/subjects/name";

import { MESSAGE_DAYS } from "./index/diff";
import { on20 } from "./index/metrics";
import { isMagicIndexReady, markMagicIndexReady, markMagicSetupShown, readMagicSnapshot, runFirstMagicIndex } from "./index/queue";
import { plainText, SourceSnapshot } from "./index/sources";
import type { SourceType } from "./index/types";
import { SetupScenario, simulateMagicSetup } from "./simulation";

export type SetupSection = {
  id: string;
  label: string;
  types: SourceType[];
  items: { title: string; value: string }[];
};

const ROWS_PER_SECTION = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const valid = (date: Date | string | number | undefined): date is Date | string | number =>
  date !== undefined && Number.isFinite(new Date(date).getTime());

const shortDay = (date: Date | string | number, now: Date): string => {
  const days = Math.round((startOfDay(new Date(date)) - startOfDay(now)) / DAY_MS);
  if (days === 0) {
    return "auj.";
  }
  if (days === 1) {
    return "demain";
  }
  if (days === -1) {
    return "hier";
  }
  if (Math.abs(days) < 7) {
    return new Date(date).toLocaleDateString("fr-FR", { weekday: "short" });
  }
  return new Date(date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};

const firstWords = (text: string, max = 42): string => {
  const line = plainText(text).split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

const number = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

const duration = (minutes: number) =>
  minutes >= 60 ? `${number(Math.round((minutes / 60) * 2) / 2)} h` : `${Math.max(1, Math.round(minutes))} min`;

export function buildSetupSections(snapshot: SourceSnapshot, now: Date): SetupSection[] {
  const today = startOfDay(now);

  const homework = snapshot.homeworks
    .filter(item => valid(item.dueDate))
    .sort((a, b) => {
      const aUpcoming = new Date(a.dueDate).getTime() >= today;
      const bUpcoming = new Date(b.dueDate).getTime() >= today;
      if (aUpcoming !== bUpcoming) {
        return aUpcoming ? -1 : 1;
      }
      const delta = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      return aUpcoming ? delta : -delta;
    })
    .map(item => ({
      title: [getSubjectName(item.subject), firstWords(item.content)].filter(Boolean).join(" · "),
      value: shortDay(item.dueDate, now),
    }));

  const grades = snapshot.grades
    .flatMap(period => period.subjects.flatMap(subject => subject.grades ?? []))
    .filter(grade => valid(grade.givenAt))
    .sort((a, b) => new Date(b.givenAt!).getTime() - new Date(a.givenAt!).getTime())
    .map(grade => {
      const score = grade.studentScore;
      const outOf = grade.outOf?.value ?? 20;
      const value =
        score?.status || on20(score, grade.outOf) === undefined
          ? score?.status ?? "–"
          : outOf === 20
            ? number(score!.value)
            : `${number(score!.value)}/${number(outOf)}`;
      return { title: getSubjectName(grade.subjectName), value };
    });

  const news = snapshot.news
    .filter(item => valid(item.createdAt))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(item => ({ title: firstWords(item.title || item.content || ""), value: shortDay(item.createdAt, now) }));

  const messages = snapshot.threads
    .flatMap(thread => thread.messages.map(message => ({ thread, message })))
    .filter(({ message }) => valid(message.date) && now.getTime() - new Date(message.date).getTime() <= MESSAGE_DAYS * DAY_MS)
    .sort((a, b) => new Date(b.message.date).getTime() - new Date(a.message.date).getTime())
    .map(({ thread, message }) => ({
      title: [message.author, firstWords(thread.subject, 30)].filter(Boolean).join(" · "),
      value: shortDay(message.date, now),
    }));

  const life = snapshot.attendance
    .flatMap(entry => [
      ...(entry.absences ?? []).map(absence => ({
        at: new Date(absence.from).getTime(),
        title: absence.justified ? "Absence justifiée" : "Absence à justifier",
        value: duration(absence.timeMissed),
      })),
      ...(entry.punishments ?? []).map(punishment => ({
        at: new Date(punishment.givenAt).getTime(),
        title: firstWords(punishment.nature || "Sanction"),
        value: shortDay(punishment.givenAt, now),
      })),
      ...(entry.observations ?? []).map(observation => ({
        at: new Date(observation.givenAt).getTime(),
        title: firstWords([observation.sectionName, observation.subjectName && getSubjectName(observation.subjectName)].filter(Boolean).join(" · ")),
        value: shortDay(observation.givenAt, now),
      })),
    ])
    .filter(item => Number.isFinite(item.at))
    .sort((a, b) => b.at - a.at)
    .map(({ title, value }) => ({ title, value }));

  return [
    { id: "homework", label: "Magic_Setup_Step_Homework", types: ["homework"] as SourceType[], items: homework },
    { id: "grade", label: "Magic_Setup_Step_Grades", types: ["grade"] as SourceType[], items: grades },
    { id: "news", label: "Magic_Setup_Step_News", types: ["news"] as SourceType[], items: news },
    { id: "message", label: "Magic_Setup_Step_Messages", types: ["message"] as SourceType[], items: messages },
    { id: "life", label: "Magic_Setup_Step_Life", types: ["absence", "punishment", "observation"] as SourceType[], items: life },
  ]
    .map(section => ({
      ...section,
      items: section.items
        .filter(item => item.title.length > 0)
        .filter((item, index, items) => items.findIndex(other => other.title === item.title && other.value === item.value) === index)
        .slice(0, ROWS_PER_SECTION),
    }))
    .filter(section => section.items.length > 0);
}

export async function readSetupSections(now = new Date()): Promise<SetupSection[]> {
  return buildSetupSections(await readMagicSnapshot(now), now);
}

export function startMagicSetup(accountId: string | undefined, simulate?: SetupScenario): () => void {
  if (simulate) {
    return simulateMagicSetup(simulate);
  }
  if (accountId) {
    markMagicSetupShown(accountId);
    if (!isMagicIndexReady(accountId)) {
      const store = useMagicIndexStore.getState();
      if (store.phase === "done" || store.phase === "error") {
        store.start(store.engine);
      }
      runFirstMagicIndex(accountId).catch(e => warn(String(e)));
    }
  }
  return () => undefined;
}

export function finishMagicSetup(accountId: string | undefined, simulate?: SetupScenario): void {
  const store = useMagicIndexStore.getState();
  if (simulate) {
    store.setPhase("idle");
    store.committed();
    return;
  }
  if (accountId && store.phase === "done") {
    markMagicIndexReady(accountId);
  }
}
