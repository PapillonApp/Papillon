import * as PapillonKit from "@getpapillon/papillonkit";
import { Q } from "@nozbe/watermelondb";
import { AppState, Platform } from "react-native";
import { createMMKV } from "react-native-mmkv";

import { getDatabaseInstance } from "@/database/DatabaseProvider";
import { mapCourseToShared } from "@/database/mappers/course";
import Course from "@/database/models/Timetable";
import { getAttendanceFromCache } from "@/database/useAttendance";
import { getChatsFromCache, getMessagesFromCache } from "@/database/useChat";
import { getCachedPeriodGrades, getPeriodsFromCache } from "@/database/useGrades";
import { getHomeworksBetween, getWeekNumberFromDate } from "@/database/useHomework";
import {
  clearMagicIndex,
  readEntries,
  readOverrides,
  readVectors,
  replaceGraph,
  writeEntries,
  writeVectors,
} from "@/database/useMagicIndex";
import { getNewsFromCache } from "@/database/useNews";
import { AccountManager, initializeAccountManager } from "@/services/shared";
import { Attendance } from "@/services/shared/attendance";
import { Period, PeriodGrades } from "@/services/shared/grade";
import { useAccountStore } from "@/stores/account";
import { isExperimentEnabled } from "@/utils/devmode/experiments";
import { MagicCollectStep, MagicRunReason, useMagicIndexStore } from "@/stores/magicIndex";
import { generateId } from "@/utils/generateId";
import { getCurrentPeriod } from "@/utils/grades/helper/period";
import { error, warn } from "@/utils/logger/logger";

import { applyOverrides, SPECS, toEntry } from "./analyzers";
import {
  AnalyzerContext,
  batches,
  CallRecord,
  intSchema,
  isContentError,
  isModelReady,
  runBatch,
  withModelTimeout,
} from "./analyzers/shared";
import { startOfDay } from "./dates";
import { canEmbed, embeddingDimension, embedTexts } from "./embeddings";
import { Ambiguity, buildGraph } from "./linker";
import { HOMEWORK_FUTURE_DAYS, HOMEWORK_PAST_DAYS, isStale, MAX_ATTEMPTS, order, ORDER, removable } from "./diff";
import { allGrades, collectItems, MessageThread, SourceSnapshot } from "./sources";
import { getMagicFlags, MagicFlags, recordCall, RunReport, saveRunReport } from "./telemetry";
import { EntryData, FactsBySource, OverrideData, SourceItem, SourceType } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_THREADS = 15;
const MAX_ARBITRATIONS = 10;
const FOREGROUND_DEBOUNCE_MS = 30_000;

const meta = createMMKV({ id: "magic-index-meta" });


let running: Promise<void> | undefined;
let rerun: { refresh?: RefreshMode; reason?: MagicRunReason } | undefined;
let cancelled = false;
let modelFailures = 0;
const MAX_MODEL_FAILURES = 2;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastRun = 0;
let report: RunReport | undefined;

const newReport = (options: RunOptions, engine: "model" | "rules", flags: MagicFlags): RunReport => ({
  id: generateId(String(Date.now())),
  startedAt: Date.now(),
  reason: options.reason ?? "manual",
  refresh: options.refresh,
  backfill: [],
  engine,
  outcome: "done",
  phases: {},
  items: { collected: 0, stale: 0, removed: 0, byType: {} },
  model: { calls: 0, failures: 0, totalMs: 0, maxMs: 0, promptChars: 0 },
  arbitrations: { asked: 0, cached: 0, ambiguous: 0 },
  vectors: { computed: 0, stored: 0, dimension: null, durationMs: 0, available: false },
  graph: { entities: 0, links: 0, byRelation: {}, byKind: {} },
  flags,
});

async function timed<T>(phase: string, task: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    return await task();
  } finally {
    if (report) {
      report.phases[phase] = (report.phases[phase] ?? 0) + Date.now() - startedAt;
    }
  }
}

