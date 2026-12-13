import { parseFrenchDate } from "../dates";
import { EntryData, FactsBySource, INDEX_VERSION, SourceItem, SourceType } from "../types";
import { homeworkSpec } from "./homework";
import { absenceSpec, gradeSpec, messageSpec, newsSpec, observationSpec, punishmentSpec } from "./others";
import { AnalyzerSpec } from "./shared";

export const SPECS: { [T in SourceType]: AnalyzerSpec<T> } = {
  homework: homeworkSpec,
  grade: gradeSpec,
  news: newsSpec,
  message: messageSpec,
  absence: absenceSpec,
  punishment: punishmentSpec,
  observation: observationSpec,
};

export const earliestDate = (texts: (string | undefined)[], reference: Date | undefined): number | undefined => {
  const dates = texts
    .map(text => parseFrenchDate(text, reference ?? new Date()))
    .filter((date): date is Date => date !== undefined)
    .map(date => date.getTime());
  return dates.length ? Math.min(...dates) : undefined;
};

const classify = <T extends SourceType>(
  item: SourceItem<T>,
  facts: FactsBySource[T]
): { category: string; importance: number; dueAt?: number } => {
  const value = facts as FactsBySource[SourceType];
  switch (item.sourceType) {
    case "homework": {
      const homework = value as FactsBySource["homework"];
      return { category: homework.category, importance: homework.importance, dueAt: item.date?.getTime() };
    }
    case "grade":
      return { category: (value as FactsBySource["grade"]).evaluationType, importance: 1 };
    case "news": {
      const news = value as FactsBySource["news"];
      return {
        category: news.category,
        importance: news.importance,
        dueAt: earliestDate([...news.actions.map(action => action.deadline), ...news.events.map(event => event.date)], item.date),
      };
    }
    case "message": {
      const message = value as FactsBySource["message"];
      return {
        category: message.kind,
        importance: message.importance,
        dueAt: earliestDate([message.deadline, ...message.actions.map(action => action.deadline)], item.date),
      };
    }
    case "absence":
      return {
        category: (value as FactsBySource["absence"]).reasonCategory,
        importance: item.computed.needsJustification ? 2 : 0,
      };
    case "punishment": {
      const punishment = value as FactsBySource["punishment"];
      return { category: "sanction", importance: Math.min(3, punishment.severity + (punishment.parentSignature ? 1 : 0)) };
    }
    case "observation": {
      const observation = value as FactsBySource["observation"];
      return { category: observation.kind, importance: observation.positive ? 1 : 2 };
    }
  }
  return { category: "autre", importance: 0 };
};

export function applyOverrides<T extends SourceType>(
  facts: FactsBySource[T],
  overrides: Record<string, unknown> | undefined
): FactsBySource[T] {
  if (!overrides) {
    return facts;
  }
  const next = { ...facts } as Record<string, unknown>;
  for (const [property, value] of Object.entries(overrides)) {
    if (property in next && typeof value === typeof next[property]) {
      next[property] = value;
    }
  }
  return next as FactsBySource[T];
}

export function toEntry<T extends SourceType>(
  item: SourceItem<T>,
  facts: FactsBySource[T],
  engine: "model" | "rules",
  attempts: number,
  now: number
): EntryData<T> {
  const { category, importance, dueAt } = classify(item, facts);
  return {
    nodeKey: item.nodeKey,
    sourceType: item.sourceType,
    sourceId: item.sourceId,
    subjectKey: item.subjectKey,
    contentHash: item.contentHash,
    engine,
    version: INDEX_VERSION,
    category,
    importance,
    priority: 0,
    dueAt,
    payload: {
      facts,
      computed: item.computed,
      text: item.text.slice(0, 400),
      title: item.title,
      subject: item.subject,
      date: item.date?.getTime(),
    },
    attempts,
    indexedAt: now,
  };
}
