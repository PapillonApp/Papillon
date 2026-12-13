import { describe, expect, it, jest } from "@jest/globals";

jest.mock("@getpapillon/papillonkit", () => ({
  intelligence: {
    getAvailability: () => ({ status: "available", supportsLocale: true }),
    generateObject: jest.fn(),
  },
}));

import * as PapillonKit from "@getpapillon/papillonkit";

import { Grade } from "@/services/shared/grade";
import { Course, CourseStatus, CourseType } from "@/services/shared/timetable";

import { SPECS, toEntry } from "./analyzers";
import { homeworkSpec } from "./analyzers/homework";
import { runBatch } from "./analyzers/shared";
import { parseFrenchDate } from "./dates";
import { bounds, fitTransform, ForceLayout } from "./layout";
import { denseCosine } from "./lexical";
import { buildGraph } from "./linker";
import { planStudy } from "./planner";
import { searchDocuments } from "./search";
import { collectItems, homeworkItems, plainText, SourceSnapshot } from "./sources";
import { subjectKeyOf } from "./subjects";
import { EntryData, INDEX_VERSION, SourceItem, SourceType } from "./types";

const NOW = new Date(2026, 11, 14, 10, 0);
const DAY = 86_400_000;
const generateObject = PapillonKit.intelligence.generateObject as jest.Mock;

const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const GARBAGE: unknown[] = [
  undefined,
  null,
  NaN,
  Infinity,
  -1,
  0,
  1e12,
  "",
  "   ",
  "x".repeat(5000),
  "<script>alert(1)</script>",
  true,
  [],
  [null, 3, "a", { quote: 5 }],
  {},
  { label: null, quote: null, emoji: 4, deadline: "jamais", amount: "beaucoup" },
];

const SUBJECTS = ["MATHEMATIQUES", "FRANCAIS", "ED.PHYSIQUE & SPORT.", "HISTOIRE-GEOGRAPHIE", "", "???", "ANGLAIS LV1"];

const item = (type: SourceType, id: string, text: string, subject?: string, date?: Date): SourceItem =>
  ({
    sourceType: type,
    sourceId: id,
    nodeKey: `${type}:${id}`,
    subjectKey: subjectKeyOf(subject),
    contentHash: `hash-${id}`,
    subject,
    title: text.slice(0, 20),
    text,
    date,
    computed: {},
  }) as SourceItem;

const isFiniteDeep = (value: unknown): boolean => {
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    return value.every(isFiniteDeep);
  }
  if (value && typeof value === "object") {
    return Object.values(value).every(isFiniteDeep);
  }
  return true;
};

describe("analyzers survive any model answer", () => {
  const types = Object.keys(SPECS) as SourceType[];

  it("sanitizes garbage into bounded, serialisable facts", () => {
    const next = random(7);
    for (const type of types) {
      const spec = SPECS[type];
      const source = item(type, "1", "Apporter le compas. Signer le carnet avant le 12/01. DS de maths jeudi.", "MATHEMATIQUES", NOW);
      for (let round = 0; round < 60; round++) {
        const raw: Record<string, unknown> = {};
        for (const key of [...Object.keys(spec.properties), "index", "extra"]) {
          raw[key] = GARBAGE[Math.floor(next() * GARBAGE.length)];
        }
        const facts = spec.sanitize(raw, source as never) as unknown as Record<string, unknown>;
        expect(() => JSON.stringify(facts)).not.toThrow();
        expect(isFiniteDeep(facts)).toBe(true);
        if (typeof facts.importance === "number") {
          expect(facts.importance).toBeGreaterThanOrEqual(0);
          expect(facts.importance).toBeLessThanOrEqual(3);
        }
        if (typeof facts.confidence === "number") {
          expect(facts.confidence).toBeGreaterThanOrEqual(0);
          expect(facts.confidence).toBeLessThanOrEqual(1);
        }
        const entry = toEntry(source as never, facts as never, "model", 0, NOW.getTime());
        expect(Number.isFinite(entry.importance)).toBe(true);
        expect(typeof entry.category).toBe("string");
      }
    }
  });

  it("never keeps an action whose quote is not in the text", () => {
    const source = item("news", "n", "Réunion parents-profs le 12 janvier.", undefined, NOW);
    const facts = SPECS.news.sanitize(
      {
        actions: [
          { type: "rendez-vous", label: "Réunion", quote: "Réunion parents-profs" },
          { type: "paiement", label: "Payer", quote: "payer 30 euros" },
        ],
      },
      source as never
    );
    expect(facts.actions.map(action => action.label)).toEqual(["Réunion"]);
  });

  it("falls back to rules for every source type on empty text", () => {
    for (const type of types) {
      const facts = SPECS[type].fallback(item(type, "1", "") as never);
      expect(isFiniteDeep(facts)).toBe(true);
    }
  });

  it("ignores malformed batches instead of crashing", async () => {
    const batch = [item("homework", "a", "Lire p.12", "FRANCAIS", NOW), item("homework", "b", "Ex 4", "MATHEMATIQUES", NOW)];
    const answers: unknown[] = [
      null,
      {},
      { items: null },
      { items: "oops" },
      { items: { index: 1 } },
      { items: [null, 3, "x", { index: "1" }, { index: 99 }, { index: 2, category: 42 }] },
    ];
    for (const answer of answers) {
      generateObject.mockResolvedValueOnce(answer as never);
      const result = await runBatch(homeworkSpec, batch as never, { examples: [] });
      expect(result.size).toBeLessThanOrEqual(2);
      for (const facts of result.values()) {
        expect(typeof facts.category).toBe("string");
      }
    }
  });

  it("reports a failed model call and lets the caller fall back", async () => {
    const record = jest.fn();
    generateObject.mockRejectedValueOnce(new Error("Context window exceeded") as never);
    await expect(runBatch(homeworkSpec, [item("homework", "a", "Ex 1")] as never, { examples: [], record })).rejects.toThrow();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ ok: false, error: expect.stringContaining("Context") }));
  });
});

