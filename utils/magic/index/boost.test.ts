import { describe, expect, it, jest } from "@jest/globals";

jest.mock("@getpapillon/papillonkit", () => ({
  intelligence: {
    getAvailability: () => ({ status: "available", supportsLocale: true }),
    generateObject: jest.fn(),
  },
}));

import { Grade } from "@/services/shared/grade";
import { Course, CourseType } from "@/services/shared/timetable";

import { earliestDate, SPECS, toEntry } from "./analyzers";
import { LexicalIndex, tokenize } from "./lexical";
import { buildGraph, teacherKeyOf } from "./linker";
import { dayCapacity, planStudy } from "./planner";
import { searchDocuments } from "./search";
import { newsItems } from "./sources";
import { subjectKeyOf } from "./subjects";
import { EntryData, HomeworkFacts, INDEX_VERSION, SourceType } from "./types";

const NOW = new Date(2026, 11, 14, 10, 0);
const at = (day: number, hours = 8) => new Date(2026, 11, day, hours, 0);

const facts = (overrides: Partial<HomeworkFacts> = {}): HomeworkFacts => ({
  category: "exercice",
  evaluationType: "aucun",
  graded: false,
  difficulty: 2,
  effortMinutes: 30,
  importance: 1,
  returnFormat: "aucun",
  needsComputer: false,
  needsPrinting: false,
  workMode: "seul",
  resources: [],
  topics: [],
  skills: [],
  nextStep: "",
  bag: [],
  actions: [],
  summary: "",
  language: "fr",
  confidence: 0.8,
  ...overrides,
});

const homework = (id: string, subject: string, due: Date, text: string, overrides: Partial<HomeworkFacts> = {}): EntryData => ({
  nodeKey: `homework:${id}`,
  sourceType: "homework",
  sourceId: id,
  subjectKey: subjectKeyOf(subject),
  contentHash: id,
  engine: "model",
  version: INDEX_VERSION,
  category: overrides.category ?? "exercice",
  importance: 1,
  priority: 0,
  dueAt: due.getTime(),
  payload: { facts: facts(overrides), computed: { done: false }, subject, text, date: due.getTime() },
  attempts: 0,
  indexedAt: NOW.getTime(),
});

const entry = (type: SourceType, id: string, payload: Partial<EntryData["payload"]>, subject = "autre"): EntryData => ({
  nodeKey: `${type}:${id}`,
  sourceType: type,
  sourceId: id,
  subjectKey: subjectKeyOf(subject),
  contentHash: id,
  engine: "model",
  version: INDEX_VERSION,
  category: "info",
  importance: 1,
  priority: 0,
  payload: { facts: {} as never, computed: {}, ...payload },
  attempts: 0,
  indexedAt: NOW.getTime(),
});

const course = (subject: string, from: Date, teacher: string): Course => ({
  id: `${subject}-${from.getTime()}`,
  subject,
  type: CourseType.LESSON,
  from,
  to: new Date(from.getTime() + 3_600_000),
  teacher,
  room: "B12",
  createdByAccount: "a",
});

const grade = (id: string, value: number, coefficient: number): Grade => ({
  id,
  subjectId: "maths",
  subjectName: "MATHEMATIQUES",
  description: "Interro",
  givenAt: at(2),
  coefficient,
  outOf: { value: 20 },
  studentScore: { value },
  createdByAccount: "a",
});

describe("lexical", () => {
  it("ignores stop words, accents and plurals", () => {
    expect(tokenize("Les fonctions AFFINES et l'équation")).toEqual(["fonction", "affin", "equa"]);
  });

  it("scores close texts higher than unrelated ones", () => {
    const index = new LexicalIndex(
      new Map([
        ["a", "Réviser les fonctions affines pour le DS"],
        ["b", "DS sur les fonctions affines et linéaires"],
        ["c", "Lire le chapitre 4 du roman"],
      ])
    );
    expect(index.similarity("a", "b")).toBeGreaterThan(index.similarity("a", "c"));
    expect(index.similarity("a", "c")).toBe(0);
  });
});

describe("search", () => {
  const docs = [
    { nodeKey: "1", title: "DS de maths", subtitle: "evaluation", text: "fonctions affines" },
    { nodeKey: "2", title: "Sortie au musée", subtitle: "news", text: "signer l'autorisation", priority: 80 },
    { nodeKey: "3", title: "Lecture", subtitle: "homework", text: "chapitre 4 du roman" },
  ];

  it("finds by words and exact phrases", () => {
    const results = searchDocuments("autorisation de sortie", docs);
    expect(results[0].nodeKey).toBe("2");
    expect(searchDocuments("fonctions affines", docs)[0].exact).toBe(true);
  });

  it("blends semantic similarity when vectors exist", () => {
    const vectors = new Map([
      ["1", [1, 0]],
      ["3", [0, 1]],
    ]);
    const results = searchDocuments("contrôle mathématiques", docs, { vectors, queryVector: [1, 0] });
    expect(results[0].nodeKey).toBe("1");
    expect(results[0].semantic).toBeCloseTo(1);
  });

  it("returns nothing for a one-letter query", () => {
    expect(searchDocuments("a", docs)).toEqual([]);
  });
});

