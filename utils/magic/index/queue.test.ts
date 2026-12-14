import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

type Listener = (state: string) => void;

const mockState = {
  appListeners: [] as Listener[],
  kv: new Map<string, Map<string, unknown>>(),
  entries: new Map<string, Record<string, unknown>>(),
  overrides: [] as { nodeKey: string; property: string; value: unknown; createdAt: number }[],
  vectors: new Map<string, { hash: string; vector: number[] }>(),
  graphWrites: 0,
  clears: [] as boolean[],
  accounts: [{ id: "student" }] as { id: string }[],
  homeworks: [] as Record<string, unknown>[],
  snapshotError: undefined as Error | undefined,
  fetched: [] as string[],
  connection: "ok" as "ok" | "fails" | "hangs",
  hangingStep: undefined as string | undefined,
  onGenerate: undefined as undefined | ((prompt: string) => unknown),
  embed: undefined as undefined | ((texts: string[]) => Promise<number[][]>),
  dimension: null as number | null,
};

jest.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: {
    addEventListener: (_: string, listener: Listener) => {
      mockState.appListeners.push(listener);
      return { remove: () => (mockState.appListeners = mockState.appListeners.filter(item => item !== listener)) };
    },
  },
}));

jest.mock("react-native-mmkv", () => ({
  createMMKV: ({ id }: { id: string }) => {
    const store = mockState.kv.get(id) ?? new Map<string, unknown>();
    mockState.kv.set(id, store);
    return {
      getString: (key: string) => store.get(key) as string | undefined,
      getBoolean: (key: string) => store.get(key) as boolean | undefined,
      set: (key: string, value: unknown) => store.set(key, value),
      remove: (key: string) => store.delete(key),
      getAllKeys: () => [...store.keys()],
    };
  },
}));

jest.mock("@getpapillon/papillonkit", () => ({
  intelligence: {
    getAvailability: () => ({ status: "available", supportsLocale: true }),
    generateObject: async (prompt: string) => {
      if (!mockState.onGenerate) {
        throw new Error("model unavailable");
      }
      return mockState.onGenerate(prompt);
    },
    get embed() {
      return mockState.embed;
    },
    embeddingDimension: () => mockState.dimension,
  },
}));