const recordModelCall = (kind: SourceType | "arbitration") => (call: CallRecord) => {
  recordCall({ ...call, at: Date.now(), kind });
  if (report) {
    report.model.calls++;
    report.model.failures += call.ok ? 0 : 1;
    report.model.totalMs += call.durationMs;
    report.model.maxMs = Math.max(report.model.maxMs, call.durationMs);
    report.model.promptChars += call.promptChars;
  }
};

export const isMagicIndexReady = (accountId: string) => meta.getBoolean(`ready:${accountId}`) === true;
export const markMagicIndexReady = (accountId: string) => meta.set(`ready:${accountId}`, true);

const currentPeriods = (periods: Period[]): Period[] => {
  const byAccount = new Map<string, Period[]>();
  for (const period of periods) {
    byAccount.set(period.createdByAccount, [...(byAccount.get(period.createdByAccount) ?? []), period]);
  }
  return [...byAccount.values()].map(getCurrentPeriod).filter((period): period is Period => period !== undefined);
};

export async function readMagicSnapshot(now: Date): Promise<SourceSnapshot> {
  const db = getDatabaseInstance();
  const today = startOfDay(now);
  const courseStart = today - 21 * DAY_MS;
  const courseEnd = today + 28 * DAY_MS;

  const [homeworks, news, chats, periods, courseRecords] = await Promise.all([
    getHomeworksBetween(new Date(today - HOMEWORK_PAST_DAYS * DAY_MS), new Date(today + HOMEWORK_FUTURE_DAYS * DAY_MS)),
    getNewsFromCache(),
    getChatsFromCache().then(result => result ?? []),
    getPeriodsFromCache(),
    db.get<Course>("courses").query(Q.where("from", Q.between(courseStart, courseEnd))).fetch(),
  ]);

  const recentChats = [...chats]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, MAX_THREADS);
  const threads: MessageThread[] = await Promise.all(
    recentChats.map(async chat => ({
      chatId: chat.id,
      subject: chat.subject,
      messages: (await getMessagesFromCache(chat)) ?? [],
    }))
  );

  const active = currentPeriods(periods);
  const grades = active
    .map(period => getCachedPeriodGrades(`${period.createdByAccount}::${period.name}`))
    .filter((value): value is PeriodGrades => value !== null);
  const attendance = (await Promise.all(active.map(period => getAttendanceFromCache(period.name)))).filter(
    (value): value is Attendance => value !== undefined
  );

  const courses = courseRecords.map(mapCourseToShared);
  return {
    homeworks,
    news,
    threads,
    grades,
    attendance,
    courses: [{ date: new Date(today), courses }],
    periods,
  };
}

export type RefreshMode = "full" | "light";

export type RunOptions = { refresh?: RefreshMode; relinkOnly?: boolean; reason?: MagicRunReason; useModel?: boolean };

const STEP_TIMEOUT_MS = 25_000;
const TIMETABLE_WEEKS = [-3, 4];
const HOMEWORK_WEEKS = { full: [-3, 7], light: [0, 2] } as const;

type BackfillStep = { step: MagicCollectStep; label: string; run: () => Promise<unknown> };

