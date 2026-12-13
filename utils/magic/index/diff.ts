import { startOfDay } from "./dates";
import { EntryData, INDEX_VERSION, SourceItem, SourceType } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export const MAX_ATTEMPTS = 3;
export const RETENTION_DAYS = 120;
export const HOMEWORK_PAST_DAYS = 21;
export const HOMEWORK_FUTURE_DAYS = 45;
export const MESSAGE_DAYS = 60;

export const ORDER: SourceType[] = ["homework", "grade", "news", "message", "absence", "punishment", "observation"];

export const isStale = (entry: EntryData | undefined, item: SourceItem, modelReady: boolean) =>
  !entry ||
  entry.contentHash !== item.contentHash ||
  entry.version !== INDEX_VERSION ||
  (modelReady && entry.engine === "rules" && entry.attempts < MAX_ATTEMPTS);

export const order = (items: SourceItem[], now: number) =>
  [...items].sort((a, b) => {
    const typeOrder = ORDER.indexOf(a.sourceType) - ORDER.indexOf(b.sourceType);
    const aFuture = (a.date?.getTime() ?? 0) >= startOfDay(now);
    const bFuture = (b.date?.getTime() ?? 0) >= startOfDay(now);
    if (a.sourceType === "homework" && b.sourceType === "homework" && aFuture !== bFuture) {
      return aFuture ? -1 : 1;
    }
    if (typeOrder !== 0) {
      return typeOrder;
    }
    return aFuture && bFuture
      ? (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0)
      : (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
  });

export function removable(entry: EntryData, present: Set<string>, now: number): boolean {
  const date = entry.dueAt ?? entry.payload.date ?? entry.indexedAt;
  if (now - date > RETENTION_DAYS * DAY_MS) {
    return true;
  }
  if (present.has(entry.nodeKey)) {
    return false;
  }
  switch (entry.sourceType) {
    case "homework":
      return date >= startOfDay(now) - HOMEWORK_PAST_DAYS * DAY_MS && date <= startOfDay(now) + HOMEWORK_FUTURE_DAYS * DAY_MS;
    case "message":
      return now - date <= MESSAGE_DAYS * DAY_MS;
    case "news":
      return true;
    default:
      return false;
  }
}