describe("sources survive broken school data", () => {
  it("cleans hostile or broken HTML", () => {
    expect(plainText(undefined)).toBe("");
    expect(plainText("<p>Non fermé <b>gras")).toBe("Non fermé gras");
    expect(plainText("a &lt; b &amp;&amp; c")).toContain("&&");
    expect(plainText("<br><br><br>Texte<br/><br />")).toBe("Texte");
    const huge = "<div>" + "mot ".repeat(50_000) + "</div>";
    const startedAt = Date.now();
    expect(plainText(huge).length).toBeGreaterThan(0);
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });

  it("collects items from incomplete records without throwing", () => {
    const invalid = new Date("nope");
    const snapshot = {
      homeworks: [
        { id: "h1", subject: undefined, content: undefined, dueDate: invalid, isDone: false, attachments: undefined, evaluation: false, custom: false },
        { id: "h1", subject: "MATHS", content: "doublon", dueDate: NOW, isDone: false, attachments: [], evaluation: false, custom: false },
      ],
      grades: [{ subjects: [{ grades: undefined }, { grades: [{ id: "g", subjectName: undefined, givenAt: undefined, studentScore: undefined }] }] }],
      news: [{ id: "n", title: undefined, content: undefined, createdAt: "nope" }],
      threads: [{ chatId: "c", subject: "", messages: [{ id: "m", content: undefined, date: NOW }] }],
      attendance: [{ absences: undefined, punishments: [{ id: "p", givenAt: NOW }], observations: [{ id: "o", givenAt: NOW, sectionType: 99 }] }],
      courses: [],
      periods: [],
    } as unknown as SourceSnapshot;

    const items = collectItems(snapshot, NOW);
    expect(items.filter(entry => entry.nodeKey === "homework:h1")).toHaveLength(1);
    expect(items.map(entry => entry.sourceType).sort()).toEqual(["grade", "homework", "message", "news", "observation", "punishment"]);
    for (const entry of items) {
      expect(typeof entry.contentHash).toBe("string");
      expect(entry.date === undefined || Number.isFinite(entry.date.getTime())).toBe(true);
    }
  });

  it("keeps the content hash stable across runs", () => {
    const homework = { id: "h", subject: "MATHS", content: "<p>Ex 1</p>", dueDate: NOW, isDone: false, attachments: [], evaluation: false, custom: false, createdByAccount: "a" };
    expect(homeworkItems([homework])[0].contentHash).toBe(homeworkItems([{ ...homework }])[0].contentHash);
  });
});

describe("dates", () => {
  it("rejects days that do not exist", () => {
    expect(parseFrenchDate("avant le 31/02", NOW)).toBeUndefined();
    expect(parseFrenchDate("le 31 avril", NOW)).toBeUndefined();
    expect(parseFrenchDate("le 00/00", NOW)).toBeUndefined();
    expect(parseFrenchDate("le 29/02/2028", NOW)?.getDate()).toBe(29);
    expect(parseFrenchDate("le 29/02/2027", NOW)).toBeUndefined();
  });
});