const withTimeout = <T>(task: Promise<T>, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} : pas de réponse après ${STEP_TIMEOUT_MS / 1000} s`)), STEP_TIMEOUT_MS);
    task.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      reason => {
        clearTimeout(timer);
        reject(reason);
      }
    );
  });

const weekRange = ([from, to]: readonly [number, number] | readonly number[], now: Date) =>
  Array.from({ length: to - from + 1 }, (_, index) => {
    const date = new Date(now.getTime() + (from + index) * 7 * DAY_MS);
    return { week: getWeekNumberFromDate(date), date };
  });

function backfillSteps(manager: AccountManager, now: Date, mode: RefreshMode): BackfillStep[] {
  const homework = weekRange(HOMEWORK_WEEKS[mode], now).map(({ week, date }): BackfillStep => ({
    step: "homework",
    label: `Devoirs, semaine du ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`,
    run: () => manager.getHomeworks(week),
  }));
  const news: BackfillStep = { step: "news", label: "Actualités", run: () => manager.getNews() };
  if (mode === "light") {
    return [...homework, news];
  }

  return [
    ...weekRange(TIMETABLE_WEEKS, now).map(({ week, date }): BackfillStep => ({
      step: "timetable",
      label: `Emploi du temps, semaine du ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`,
      run: () => manager.getWeeklyTimetable(week, date),
    })),
    ...homework,
    {
      step: "grades",
      label: "Notes de la période",
      run: async () => {
        const periods = currentPeriods(await manager.getGradesPeriods());
        for (const period of periods) {
          await manager.getGradesForPeriod(period, period.createdByAccount);
        }
      },
    },
    news,
    {
      step: "messages",
      label: "Messages récents",
      run: async () => {
        const chats = [...(await manager.getChats())]
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
          .slice(0, 10);
        for (const chat of chats) {
          await manager.getChatMessages(chat);
        }
      },
    },
    {
      step: "attendance",
      label: "Vie scolaire",
      run: async () => {
        const periods = currentPeriods(await manager.getAttendancePeriods());
        for (const period of periods) {
          await manager.getAttendanceForPeriod(period.name);
        }
      },
    },
  ];
}

async function backfill(now: Date, mode: RefreshMode): Promise<number> {
  const store = useMagicIndexStore.getState();
  const manager = await withTimeout(initializeAccountManager(), "Connexion à l'établissement");
  const steps = backfillSteps(manager, now, mode);
  let fetched = 0;

  for (const [index, item] of steps.entries()) {
    if (cancelled) {
      return fetched;
    }
    store.setCollect({ step: item.step, done: index, total: steps.length });
    const startedAt = Date.now();
    try {
      await withTimeout(item.run(), item.label);
      fetched++;
      report?.backfill?.push({ step: item.step, label: item.label, ms: Date.now() - startedAt, ok: true });
    } catch (e) {
      warn(`Magic backfill, ${item.label}: ${String(e)}`);
      report?.backfill?.push({ step: item.step, label: item.label, ms: Date.now() - startedAt, ok: false, error: String(e) });
    }
  }
  store.setCollect(undefined);
  return fetched;
}

function examplesFor(type: SourceType, overrides: OverrideData[], entries: Map<string, EntryData>): string[] {
  return overrides
    .filter(override => override.nodeKey.startsWith(`${type}:`))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5)
    .map(override => {
      const entry = entries.get(override.nodeKey);
      const label = (entry?.payload.facts as { summary?: string } | undefined)?.summary || entry?.payload.title || "";
      return `Correction faite par l'élève sur un élément « ${label} » (${entry?.payload.subject ?? "sans matière"}) : ${override.property} = ${JSON.stringify(override.value)}. Tiens-en compte pour des éléments similaires.`;
    });
}