jest.mock("@nozbe/watermelondb", () => ({ Q: { where: () => ({}), between: () => ({}) } }));
jest.mock("@/database/DatabaseProvider", () => ({
  getDatabaseInstance: () => ({ get: () => ({ query: () => ({ fetch: async () => [] }) }) }),
}));
jest.mock("@/database/mappers/course", () => ({ mapCourseToShared: (course: unknown) => course }));
jest.mock("@/database/models/Timetable", () => ({}));
jest.mock("@/database/useAttendance", () => ({ getAttendanceFromCache: async () => undefined }));
jest.mock("@/database/useChat", () => ({ getChatsFromCache: async () => [], getMessagesFromCache: async () => [] }));
jest.mock("@/database/useGrades", () => ({ getCachedPeriodGrades: () => null, getPeriodsFromCache: async () => [] }));
jest.mock("@/database/useNews", () => ({ getNewsFromCache: async () => [] }));
jest.mock("@/database/useHomework", () => ({
  getWeekNumberFromDate: () => 50,
  getHomeworksBetween: async () => {
    if (mockState.snapshotError) {
      throw mockState.snapshotError;
    }
    return mockState.homeworks;
  },
}));
jest.mock("@/database/useMagicIndex", () => ({
  readEntries: async () => [...mockState.entries.values()],
  writeEntries: async (entries: { nodeKey: string }[], removed: string[] = []) => {
    removed.forEach(key => mockState.entries.delete(key));
    entries.forEach(entry => mockState.entries.set(entry.nodeKey, entry as Record<string, unknown>));
  },
  readOverrides: async () => mockState.overrides,
  readVectors: async () => mockState.vectors,
  writeVectors: async (fresh: { nodeKey: string; hash: string; vector: number[] }[], removed: string[]) => {
    removed.forEach(key => mockState.vectors.delete(key));
    fresh.forEach(vector => mockState.vectors.set(vector.nodeKey, { hash: vector.hash, vector: vector.vector }));
  },
  replaceGraph: async () => {
    mockState.graphWrites++;
  },
  clearMagicIndex: async (includeOverrides = false) => {
    mockState.clears.push(includeOverrides);
    mockState.entries.clear();
    mockState.vectors.clear();
    if (includeOverrides) {
      mockState.overrides = [];
    }
  },
}));
jest.mock("@/services/shared", () => {
  const call = (name: string, value: unknown) => () => {
    if (mockState.hangingStep === name) {
      return new Promise(() => {});
    }
    mockState.fetched.push(name);
    return Promise.resolve(value);
  };
  const manager = {
    getWeeklyTimetable: (week: number) => call(`timetable:${week}`, [])(),
    getHomeworks: (week: number) => call(`homework:${week}`, [])(),
    getGradesPeriods: call("periods", [{ name: "T1", createdByAccount: "student" }]),
    getGradesForPeriod: call("grades", {}),
    getNews: call("news", []),
    getChats: call("chats", [{ id: "c", date: new Date() }]),
    getChatMessages: call("messages", []),
    getAttendancePeriods: call("attendancePeriods", [{ name: "T1", createdByAccount: "student" }]),
    getAttendanceForPeriod: call("attendance", []),
  };
  return {
    initializeAccountManager: () => {
      if (mockState.connection === "fails") {
        return Promise.reject(new Error("Pronote unreachable"));
      }
      if (mockState.connection === "hangs") {
        return new Promise(() => {});
      }
      return Promise.resolve(manager);
    },
  };
});
jest.mock("@/stores/account", () => ({ useAccountStore: { getState: () => ({ accounts: mockState.accounts }) } }));
jest.mock("@/utils/logger/logger", () => ({ error: () => {}, warn: () => {}, log: () => {} }));
jest.mock("@/utils/grades/helper/period", () => ({ getCurrentPeriod: (periods: unknown[]) => periods[0] }));

type Queue = typeof import("./queue");
type Store = typeof import("@/stores/magicIndex");
type Telemetry = typeof import("./telemetry");

let queue: Queue;
let store: Store["useMagicIndexStore"];
let telemetry: Telemetry;

const NOW = new Date();
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

const homework = (id: string, content: string, days = 2) => ({
  id,
  subject: "MATHEMATIQUES",
  content,
  dueDate: inDays(days),
  isDone: false,
  attachments: [],
  evaluation: false,
  custom: false,
  createdByAccount: "student",
});

const answerAll = (prompt: string) => ({
  items: [...prompt.matchAll(/### Élément (\d+)/g)].map(match => ({
    index: Number(match[1]),
    category: "exercice",
    evaluationType: "aucun",
    difficulty: 2,
    effortMinutes: 20,
    importance: 1,
    topics: ["fonctions"],
    summary: "Exercices",
    confidence: 0.9,
  })),
});

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