const entryFor = (type: SourceType, id: string, subject: string, date: number, next: () => number): EntryData => ({
  nodeKey: `${type}:${id}`,
  sourceType: type,
  sourceId: id,
  subjectKey: subjectKeyOf(subject),
  contentHash: `hash-${id}`,
  engine: next() > 0.5 ? "model" : "rules",
  version: INDEX_VERSION,
  category: type === "homework" ? (next() > 0.8 ? "evaluation" : "exercice") : "info",
  importance: Math.floor(next() * 4),
  priority: 0,
  dueAt: date,
  payload: {
    facts: {
      ...SPECS[type].fallback(item(type, id, "DS fonctions dérivées chapitre 3", subject, new Date(date)) as never),
      topics: next() > 0.5 ? ["fonctions"] : ["Révolution française"],
    },
    computed: { done: next() > 0.7 },
    subject,
    title: `Élément ${id}`,
    date,
    text: "DS fonctions dérivées chapitre 3",
  },
  attempts: 0,
  indexedAt: NOW.getTime(),
});

const randomGraphInput = (size: number, seed: number) => {
  const next = random(seed);
  const types: SourceType[] = ["homework", "homework", "homework", "grade", "news", "message", "absence", "punishment", "observation"];
  const date = () => NOW.getTime() + Math.floor((next() - 0.5) * 60) * DAY;
  const entries = Array.from({ length: size }, (_, index) =>
    entryFor(types[index % types.length], String(index), SUBJECTS[Math.floor(next() * SUBJECTS.length)], date(), next)
  );
  const grades: Grade[] = entries
    .filter(entry => entry.sourceType === "grade")
    .map(entry => ({
      id: entry.sourceId,
      subjectId: entry.payload.subject ?? "",
      subjectName: entry.payload.subject ?? "",
      description: "DS fonctions",
      givenAt: new Date(entry.dueAt!),
      coefficient: next() > 0.9 ? 0 : 1 + Math.floor(next() * 3),
      outOf: { value: next() > 0.9 ? 0 : 20 },
      studentScore: next() > 0.85 ? { value: 0, disabled: true, status: "Abs" } : { value: Math.round(next() * 20) },
      averageScore: { value: 11 },
      createdByAccount: "a",
    }));
  const courses: Course[] = Array.from({ length: size / 2 }, (_, index) => {
    const from = new Date(date());
    from.setHours(8 + (index % 9), 0, 0, 0);
    return {
      id: `c${index}`,
      subject: SUBJECTS[index % SUBJECTS.length],
      type: CourseType.LESSON,
      from,
      to: new Date(from.getTime() + 3_600_000),
      room: "B12",
      teacher: index % 3 === 0 ? "M. DUPONT" : "",
      status: index % 11 === 0 ? CourseStatus.EVALUATED : undefined,
      createdByAccount: "a",
    } as Course;
  });
  return { entries, grades, courses, now: NOW };
};