async function analyzeType<T extends SourceType>(
  type: T,
  items: SourceItem<T>[],
  context: AnalyzerContext,
  model: { available: boolean; now: boolean },
  existing: Map<string, EntryData>,
  overrides: Map<string, Record<string, unknown>>
): Promise<void> {
  const spec = SPECS[type];
  const store = useMagicIndexStore.getState();
  const today = new Date();
  const worthy = (item: SourceItem<T>) => model.available && (spec.modelWorthy?.(item, today) ?? true);

  const keyOf = (item: SourceItem<T>) => `${item.subjectKey ?? ""}|${item.text}`;
  const refused = new Set<string>();

  const ask = async (batch: SourceItem<T>[]): Promise<Map<string, FactsBySource[T]>> => {
    if (cancelled || modelFailures >= MAX_MODEL_FAILURES) {
      return new Map();
    }
    try {
      const results = await runBatch(spec, batch, context);
      modelFailures = 0;
      return results;
    } catch (e) {
      if (!isContentError(e)) {
        modelFailures++;
        warn(`Magic ${type} batch failed: ${String(e)}`);
        return new Map();
      }
      if (batch.length === 1) {
        refused.add(keyOf(batch[0]));
        warn(`Magic ${type} refused by the model: ${String(e)}`);
        return new Map();
      }
      const half = Math.ceil(batch.length / 2);
      const first = await ask(batch.slice(0, half));
      const second = await ask(batch.slice(half));
      return new Map([...first, ...second]);
    }
  };

  const write = async (group: SourceItem<T>[], results: Map<string, FactsBySource[T]>) => {
    const now = Date.now();
    const entries = group.map(item => {
      const fromModel = results.get(item.nodeKey);
      const previousAttempts = existing.get(item.nodeKey)?.contentHash === item.contentHash
        ? existing.get(item.nodeKey)?.attempts ?? 0
        : 0;
      const attempts = fromModel ? 0 : !worthy(item) || refused.has(keyOf(item)) ? MAX_ATTEMPTS : model.now ? previousAttempts + 1 : 0;
      const facts = applyOverrides(fromModel ?? spec.fallback(item), overrides.get(item.nodeKey));
      return toEntry(item, facts, fromModel ? "model" : "rules", attempts, now);
    });
    await writeEntries(entries);
    store.advance(type, group.length);
    if (report) {
      const stats = report.items.byType[type] ?? { stale: 0, model: 0, rules: 0 };
      stats.model += entries.filter(entry => entry.engine === "model").length;
      stats.rules += entries.filter(entry => entry.engine === "rules").length;
      report.items.byType[type] = stats;
    }
  };

  const groups = new Map<string, SourceItem<T>[]>();
  const rest: SourceItem<T>[] = [];
  for (const item of items) {
    if (!model.now || !worthy(item)) {
      rest.push(item);
      continue;
    }
    groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  }

  for (const batch of batches([...groups.values()].map(group => group[0]), spec)) {
    if (cancelled) {
      return;
    }
    const answers = new Map<string, FactsBySource[T]>();
    const results = await ask(batch);
    for (const representative of batch) {
      const facts = results.get(representative.nodeKey);
      if (facts) {
        for (const item of groups.get(keyOf(representative)) ?? []) {
          answers.set(item.nodeKey, facts);
        }
      }
    }
    await write(batch.flatMap(representative => groups.get(keyOf(representative)) ?? []), answers);
  }

  if (rest.length > 0 && !cancelled) {
    await write(rest, new Map());
  }
}

async function arbitrate(ambiguous: Ambiguity[], hashes: Map<string, string>): Promise<Map<string, string | null>> {
  const decisions = new Map<string, string | null>();
  let asked = 0;

  for (const case_ of ambiguous) {
    const cacheKey = `arb:${case_.nodeKey}:${generateId(`${hashes.get(case_.nodeKey)}|${case_.candidates.map(c => c.key).join(",")}`)}`;
    const cached = meta.getString(cacheKey);
    if (cached !== undefined) {
      decisions.set(case_.nodeKey, cached === "" ? null : cached);
      if (report) {
        report.arbitrations.cached++;
      }
      continue;
    }
    if (asked >= MAX_ARBITRATIONS || cancelled || modelFailures >= MAX_MODEL_FAILURES) {
      continue;
    }
    asked++;
    if (report) {
      report.arbitrations.asked++;
    }
    const startedAt = Date.now();
    const prompt = [
      `Devoir : ${case_.text}`,
      "Évaluations à venir dans la même matière :",
      ...case_.candidates.map((candidate, index) => `${index + 1}. ${candidate.title}`),
    ].join("\n");
    try {
      const result = await withModelTimeout(PapillonKit.intelligence.generateObject<{ choice: number }>(prompt, {
        instructions:
          "Dis quelle évaluation ce devoir prépare. Réponds 0 si le devoir ne prépare aucune de ces évaluations ou si tu n'es pas sûr.",
        schema: {
          type: "object",
          properties: { choice: intSchema(0, case_.candidates.length, "Le numéro de l'évaluation, ou 0.") },
          required: ["choice"],
        },
        temperature: 0,
      }));
      const chosen = result.choice > 0 ? case_.candidates[result.choice - 1]?.key ?? null : null;
      meta.set(cacheKey, chosen ?? "");
      decisions.set(case_.nodeKey, chosen);
      recordModelCall("arbitration")({
        items: 1,
        promptChars: prompt.length,
        durationMs: Date.now() - startedAt,
        ok: true,
        returned: 1,
        ...(getMagicFlags().recordPrompts ? { prompt, response: JSON.stringify(result) } : {}),
      });
    } catch (e) {
      modelFailures++;
      recordModelCall("arbitration")({ items: 1, promptChars: prompt.length, durationMs: Date.now() - startedAt, ok: false, error: String(e) });
      warn(`Magic arbitration failed: ${String(e)}`);
    }
  }
  return decisions;
}