beforeEach(() => {
  jest.resetModules();
  Object.assign(mockState, {
    appListeners: [],
    kv: new Map([["papillon-experiments", new Map<string, unknown>([["magic", true]])]]),
    entries: new Map(),
    overrides: [],
    vectors: new Map(),
    graphWrites: 0,
    clears: [],
    accounts: [{ id: "student" }],
    homeworks: [homework("h1", "Exercice 4 page 42"), homework("h2", "Lire le chapitre 3"), homework("h3", "Apprendre la leçon")],
    snapshotError: undefined,
    fetched: [],
    connection: "ok",
    hangingStep: undefined,
    onGenerate: answerAll,
    embed: undefined,
    dimension: null,
  });
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
  queue = require("./queue");
  store = require("@/stores/magicIndex").useMagicIndexStore;
  telemetry = require("./telemetry");
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("magic index queue", () => {
  it("indexes everything with the model, links it and records the run", async () => {
    await queue.runMagicIndex();
    const entries = [...mockState.entries.values()];
    expect(entries).toHaveLength(3);
    expect(entries.every(entry => entry.engine === "model")).toBe(true);
    expect(mockState.graphWrites).toBe(1);
    expect(store.getState().phase).toBe("done");
    expect(telemetry.getRunReports()[0]).toEqual(expect.objectContaining({ outcome: "done", engine: "model" }));
  });

  it("does not ask the model again for unchanged items", async () => {
    await queue.runMagicIndex();
    const calls = jest.fn(answerAll);
    mockState.onGenerate = calls;
    await queue.runMagicIndex();
    expect(calls).not.toHaveBeenCalled();
    mockState.homeworks = [...mockState.homeworks, homework("h4", "Nouveau devoir")];
    await queue.runMagicIndex();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(mockState.entries.size).toBe(4);
  });

  it("falls back to rules when the model fails and retries a bounded number of times", async () => {
    mockState.onGenerate = () => {
      throw new Error("The model is busy");
    };
    await queue.runMagicIndex();
    const first = [...mockState.entries.values()];
    expect(first.every(entry => entry.engine === "rules" && entry.attempts === 1)).toBe(true);
    expect(store.getState().phase).toBe("done");

    const calls = jest.fn(() => {
      throw new Error("still failing");
    });
    mockState.onGenerate = calls;
    await queue.runMagicIndex();
    await queue.runMagicIndex();
    await queue.runMagicIndex();
    expect(calls).toHaveBeenCalledTimes(2);
    expect([...mockState.entries.values()].every(entry => entry.attempts === 3)).toBe(true);

    mockState.onGenerate = answerAll;
    mockState.homeworks = [{ ...mockState.homeworks[0], content: "Contenu modifié" }, ...mockState.homeworks.slice(1)];
    await queue.runMagicIndex();
    expect(mockState.entries.get("homework:h1")?.engine).toBe("model");
  });

  it("drops homework that disappeared from the school", async () => {
    await queue.runMagicIndex();
    mockState.homeworks = mockState.homeworks.slice(1);
    await queue.runMagicIndex();
    expect([...mockState.entries.keys()].sort()).toEqual(["homework:h2", "homework:h3"]);
  });

  it("runs once at a time and merges the next request", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    let calls = 0;
    mockState.onGenerate = prompt => {
      calls++;
      return answerAll(prompt);
    };
    const first = queue.runMagicIndex();
    const second = queue.runMagicIndex({ refresh: "light" });
    const third = queue.runMagicIndex({ refresh: "full" });
    expect(second).toBe(first);
    expect(third).toBe(first);
    await first;
    expect(calls).toBe(1);
    expect(telemetry.getRunReports()).toHaveLength(1);

    jest.advanceTimersByTime(1000);
    await jest.runOnlyPendingTimersAsync();
    await flush();
    expect(telemetry.getRunReports()).toHaveLength(2);
    expect(telemetry.getRunReports()[0].refresh).toBe("full");
  });

  it("stops between batches when the app goes to the background, and resumes on the next foreground", async () => {
    mockState.homeworks = Array.from({ length: 9 }, (_, index) => homework(`h${index}`, `Exercice ${index}`));
    let batches = 0;
    mockState.onGenerate = prompt => {
      batches++;
      mockState.appListeners.forEach(listener => listener("background"));
      return answerAll(prompt);
    };
    await queue.runMagicIndex();
    expect(batches).toBe(1);
    expect(mockState.entries.size).toBe(8);
    expect(mockState.graphWrites).toBe(0);
    expect(store.getState().phase).toBe("idle");
    expect(telemetry.getRunReports()[0].outcome).toBe("cancelled");
    expect(mockState.appListeners).toHaveLength(0);

    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    mockState.onGenerate = answerAll;
    queue.scheduleMagicIndex(3000, { respectDebounce: true });
    await jest.advanceTimersByTimeAsync(3000);
    await jest.runOnlyPendingTimersAsync();
    await flush();
    expect(mockState.entries.size).toBe(9);
    expect(mockState.graphWrites).toBe(1);
  });

  it("debounces foreground runs after a finished run", async () => {
    await queue.runMagicIndex();
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    queue.scheduleMagicIndex(3000, { respectDebounce: true });
    await jest.advanceTimersByTimeAsync(5000);
    expect(telemetry.getRunReports()).toHaveLength(1);
  });

  it("reports a broken cache and accepts the next run", async () => {
    mockState.snapshotError = new Error("database is locked");
    await queue.runMagicIndex();
    expect(store.getState().phase).toBe("error");
    expect(telemetry.getRunReports()[0]).toEqual(expect.objectContaining({ outcome: "error", error: expect.stringContaining("locked") }));

    mockState.snapshotError = undefined;
    await queue.runMagicIndex();
    expect(store.getState().phase).toBe("done");
  });

  it("keeps linking when embeddings fail, and stores them when they work", async () => {
    mockState.embed = async () => {
      throw new Error("embedding model missing");
    };
    mockState.dimension = 3;
    await queue.runMagicIndex();
    expect(mockState.graphWrites).toBe(1);
    expect(mockState.vectors.size).toBe(0);

    mockState.embed = async texts => texts.map((_, index) => [1, index, 0]);
    await queue.runMagicIndex({ relinkOnly: true });
    expect(mockState.vectors.size).toBe(3);

    const embed = jest.fn(async (texts: string[]) => texts.map(() => [0, 1, 0, 0]));
    mockState.embed = embed;
    mockState.dimension = 4;
    await queue.runMagicIndex({ relinkOnly: true });
    expect(embed).toHaveBeenCalledTimes(1);
    expect([...mockState.vectors.values()].every(vector => vector.vector.length === 4)).toBe(true);
  });

  it("does nothing until Magic is turned on in dev mode", async () => {
    mockState.kv.get("papillon-experiments")?.set("magic", false);
    await queue.runMagicIndex();
    queue.ensureMagicIndex("student");
    await flush();
    expect(mockState.entries.size).toBe(0);
    expect(queue.shouldShowMagicSetup("student")).toBe(false);
  });

  it("does nothing outside iOS", async () => {
    jest.resetModules();
    jest.doMock("react-native", () => ({ Platform: { OS: "android" }, AppState: { addEventListener: () => ({ remove: () => {} }) } }));
    const android: Queue = require("./queue");
    await android.runMagicIndex();
    expect(mockState.entries.size).toBe(0);
    jest.dontMock("react-native");
  });
});

describe("fetching before indexing", () => {
  it("fetches the timetable, homework, grades, news, messages and school life, in that order", async () => {
    await queue.runMagicIndex({ refresh: "full", reason: "first" });
    const kinds = mockState.fetched.map(name => name.split(":")[0]);
    expect(kinds.filter(kind => kind === "timetable")).toHaveLength(8);
    expect(kinds.filter(kind => kind === "homework")).toHaveLength(11);
    expect([...new Set(kinds)]).toEqual(["timetable", "homework", "periods", "grades", "news", "chats", "messages", "attendancePeriods", "attendance"]);
    const [report] = telemetry.getRunReports();
    expect(report.backfill?.every(step => step.ok)).toBe(true);
    expect(store.getState().phase).toBe("done");
  });

  it("only fetches the coming homework and the news on a light refresh", async () => {
    await queue.runMagicIndex({ refresh: "light", reason: "sync" });
    expect([...new Set(mockState.fetched.map(name => name.split(":")[0]))]).toEqual(["homework", "news"]);
    expect(mockState.fetched.filter(name => name.startsWith("homework"))).toHaveLength(3);
  });

  it("does not call the first index ready when the school cannot be reached", async () => {
    mockState.connection = "fails";
    queue.ensureMagicIndex("student");
    for (let i = 0; i < 5; i++) {
      await flush();
    }
    expect(store.getState().phase).toBe("error");
    expect(queue.isMagicIndexReady("student")).toBe(false);
    expect(mockState.entries.size).toBe(0);
  });

  it("keeps the light refresh going with the cache when offline", async () => {
    mockState.connection = "fails";
    await queue.runMagicIndex({ refresh: "light", reason: "sync" });
    expect(store.getState().phase).toBe("done");
    expect(mockState.entries.size).toBe(3);
  });

  it("moves past a request that never answers", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    mockState.hangingStep = "news";
    const run = queue.runMagicIndex({ refresh: "full", reason: "first" });
    for (let i = 0; i < 40 && store.getState().phase === "collecting"; i++) {
      await jest.advanceTimersByTimeAsync(5000);
    }
    await jest.runOnlyPendingTimersAsync();
    await run;
    const failed = telemetry.getRunReports()[0].backfill?.filter(step => !step.ok) ?? [];
    expect(failed.map(step => step.step)).toEqual(["news"]);
    expect(mockState.fetched).toContain("attendance");
    expect(store.getState().phase).toBe("done");
  });

  it("finishes with the rules when the model never answers", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    mockState.homeworks = Array.from({ length: 12 }, (_, index) => homework(`h${index}`, `Exercice ${index}`));
    let calls = 0;
    mockState.onGenerate = () => {
      calls++;
      return new Promise(() => {});
    };
    const run = queue.runMagicIndex();
    for (let i = 0; i < 40 && store.getState().phase !== "done"; i++) {
      await jest.advanceTimersByTimeAsync(15_000);
    }
    await run;
    expect(store.getState().phase).toBe("done");
    expect(calls).toBe(2);
    expect(mockState.entries.size).toBe(12);
    expect([...mockState.entries.values()].every(entry => entry.engine === "rules")).toBe(true);
    expect(telemetry.getRunReports()[0].model.failures).toBe(2);
  });

  it("shows which step is being fetched", async () => {
    const seen = new Set<string>();
    const unsubscribe = store.subscribe(state => state.collect && seen.add(state.collect.step));
    await queue.runMagicIndex({ refresh: "full", reason: "first" });
    unsubscribe();
    expect([...seen]).toEqual(["timetable", "homework", "grades", "news", "messages", "attendance"]);
    expect(store.getState().collect).toBeUndefined();
  });
});