describe("buildGraph on messy data", () => {
  it("only links nodes that exist and stays finite", () => {
    for (const seed of [1, 2, 3]) {
      const input = randomGraphInput(180, seed);
      const graph = buildGraph(input);
      const keys = new Set([...graph.entities.map(entity => entity.nodeKey), ...input.entries.map(entry => entry.nodeKey)]);
      for (const edge of graph.links) {
        expect(keys.has(edge.fromKey)).toBe(true);
        expect(keys.has(edge.toKey)).toBe(true);
        expect(edge.fromKey).not.toBe(edge.toKey);
        expect(edge.confidence).toBeGreaterThanOrEqual(0);
        expect(edge.confidence).toBeLessThanOrEqual(1);
        expect(edge.reason?.length).toBeGreaterThan(0);
      }
      for (const [key, priority] of graph.priorities) {
        expect(keys.has(key)).toBe(true);
        expect(Number.isFinite(priority)).toBe(true);
        expect(priority).toBeGreaterThanOrEqual(0);
        expect(priority).toBeLessThanOrEqual(100);
      }
      expect(isFiniteDeep(graph.entities.map(entity => entity.payload))).toBe(true);
      expect(new Set(graph.entities.map(entity => entity.nodeKey)).size).toBe(graph.entities.length);
      const linkIds = graph.links.map(edge => `${edge.fromKey}|${edge.relation}|${edge.toKey}`);
      expect(new Set(linkIds).size).toBe(linkIds.length);
    }
  });

  it("is deterministic", () => {
    const first = buildGraph(randomGraphInput(120, 9));
    const second = buildGraph(randomGraphInput(120, 9));
    expect(second.links).toEqual(first.links);
    expect(second.entities).toEqual(first.entities);
  });

  it("handles an empty account", () => {
    const graph = buildGraph({ entries: [], grades: [], courses: [], now: NOW });
    expect(graph.links).toEqual([]);
    expect(graph.ambiguous).toEqual([]);
  });

  it("ignores vectors of the wrong size or for unknown nodes", () => {
    const input = randomGraphInput(60, 4);
    const vectors = new Map<string, number[]>([
      [input.entries[0].nodeKey, [1, 0, 0]],
      [input.entries[1].nodeKey, [1, 0]],
      [input.entries[2].nodeKey, []],
      [input.entries[3].nodeKey, [NaN, NaN, NaN]],
      ["homework:ghost", [1, 0, 0]],
    ]);
    const graph = buildGraph({ ...input, vectors });
    for (const edge of graph.links) {
      expect(Number.isFinite(edge.confidence)).toBe(true);
    }
    expect(denseCosine([1, 0], [1, 0, 0])).toBe(0);
    expect(denseCosine([0, 0], [0, 0])).toBe(0);
  });

  it("ignores arbitrations that point to unknown evaluations", () => {
    const input = randomGraphInput(60, 5);
    const arbitrations = new Map<string, string | null>([
      [input.entries[0].nodeKey, "evaluation:ghost"],
      ["homework:ghost", null],
    ]);
    const graph = buildGraph({ ...input, arbitrations });
    expect(graph.links.some(edge => edge.toKey === "evaluation:ghost")).toBe(false);
  });

  it("indexes a whole school year quickly", () => {
    const input = randomGraphInput(1500, 11);
    const startedAt = Date.now();
    const graph = buildGraph(input);
    expect(graph.entities.length).toBeGreaterThan(0);
    expect(Date.now() - startedAt).toBeLessThan(4000);
  });
});

describe("planner, search and layout edge cases", () => {
  it("plans nothing without tasks and never plans negative time", () => {
    expect(planStudy([], new Map(), NOW).flatMap(day => day.tasks)).toEqual([]);
    const plan = planStudy(
      [
        { nodeKey: "a", label: "En retard", subjectKey: "maths", minutes: 30, dueAt: NOW.getTime() - 3 * DAY, kind: "homework", priority: 90 },
        { nodeKey: "b", label: "Zéro", subjectKey: "maths", minutes: 0, dueAt: NOW.getTime() + DAY, kind: "homework", priority: 10 },
        { nodeKey: "c", label: "Énorme", subjectKey: "maths", minutes: 10_000, dueAt: NOW.getTime() + 2 * DAY, kind: "revision", priority: 50 },
        { nodeKey: "d", label: "NaN", subjectKey: "maths", minutes: NaN, dueAt: NaN, kind: "homework", priority: NaN },
      ],
      new Map(),
      NOW
    );
    for (const day of plan) {
      expect(Number.isFinite(day.planned)).toBe(true);
      for (const task of day.tasks) {
        expect(task.minutes).toBeGreaterThan(0);
      }
    }
  });

  it("searches with special characters", () => {
    const docs = [{ nodeKey: "a", title: "DS (chap. 3)", text: "f(x) = 2x + 1 [fonctions] *important*" }];
    for (const query of ["(chap", "f(x)", "[fonctions]", "*", "\\", ".*", "é", "  "]) {
      expect(() => searchDocuments(query, docs)).not.toThrow();
    }
    expect(searchDocuments("fonctions", [])).toEqual([]);
  });

  it("lays out degenerate graphs", () => {
    expect([...new ForceLayout([], [], 10).result()]).toEqual([]);
    const single = new ForceLayout([{ id: "a" }], [{ from: "a", to: "a" }, { from: "a", to: "ghost" }], 50);
    single.step(100);
    const [point] = single.result().values();
    expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);

    const stacked = new ForceLayout(
      Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, anchor: "hub", mass: i === 0 ? 0 : 1 })),
      Array.from({ length: 29 }, (_, i) => ({ from: `n${i + 1}`, to: "n0", weight: 1000 })),
      120
    );
    stacked.step(200);
    const points = [...stacked.result().values()];
    expect(points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    const transform = fitTransform(bounds(points), 390, 700);
    expect(Number.isFinite(transform.scale) && transform.scale > 0).toBe(true);
    expect(Number.isFinite(fitTransform(bounds([]), 390, 700).scale)).toBe(true);
  });
});