async function refreshVectors(entries: EntryData[], texts: Map<string, string>): Promise<Map<string, number[]>> {
  if (getMagicFlags().skipEmbeddings) {
    return new Map();
  }
  const stored = await readVectors();
  const dimension = embeddingDimension();
  if (report) {
    report.vectors.available = canEmbed();
    report.vectors.dimension = dimension;
  }
  if (!canEmbed()) {
    return new Map([...stored.entries()].map(([key, value]) => [key, value.vector]));
  }

  const outdated = (key: string) => dimension !== null && stored.get(key)?.vector.length !== dimension;
  const missing = entries.filter(entry => stored.get(entry.nodeKey)?.hash !== entry.contentHash || outdated(entry.nodeKey));
  const removed = [...stored.keys()].filter(key => !entries.some(entry => entry.nodeKey === key) || outdated(key));
  const inputs = missing.map(entry => {
    const facts = entry.payload.facts as { summary?: string; topics?: string[] };
    return [entry.payload.subject, entry.payload.title, texts.get(entry.nodeKey) ?? facts.summary, ...(facts.topics ?? [])]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 500);
  });

  const startedAt = Date.now();
  const vectors = inputs.length ? await embedTexts(inputs) : [];
  if (report) {
    report.vectors.durationMs = Date.now() - startedAt;
  }
  const fresh = missing
    .map((entry, index) => ({ nodeKey: entry.nodeKey, hash: entry.contentHash, vector: vectors?.[index] ?? [] }))
    .filter(vector => vector.vector.length > 0);
  await writeVectors(fresh, removed);

  const result = new Map<string, number[]>();
  for (const [key, value] of stored) {
    if (!removed.includes(key)) {
      result.set(key, value.vector);
    }
  }
  for (const vector of fresh) {
    result.set(vector.nodeKey, vector.vector);
  }
  if (report) {
    report.vectors.computed = fresh.length;
    report.vectors.stored = result.size;
  }
  return result;
}

async function link(snapshot: SourceSnapshot, texts: Map<string, string>, now: Date): Promise<void> {
  const store = useMagicIndexStore.getState();
  store.setPhase("linking");

  const entries = await readEntries();
  let vectors = new Map<string, number[]>();
  try {
    vectors = await timed("vectors", () => refreshVectors(entries, texts));
  } catch (e) {
    warn(`Magic vectors failed: ${String(e)}`);
  }

  const input = {
    entries,
    grades: allGrades(snapshot.grades),
    courses: snapshot.courses.flatMap(day => day.courses),
    now,
    vectors,
  };
  let graph = await timed("graph", async () => buildGraph(input));
  if (report) {
    report.arbitrations.ambiguous = graph.ambiguous.length;
  }

  const flags = getMagicFlags();
  if (graph.ambiguous.length > 0 && isModelReady() && !flags.forceRules && !flags.skipArbitration) {
    const hashes = new Map(entries.map(entry => [entry.nodeKey, entry.contentHash]));
    const arbitrations = await timed("arbitration", () => arbitrate(graph.ambiguous, hashes));
    if (arbitrations.size > 0) {
      graph = buildGraph({ ...input, arbitrations });
    }
  }

  await timed("write", () => replaceGraph(graph.entities, graph.links, graph.priorities));
  if (report) {
    const count = <T extends string>(values: T[]) =>
      values.reduce<Record<string, number>>((sum, value) => ({ ...sum, [value]: (sum[value] ?? 0) + 1 }), {});
    report.graph = {
      entities: graph.entities.length,
      links: graph.links.length,
      byRelation: count(graph.links.map(item => item.relation)),
      byKind: count(graph.entities.map(entity => entity.kind)),
    };
  }
  store.committed(graph.links.length);
}