describe("planner", () => {
  it("gives less time on heavy days and none late at night", () => {
    expect(dayCapacity(at(15).getTime(), 0, NOW)).toBe(75);
    expect(dayCapacity(at(15).getTime(), 100, NOW)).toBe(35);
    expect(dayCapacity(at(19).getTime(), 0, NOW)).toBe(120);
    expect(dayCapacity(at(14).getTime(), 0, new Date(2026, 11, 14, 22, 0))).toBe(0);
  });

  it("schedules homework before its due date and spreads revision", () => {
    const days = planStudy(
      [
        { nodeKey: "h", label: "Exercices", subjectKey: "maths", minutes: 100, dueAt: at(17).getTime(), kind: "homework", priority: 50 },
        { nodeKey: "e", label: "Réviser", subjectKey: "maths", minutes: 60, dueAt: at(18).getTime(), kind: "revision", priority: 80 },
      ],
      new Map(),
      NOW
    );
    const byDay = new Map(days.map(day => [new Date(day.date).getDate(), day]));
    const homeworkMinutes = days.flatMap(day => day.tasks).filter(task => task.nodeKey === "h").reduce((sum, task) => sum + task.minutes, 0);
    expect(homeworkMinutes).toBe(100);
    expect(byDay.get(17)?.tasks.some(task => task.nodeKey === "h")).toBeFalsy();
    const revisionDays = days.filter(day => day.tasks.some(task => task.nodeKey === "e")).map(day => new Date(day.date).getDate());
    expect(revisionDays).toEqual([15, 16, 17]);
  });

  it("flags overdue work and overloaded days", () => {
    const days = planStudy(
      [{ nodeKey: "late", label: "En retard", subjectKey: "maths", minutes: 200, dueAt: at(14, 0).getTime(), kind: "homework", priority: 90 }],
      new Map(),
      NOW
    );
    expect(days[0].tasks[0].late).toBe(true);
    expect(days[0].overload).toBe(true);
  });
});

describe("deadlines", () => {
  it("dates news and messages from their quoted deadlines", () => {
    expect(new Date(earliestDate(["avant le 18/12", "le 16 décembre", undefined], NOW)!).getDate()).toBe(16);
    const [item] = newsItems([
      { id: "n", title: "Sortie", content: "Signer avant le 18/12", createdAt: NOW, acknowledged: false, attachments: [], author: "", category: "", createdByAccount: "a" },
    ]);
    const entryData = toEntry(
      item,
      { ...SPECS.news.fallback(item), actions: [{ type: "signature", label: "Signer", quote: "Signer", deadline: "18/12" }] },
      "model",
      0,
      NOW.getTime()
    );
    expect(new Date(entryData.dueAt!).getDate()).toBe(18);
    expect(entryData.payload.text).toContain("Signer avant");
  });
});

describe("graph boost", () => {
  const ds = homework("ds", "MATHEMATIQUES", at(18), "DS sur les fonctions affines", { category: "evaluation", evaluationType: "ds", difficulty: 4 });
  const revision = homework("rev", "MATHEMATIQUES", at(16), "Réviser les fonctions affines du chapitre 3", { category: "exercice" });
  const twin = homework("twin", "MATHEMATIQUES", at(16), "Réviser les fonctions affines du chapitre 3", { category: "exercice" });
  const courses = [course("MATHEMATIQUES", at(15, 9), "M. DUPONT"), course("MATHEMATIQUES", at(16, 9), "M. DUPONT")];
  const message = entry("message", "m", { title: "Rappel", text: "Bonjour", computed: { author: "DUPONT J." } });

  const graph = buildGraph({
    entries: [ds, revision, twin, message],
    grades: [grade("g1", 10, 1), grade("g2", 14, 1)],
    courses,
    now: NOW,
  });
  const find = (from: string, relation: string) => graph.links.find(link => link.fromKey === from && link.relation === relation);

  it("explains every link", () => {
    expect(graph.links.length).toBeGreaterThan(0);
    expect(graph.links.every(link => typeof link.reason === "string" && link.reason.length > 0)).toBe(true);
  });

  it("links homework to an evaluation by shared words", () => {
    const prepares = find("homework:rev", "prepares")!;
    expect(prepares.toKey).toBe("eval:maths:2026-12-18");
    expect(prepares.method).toBe("lexical");
    expect(prepares.reason).toContain("Mots communs");
  });

  it("detects duplicated homework and ignores it in the workload", () => {
    expect(find("homework:twin", "duplicate")?.toKey).toBe("homework:rev");
    expect(graph.priorities.get("homework:twin")).toBe(0);
    const student = graph.entities.find(entity => entity.kind === "student")!;
    expect(student.payload.duplicates).toBe(1);
  });

  it("creates teachers and recognises their messages", () => {
    const teacher = graph.entities.find(entity => entity.kind === "teacher")!;
    expect(teacher.nodeKey).toBe(teacherKeyOf("M. DUPONT"));
    expect(teacher.payload.subjects).toEqual(["maths"]);
    expect(teacher.payload.messages).toBe(1);
    expect(graph.links.some(link => link.fromKey === "subject:maths" && link.toKey === teacher.nodeKey && link.relation === "taught_by")).toBe(true);
    expect(find("message:m", "sent_by")?.toKey).toBe(teacher.nodeKey);
  });

  it("computes the score needed for the next targets", () => {
    const subject = graph.entities.find(entity => entity.nodeKey === "subject:maths")!;
    const targets = subject.payload.targets as { target: number; needed: number; reachable: boolean }[];
    expect(targets.map(target => target.target)).toEqual([12, 13, 14]);
    expect(targets[1].needed).toBe(15);
    expect(targets.every(target => target.reachable)).toBe(true);
  });

  it("builds a study plan with revision before the evaluation", () => {
    const plans = graph.entities.filter(entity => entity.kind === "plan");
    const tasks = plans.flatMap(plan => (plan.payload.tasks as { nodeKey: string; kind: string }[]));
    expect(tasks.some(task => task.kind === "revision" && task.nodeKey === "eval:maths:2026-12-18")).toBe(true);
    expect(tasks.some(task => task.nodeKey === "homework:twin")).toBe(false);
  });
});