describe("speed", () => {
  it("asks the model once for identical homework", async () => {
    mockState.homeworks = [homework("a", "Apprendre le vocabulaire", 1), homework("b", "Apprendre le vocabulaire", 2), homework("c", "Lire le chapitre 3", 2)];
    const prompts: string[] = [];
    mockState.onGenerate = prompt => {
      prompts.push(prompt);
      return answerAll(prompt);
    };
    await queue.runMagicIndex();
    expect(prompts).toHaveLength(1);
    expect(prompts[0].match(/### Élément/g)).toHaveLength(2);
    expect([...mockState.entries.values()].every(entry => entry.engine === "model")).toBe(true);
  });

  it("isolates the one homework the content guardrails refuse", async () => {
    mockState.homeworks = Array.from({ length: 8 }, (_, index) => homework(`h${index}`, index === 5 ? "Texte sensible" : `Exercice ${index}`));
    let calls = 0;
    mockState.onGenerate = prompt => {
      calls++;
      if (prompt.includes("Texte sensible")) {
        throw Object.assign(new Error("Generation failed: (com.apple.SensitiveContentAnalysisML erreur 15.)"), { code: "ERR_INTELLIGENCE_FAILED" });
      }
      return answerAll(prompt);
    };
    await queue.runMagicIndex();
    const entries = [...mockState.entries.values()];
    expect(entries.filter(entry => entry.engine === "model")).toHaveLength(7);
    expect(mockState.entries.get("homework:h5")).toEqual(expect.objectContaining({ engine: "rules", attempts: 3 }));
    expect(calls).toBeLessThanOrEqual(7);

    const again = jest.fn(answerAll);
    mockState.onGenerate = again;
    await queue.runMagicIndex();
    expect(again).not.toHaveBeenCalled();
  });

  it("keeps past homework on the rules without retrying it", async () => {
    mockState.homeworks = [homework("past", "Exercice passé", -5), homework("next", "Exercice à venir", 2)];
    const calls = jest.fn(answerAll);
    mockState.onGenerate = calls;
    await queue.runMagicIndex();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(mockState.entries.get("homework:past")).toEqual(expect.objectContaining({ engine: "rules", attempts: 3 }));
    await queue.runMagicIndex();
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it("makes the first index usable with the rules, then refines it with the model", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    const calls = jest.fn(answerAll);
    mockState.onGenerate = calls;
    queue.ensureMagicIndex("student");
    for (let i = 0; i < 10 && !queue.isMagicIndexReady("student"); i++) {
      await flush();
    }
    expect(queue.isMagicIndexReady("student")).toBe(true);
    expect(calls).not.toHaveBeenCalled();
    expect([...mockState.entries.values()].every(entry => entry.engine === "rules" && entry.attempts === 0)).toBe(true);

    await jest.advanceTimersByTimeAsync(1000);
    for (let i = 0; i < 10 && store.getState().phase !== "done"; i++) {
      await flush();
    }
    await jest.runOnlyPendingTimersAsync();
    expect(calls).toHaveBeenCalledTimes(1);
    expect([...mockState.entries.values()].every(entry => entry.engine === "model")).toBe(true);
    expect(telemetry.getRunReports()[0].reason).toBe("enrich");
  });
});

describe("first index and account changes", () => {
  it("marks the account ready only after a complete first run", async () => {
    mockState.snapshotError = new Error("offline");
    queue.ensureMagicIndex("student");
    await flush();
    await flush();
    expect(queue.isMagicIndexReady("student")).toBe(false);

    mockState.snapshotError = undefined;
    queue.ensureMagicIndex("student");
    for (let i = 0; i < 5; i++) {
      await flush();
    }
    expect(queue.isMagicIndexReady("student")).toBe(true);
  });

  it("wipes the index, corrections and caches when another student logs in", async () => {
    queue.ensureMagicIndex("student");
    for (let i = 0; i < 5; i++) {
      await flush();
    }
    mockState.overrides = [{ nodeKey: "homework:h1", property: "difficulty", value: 5, createdAt: 1 }];
    expect(mockState.entries.size).toBe(3);

    mockState.accounts = [{ id: "someone-else" }];
    mockState.homeworks = [homework("x1", "Autre élève")];
    queue.ensureMagicIndex("someone-else");
    for (let i = 0; i < 5; i++) {
      await flush();
    }
    expect(mockState.clears).toEqual([true]);
    expect(mockState.overrides).toEqual([]);
    expect([...mockState.entries.keys()]).toEqual(["homework:x1"]);
    expect(queue.isMagicIndexReady("student")).toBe(false);
    expect(queue.isMagicIndexReady("someone-else")).toBe(true);
  });

  it("keeps the index when the student adds a second account", async () => {
    queue.ensureMagicIndex("student");
    for (let i = 0; i < 5; i++) {
      await flush();
    }
    mockState.accounts = [{ id: "student" }, { id: "second" }];
    queue.ensureMagicIndex("second");
    for (let i = 0; i < 5; i++) {
      await flush();
    }
    expect(mockState.clears).toEqual([]);
    expect(mockState.entries.size).toBe(3);
  });
});