async function run(options: RunOptions): Promise<void> {
  const store = useMagicIndexStore.getState();
  const flags = getMagicFlags();
  const modelReady = isModelReady() && !flags.forceRules;
  cancelled = false;
  modelFailures = 0;
  report = newReport(options, modelReady ? "model" : "rules", flags);
  store.start(modelReady ? "model" : "rules", options.reason);

  const subscription = AppState.addEventListener("change", state => {
    if (state === "background") {
      cancelled = true;
    }
  });

  try {
    const now = new Date();
    if (options.refresh === "full") {
      const fetched = await timed("backfill", () => backfill(now, "full"));
      if (fetched === 0 && !cancelled) {
        throw new Error("Impossible de récupérer les données de l'établissement");
      }
    } else if (options.refresh === "light") {
      await timed("backfill", () => backfill(now, "light")).catch(e => warn(`Magic light backfill: ${String(e)}`));
    }

    const snapshot = await timed("collect", () => readMagicSnapshot(now));
    const items = collectItems(snapshot, now);
    report.items.collected = items.length;

    if (options.relinkOnly) {
      store.setTotals({});
      await link(snapshot, new Map(items.map(item => [item.nodeKey, item.text])), now);
      store.setPhase("done");
      return;
    }

    const existingList = await readEntries();
    const existing = new Map(existingList.map(entry => [entry.nodeKey, entry]));
    const present = new Set(items.map(item => item.nodeKey));

    const removed = existingList.filter(entry => removable(entry, present, now.getTime())).map(entry => entry.nodeKey);
    await writeEntries([], removed);

    const todo = order(
      items.filter(item => isStale(existing.get(item.nodeKey), item, modelReady)),
      now.getTime()
    );
    report.items.stale = todo.length;
    report.items.removed = removed.length;

    const totals: Partial<Record<SourceType, number>> = {};
    for (const item of todo) {
      totals[item.sourceType] = (totals[item.sourceType] ?? 0) + 1;
    }
    store.setTotals(totals);

    const overridesList = await readOverrides();
    const overrides = new Map<string, Record<string, unknown>>();
    for (const override of overridesList) {
      overrides.set(override.nodeKey, { ...(overrides.get(override.nodeKey) ?? {}), [override.property]: override.value });
    }

    for (const type of ORDER) {
      const typed = todo.filter(item => item.sourceType === type) as SourceItem<typeof type>[];
      if (typed.length === 0) {
        continue;
      }
      await timed(`analyze:${type}`, () =>
        analyzeType(
          type,
          typed,
          { examples: examplesFor(type, overridesList, existing), record: recordModelCall(type), keepTranscript: flags.recordPrompts },
          { available: modelReady, now: modelReady && options.useModel !== false },
          existing,
          overrides
        )
      );
      if (cancelled) {
        break;
      }
    }

    if (!cancelled) {
      await link(snapshot, new Map(items.map(item => [item.nodeKey, item.text])), now);
    }

    store.setPhase(cancelled ? "idle" : "done");
    report.outcome = cancelled ? "cancelled" : "done";
  } catch (e) {
    error(`Magic index failed: ${String(e)}`);
    store.setPhase("error", String(e));
    report.outcome = "error";
    report.error = String(e);
  } finally {
    subscription.remove();
    const finishedAt = Date.now();
    lastRun = cancelled ? 0 : finishedAt;
    report.finishedAt = finishedAt;
    report.durationMs = finishedAt - report.startedAt;
    saveRunReport(report);
    report = undefined;
    store.committed();
  }
}

export const isMagicEnabled = () => Platform.OS === "ios" && isExperimentEnabled("magic");

export function runMagicIndex(options: RunOptions = {}): Promise<void> {
  if (!isMagicEnabled()) {
    return Promise.resolve();
  }
  if (running) {
    const refresh = rerun?.refresh === "full" || options.refresh === "full" ? "full" : rerun?.refresh ?? options.refresh;
    rerun = { refresh, reason: options.reason ?? rerun?.reason };
    return running;
  }
  running = run(options).finally(() => {
    running = undefined;
    if (rerun) {
      const next = rerun;
      rerun = undefined;
      scheduleMagicIndex(1000, next);
    }
  });
  return running;
}

export function scheduleMagicIndex(
  delayMs = 2000,
  options: { respectDebounce?: boolean; refresh?: RefreshMode; reason?: MagicRunReason } = {}
): void {
  if (!isMagicEnabled()) {
    return;
  }
  if (options.respectDebounce && Date.now() - lastRun < FOREGROUND_DEBOUNCE_MS) {
    return;
  }
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    timer = undefined;
    runMagicIndex({ refresh: options.refresh, reason: options.reason }).catch(e => warn(String(e)));
  }, delayMs);
}

export function pauseMagicIndex(): void {
  cancelled = true;
}

export function clearArbitrationCache(): number {
  const keys = meta.getAllKeys().filter(key => key.startsWith("arb:"));
  keys.forEach(key => meta.remove(key));
  return keys.length;
}

export const resetMagicIndexReady = (accountId: string) => {
  meta.remove(`ready:${accountId}`);
  meta.remove(`setup:${accountId}`);
};

async function forgetPreviousStudent(accountId: string): Promise<void> {
  const present = new Set(useAccountStore.getState().accounts.map(account => account.id));
  const owners = (meta.getString("owners") ?? "").split(",").filter(Boolean);
  const kept = owners.filter(owner => present.has(owner));
  if (owners.length > 0 && kept.length === 0) {
    pauseMagicIndex();
    await running;
    await clearMagicIndex(true);
    clearArbitrationCache();
    owners.forEach(resetMagicIndexReady);
  }
  meta.set("owners", [...new Set([...kept, accountId])].join(","));
}

async function indexEverything(accountId: string): Promise<void> {
  await (running ?? runMagicIndex({ refresh: "full", reason: "first", useModel: false }));
  if (useMagicIndexStore.getState().phase === "done") {
    markMagicIndexReady(accountId);
    scheduleMagicIndex(500, { reason: "enrich" });
  }
}

export async function runFirstMagicIndex(accountId: string): Promise<void> {
  await forgetPreviousStudent(accountId);
  await indexEverything(accountId);
}

export const shouldShowMagicSetup = (accountId: string) =>
  isMagicEnabled() && meta.getBoolean(`setup:${accountId}`) !== true;

export const markMagicSetupShown = (accountId: string) => meta.set(`setup:${accountId}`, true);

export function indexAfterSync(accountId: string): void {
  if (!isMagicEnabled()) {
    return;
  }
  if (isMagicIndexReady(accountId)) {
    scheduleMagicIndex(1500, { refresh: "light", reason: "sync" });
  } else {
    ensureMagicIndex(accountId);
  }
}

export function ensureMagicIndex(accountId: string): void {
  if (!isMagicEnabled()) {
    return;
  }
  forgetPreviousStudent(accountId)
    .then(() => {
      if (isMagicIndexReady(accountId)) {
        scheduleMagicIndex(4000, { respectDebounce: true, reason: "opening" });
        return;
      }
      if (running) {
        return;
      }
      return indexEverything(accountId);
    })
    .catch(e => warn(String(e)));
}
