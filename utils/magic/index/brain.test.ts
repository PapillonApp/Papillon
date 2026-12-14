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

import { applyOverrides, SPECS, toEntry } from "./analyzers";
import { homeworkSpec } from "./analyzers/homework";
import { batches, runBatch } from "./analyzers/shared";
import { parseFrenchDate } from "./dates";
import { isStale, removable } from "./diff";
import { buildGraph } from "./linker";
import { dayLoad, evaluationStakes, gradeInsight, on20, priorityScore, subjectStats } from "./metrics";
import { homeworkItems, newsItems, plainText } from "./sources";
import { subjectKeyOf, topicKeyOf } from "./subjects";
import { EntryData, FactsBySource, HomeworkFacts, INDEX_VERSION, SourceItem, SourceType } from "./types";

const NOW = new Date(2026, 11, 14, 10, 0);
const at = (day: number, hours = 8) => new Date(2026, 11, day, hours, 0);

const homeworkFacts = (overrides: Partial<HomeworkFacts> = {}): HomeworkFacts => ({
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

const homeworkEntry = (id: string, subject: string, due: Date, facts: HomeworkFacts, done = false): EntryData<"homework"> => ({
  nodeKey: `homework:${id}`,
  sourceType: "homework",
  sourceId: id,
  subjectKey: subjectKeyOf(subject),
  contentHash: `hash-${id}`,
  engine: "model",
  version: INDEX_VERSION,
  category: facts.category,
  importance: facts.importance,
  priority: 0,
  dueAt: due.getTime(),
  payload: { facts, computed: { done }, subject, date: due.getTime() },
  attempts: 0,
  indexedAt: NOW.getTime(),
});

const grade = (id: string, subject: string, value: number, givenAt: Date, coefficient = 1, description = ""): Grade => ({
  id,
  subjectId: subject,
  subjectName: subject,
  description,
  givenAt,
  coefficient,
  outOf: { value: 20 },
  studentScore: { value },
  averageScore: { value: 11 },
  minScore: { value: 4 },
  maxScore: { value: 18 },
  createdByAccount: "account",
});

const gradeEntry = (g: Grade, facts: FactsBySource["grade"]): EntryData<"grade"> => ({
  nodeKey: `grade:${g.id}`,
  sourceType: "grade",
  sourceId: g.id,
  subjectKey: subjectKeyOf(g.subjectName),
  contentHash: `hash-${g.id}`,
  engine: "model",
  version: INDEX_VERSION,
  category: facts.evaluationType,
  importance: 1,
  priority: 0,
  payload: { facts, computed: {}, subject: g.subjectName, title: g.description, date: g.givenAt!.getTime() },
  attempts: 0,
  indexedAt: NOW.getTime(),
});

const course = (subject: string, from: Date, hours = 1, status?: CourseStatus): Course => ({
  id: `${subject}-${from.getTime()}`,
  subject,
  type: CourseType.LESSON,
  from,
  to: new Date(from.getTime() + hours * 3_600_000),
  status,
  teacher: "M. Martin",
  room: "B204",
  createdByAccount: "account",
});

describe("subjectKeyOf", () => {
  it("gives every Pronote spelling of a subject the same key", () => {
    expect(subjectKeyOf("ED.PHYSIQUE & SPORT.")).toBe("eps");
    expect(subjectKeyOf("Éducation Physique & Sportive")).toBe("eps");
    expect(subjectKeyOf("MATHEMATIQUES")).toBe("maths");
    expect(subjectKeyOf("Mathématiques")).toBe("maths");
    expect(subjectKeyOf("PHYSIQUE-CHIMIE")).toBe("physiquechimie");
    expect(subjectKeyOf("HISTOIRE-GEOGRAPHIE")).toBe("histoiregeo");
    expect(subjectKeyOf("ANGLAIS LV1")).toBe("anglais");
  });

  it("keeps neighbouring subjects apart", () => {
    expect(subjectKeyOf("Histoire des arts")).toBe("histoiredesarts");
    expect(subjectKeyOf("Maths expertes")).toBe("mathsexpertes");
    expect(subjectKeyOf("Géométrie")).not.toBe("histoiregeo");
  });

  it("merges topic spellings", () => {
    expect(topicKeyOf("maths", "Les fonctions")).toBe(topicKeyOf("maths", "fonction"));
  });
});

describe("metrics", () => {
  it("scales a grade to 20", () => {
    expect(on20({ value: 7 }, { value: 10 })).toBe(14);
    expect(on20({ value: 7, status: "Absent" }, { value: 10 })).toBeUndefined();
  });

  it("puts urgent, important, unfinished work first", () => {
    const urgent = priorityScore({ importance: 3, difficulty: 4, daysLeft: 1, done: false, evaluationCoefficient: 2 });
    const later = priorityScore({ importance: 1, difficulty: 2, daysLeft: 10, done: false });
    expect(urgent).toBeGreaterThan(later);
    expect(priorityScore({ importance: 3, difficulty: 5, daysLeft: 0, done: true })).toBe(0);
  });

  it("computes weighted average, trend and fragility", () => {
    const stats = subjectStats([
      grade("a", "MATHS", 14, at(1), 1),
      grade("b", "MATHS", 10, at(5), 2),
      grade("c", "MATHS", 8, at(9), 1),
    ]);
    expect(stats.average).toBe(10.5);
    expect(stats.trend).toBeLessThan(0);
    expect(stats.fragility).toBeGreaterThan(0);
    expect(stats.medianCoefficient).toBe(1);
  });

  it("measures the impact of one grade", () => {
    const grades = [grade("a", "MATHS", 10, at(1)), grade("b", "MATHS", 18, at(5))];
    const insight = gradeInsight(grades[1], grades);
    expect(insight.deltaOwn).toBe(8);
    expect(insight.impact).toBe(4);
    expect(insight.deltaClass).toBe(7);
    expect(insight.surprise).toBe(true);
  });

  it("bounds the stakes of an evaluation", () => {
    const stakes = evaluationStakes(2, subjectStats([grade("a", "MATHS", 12, at(1), 2)]))!;
    expect(stakes.down).toBe(-6);
    expect(stakes.up).toBe(4);
  });

  it("rates a heavy day as busy", () => {
    expect(dayLoad({ courseMinutes: 480, evaluations: 2, homeworkMinutes: 120 })).toBe(100);
    expect(dayLoad({ courseMinutes: 120, evaluations: 0, homeworkMinutes: 0 })).toBe(10);
  });
});

describe("dates", () => {
  it("reads numeric and written French dates around the reference", () => {
    expect(parseFrenchDate("à rendre le 18/12", NOW)?.getDate()).toBe(18);
    const january = parseFrenchDate("réunion le 3 janvier", NOW)!;
    expect(january.getFullYear()).toBe(2027);
    expect(january.getMonth()).toBe(0);
    expect(parseFrenchDate("bientôt", NOW)).toBeUndefined();
  });
});

describe("sources", () => {
  it("cleans HTML", () => {
    expect(plainText("<p>Exercice&nbsp;4 <b>p.42</b></p><br/>Ok")).toBe("Exercice 4 p.42\nOk");
  });

  it("changes the hash when the content changes", () => {
    const base = { id: "1", subject: "MATHS", dueDate: at(16), isDone: false, attachments: [], evaluation: false, custom: false, createdByAccount: "a" };
    const [first] = homeworkItems([{ ...base, content: "Ex 1" }]);
    const [same] = homeworkItems([{ ...base, content: "Ex 1", isDone: true }]);
    const [changed] = homeworkItems([{ ...base, content: "Ex 2" }]);
    expect(same.contentHash).toBe(first.contentHash);
    expect(changed.contentHash).not.toBe(first.contentHash);
    expect(first.subjectKey).toBe("maths");
  });
});

const homeworkItem = (text: string): SourceItem<"homework"> =>
  homeworkItems([
    { id: "h", subject: "MATHEMATIQUES", content: text, dueDate: at(16), isDone: false, attachments: [], evaluation: false, custom: false, createdByAccount: "a" },
  ])[0];

describe("analyzers", () => {
  it("only takes the six fields it asks the model for, and clamps them", () => {
    const item = homeworkItem("Apporter votre compas. Faire les exercices 3 et 4 page 42.");
    const facts = homeworkSpec.sanitize(
      {
        category: "nimporte",
        evaluationType: "ds",
        difficulty: 9,
        effortMinutes: 2,
        importance: 2,
        topics: ["géométrie", "géométrie", "  ", "angles", "triangles"],
        bag: [{ emoji: "📘", label: "Livre", quote: "Apporter le livre" }],
        actions: [{ type: "signature", label: "Signer", quote: "signer le carnet" }],
        confidence: 4,
      },
      item
    );
    expect(facts.category).toBe("exercice");
    expect(facts.evaluationType).toBe("ds");
    expect(facts.graded).toBe(true);
    expect(facts.difficulty).toBe(5);
    expect(facts.effortMinutes).toBe(5);
    expect(facts.topics).toEqual(["géométrie", "angles"]);
    expect(facts.bag).toEqual([]);
    expect(facts.actions).toEqual([]);
    expect(facts.confidence).toBe(0.8);
    expect(facts.summary).toBe("Apporter votre compas. Faire les exercices 3 et 4 page 42.");
    expect(Object.keys(homeworkSpec.properties).sort()).toEqual(["category", "difficulty", "effortMinutes", "evaluationType", "importance", "topics"]);
  });

  it("only sends homework that is not past to the model", () => {
    const now = at(16, 10);
    expect(homeworkSpec.modelWorthy?.({ ...homeworkItem("Ex 1"), date: at(16, 8) }, now)).toBe(true);
    expect(homeworkSpec.modelWorthy?.({ ...homeworkItem("Ex 1"), date: at(20) }, now)).toBe(true);
    expect(homeworkSpec.modelWorthy?.({ ...homeworkItem("Ex 1"), date: at(10) }, now)).toBe(false);
    for (const type of ["absence", "punishment", "observation"] as const) {
      expect(SPECS[type].modelWorthy?.({} as never, now)).toBe(false);
    }
  });

  it("falls back to rules without the model", () => {
    const facts = homeworkSpec.fallback(homeworkItem("DS sur les fonctions, réviser le chapitre 3"));
    expect(facts.category).toBe("evaluation");
    expect(facts.evaluationType).toBe("ds");
    expect(facts.importance).toBe(3);
  });

  it("splits work by batch size and prompt budget", () => {
    const items = Array.from({ length: 7 }, (_, index) => homeworkItem(`Exercice ${index}`));
    expect(batches([...items, ...items], homeworkSpec).map(batch => batch.length)).toEqual([8, 6]);
    const wide = { ...homeworkSpec, batchSize: 10, describe: () => "x".repeat(2500) };
    expect(batches(items.slice(0, 5), wide).map(batch => batch.length)).toEqual([2, 2, 1]);
  });

  it("maps model answers back by index", async () => {
    const items = [homeworkItem("Lire le chapitre 2"), { ...homeworkItem("Apporter la calculatrice"), nodeKey: "homework:other" }];
    (PapillonKit.intelligence.generateObject as jest.Mock).mockResolvedValueOnce({
      items: [
        { index: 2, category: "materiel", evaluationType: "aucun", difficulty: 1, effortMinutes: 5, importance: 1, topics: [], summary: "", confidence: 0.9 },
        { index: 1, category: "lecture", evaluationType: "aucun", difficulty: 2, effortMinutes: 20, importance: 1, topics: ["chapitre 2"], summary: "", confidence: 0.9 },
        { index: 7, category: "projet" },
      ],
    } as never);
    const result = await runBatch(homeworkSpec, items, { examples: [] });
    expect(result.get(items[0].nodeKey)?.category).toBe("lecture");
    expect(result.get("homework:other")?.category).toBe("materiel");
    expect(result.size).toBe(2);
  });

  it("lets the student's corrections win", () => {
    const facts = applyOverrides<"homework">(homeworkFacts({ difficulty: 2 }), { difficulty: 5, unknown: 1, importance: "x" });
    expect(facts.difficulty).toBe(5);
    expect(facts.importance).toBe(1);
  });

  it("builds an entry for every source type", () => {
    const types = Object.keys(SPECS) as SourceType[];
    for (const type of types) {
      const item = { ...homeworkItem("texte"), sourceType: type, nodeKey: `${type}:1`, computed: {} } as SourceItem;
      const entry = toEntry(item, SPECS[type].fallback(item as never), "rules", 0, NOW.getTime());
      expect(entry.sourceType).toBe(type);
      expect(typeof entry.category).toBe("string");
    }
  });
});

describe("diff", () => {
  const item = homeworkItem("Ex 1");
  const entry = { ...homeworkEntry("h", "MATHEMATIQUES", at(16), homeworkFacts()), contentHash: item.contentHash, nodeKey: item.nodeKey };

  it("reanalyses only what changed", () => {
    expect(isStale(undefined, item, true)).toBe(true);
    expect(isStale(entry, item, true)).toBe(false);
    expect(isStale({ ...entry, contentHash: "old" }, item, true)).toBe(true);
    expect(isStale({ ...entry, version: INDEX_VERSION - 1 }, item, true)).toBe(true);
    expect(isStale({ ...entry, engine: "rules", attempts: 1 }, item, true)).toBe(true);
    expect(isStale({ ...entry, engine: "rules", attempts: 3 }, item, true)).toBe(false);
    expect(isStale({ ...entry, engine: "rules", attempts: 1 }, item, false)).toBe(false);
  });

  it("removes deleted homework but keeps history outside the window", () => {
    const now = NOW.getTime();
    expect(removable(entry, new Set([entry.nodeKey]), now)).toBe(false);
    expect(removable(entry, new Set(), now)).toBe(true);
    const old = { ...entry, dueAt: now - 40 * 86_400_000 };
    expect(removable(old, new Set(), now)).toBe(false);
    const ancient = { ...entry, dueAt: now - 200 * 86_400_000 };
    expect(removable(ancient, new Set([entry.nodeKey]), now)).toBe(true);
  });
});

describe("buildGraph", () => {
  const announcement = homeworkEntry("ds", "MATHEMATIQUES", at(17), homeworkFacts({ category: "evaluation", evaluationType: "ds", importance: 3, difficulty: 4, topics: ["fonctions"] }));
  const revision = homeworkEntry("rev", "Mathématiques", at(15), homeworkFacts({ category: "revision", topics: ["Les fonctions"], effortMinutes: 45 }));
  const unrelated = homeworkEntry("fr", "FRANCAIS", at(15), homeworkFacts({ category: "lecture" }));
  const old = grade("g0", "MATHEMATIQUES", 9, at(1), 2, "DS fonctions affines");
  const strong = grade("g2", "MATHEMATIQUES", 16, at(3), 1, "Interro probabilités");
  const courses = [course("MATHEMATIQUES", at(15, 9)), course("MATHEMATIQUES", at(17, 8), 2, CourseStatus.EVALUATED), course("FRANCAIS", at(15, 10))];

  it("links homework, evaluations and subjects", () => {
    const graph = buildGraph({
      entries: [
        announcement,
        revision,
        unrelated,
        gradeEntry(old, { evaluationType: "ds", topics: ["fonctions"], confidence: 0.9 }),
        gradeEntry(strong, { evaluationType: "interro", topics: ["probabilités"], confidence: 0.9 }),
      ],
      grades: [old, strong],
      courses,
      now: NOW,
    });

    const evaluation = graph.entities.find(entity => entity.nodeKey === "eval:maths:2026-12-17")!;
    expect(evaluation.status).toBe("upcoming");
    expect(evaluation.payload.preparation).toEqual({ total: 1, remaining: 1, remainingMinutes: 45 });
    expect(evaluation.payload.coefficient).toBe(2);
    expect(evaluation.payload.weakTopics).toEqual(["fonctions"]);

    const relation = (from: string, to: string) => graph.links.find(link => link.fromKey === from && link.toKey === to)?.relation;
    expect(relation("homework:ds", evaluation.nodeKey)).toBe("mentions");
    expect(relation("homework:rev", evaluation.nodeKey)).toBe("prepares");
    expect(relation("homework:fr", evaluation.nodeKey)).toBeUndefined();
    expect(relation("homework:rev", "subject:maths")).toBe("about_subject");

    const subject = graph.entities.find(entity => entity.nodeKey === "subject:maths")!;
    expect(subject.payload.teachers).toEqual(["M. Martin"]);
    expect(subject.payload.nextEvaluation).toBe(evaluation.nodeKey);
    expect(graph.entities.some(entity => entity.kind === "topic" && entity.status === "weak")).toBe(true);
    expect(graph.priorities.get("homework:rev")!).toBeGreaterThan(graph.priorities.get("homework:fr")!);
  });

  it("attaches a new grade to its evaluation", () => {
    const result = grade("g1", "MATHEMATIQUES", 15, at(18), 2, "DS fonctions");
    const graph = buildGraph({
      entries: [announcement, gradeEntry(result, { evaluationType: "ds", topics: ["fonctions"], confidence: 0.9 })],
      grades: [old, result],
      courses,
      now: at(19, 10),
    });
    const evaluation = graph.entities.find(entity => entity.nodeKey === "eval:maths:2026-12-17")!;
    expect(evaluation.status).toBe("graded");
    expect((evaluation.payload.result as { value: number }).value).toBe(15);
    expect(graph.links.some(link => link.fromKey === evaluation.nodeKey && link.toKey === "grade:g1" && link.relation === "graded_by")).toBe(true);
  });

  it("asks the model only when the link is unclear, then uses its answer", () => {
    const second = homeworkEntry("ds2", "MATHEMATIQUES", at(18), homeworkFacts({ category: "evaluation", evaluationType: "interro", topics: ["probabilités"] }));
    const vague = homeworkEntry("vague", "MATHEMATIQUES", at(16), homeworkFacts({ category: "revision", summary: "Réviser pour l'évaluation" }));
    const input = { entries: [announcement, second, vague], grades: [], courses: [], now: NOW };

    const first = buildGraph(input);
    expect(first.ambiguous.map(item => item.nodeKey)).toEqual(["homework:vague"]);
    expect(first.ambiguous[0].candidates).toHaveLength(2);

    const resolved = buildGraph({ ...input, arbitrations: new Map([["homework:vague", "eval:maths:2026-12-18"]]) });
    const link = resolved.links.find(item => item.fromKey === "homework:vague" && item.relation === "prepares")!;
    expect(link.toKey).toBe("eval:maths:2026-12-18");
    expect(link.method).toBe("model");
  });

  it("links an absence to the courses and homework it missed", () => {
    const absence: EntryData<"absence"> = {
      nodeKey: "absence:a",
      sourceType: "absence",
      sourceId: "a",
      subjectKey: "autre",
      contentHash: "x",
      engine: "rules",
      version: INDEX_VERSION,
      category: "maladie",
      importance: 2,
      priority: 0,
      payload: {
        facts: { reasonCategory: "maladie", summary: "", confidence: 0.5 },
        computed: { from: at(15, 7).getTime(), to: at(15, 18).getTime(), needsJustification: true, minutesMissed: 180 },
        date: at(15, 7).getTime(),
      },
      attempts: 0,
      indexedAt: NOW.getTime(),
    };
    const graph = buildGraph({ entries: [absence, revision], grades: [], courses, now: NOW });
    const missed = graph.links.filter(link => link.fromKey === "absence:a" && link.relation === "missed").map(link => link.toKey);
    expect(missed).toEqual(expect.arrayContaining(["subject:maths", "subject:francais", "homework:rev"]));
    expect((graph.entities.find(entity => entity.kind === "student")!.payload as { unjustifiedAbsences: number }).unjustifiedAbsences).toBe(1);
  });

  it("uses vectors for related items when they are available", () => {
    const a = homeworkEntry("a", "MATHEMATIQUES", at(20), homeworkFacts());
    const b = homeworkEntry("b", "MATHEMATIQUES", at(21), homeworkFacts());
    const c = homeworkEntry("c", "MATHEMATIQUES", at(22), homeworkFacts());
    const vectors = new Map([
      ["homework:a", [1, 0, 0]],
      ["homework:b", [0.95, 0.05, 0]],
      ["homework:c", [0, 1, 0]],
    ]);
    const graph = buildGraph({ entries: [a, b, c], grades: [], courses: [], now: NOW, vectors });
    const related = graph.links.filter(link => link.relation === "related");
    expect(related.some(link => link.fromKey === "homework:a" && link.toKey === "homework:b")).toBe(true);
    expect(related.some(link => link.toKey === "homework:c" || link.fromKey === "homework:c")).toBe(false);
  });
});

describe("news", () => {
  it("extracts quoted actions only", () => {
    const [item] = newsItems([
      { id: "n", title: "Sortie", content: "<p>Merci de signer l'autorisation avant le 18/12.</p>", createdAt: NOW, acknowledged: false, attachments: [], author: "Direction", category: "", createdByAccount: "a" },
    ]);
    const facts = SPECS.news.sanitize(
      {
        category: "sortie",
        audience: "parents",
        importance: 3,
        actions: [
          { type: "signature", label: "Signer l'autorisation", quote: "signer l'autorisation", deadline: "18/12" },
          { type: "paiement", label: "Payer 10 €", quote: "payer 10 euros" },
        ],
        events: [{ label: "Sortie", quote: "inventé" }],
        summary: "Signe l'autorisation de sortie.",
        confidence: 0.9,
      },
      item
    );
    expect(facts.actions).toEqual([{ type: "signature", label: "Signer l'autorisation", quote: "signer l'autorisation", deadline: "18/12" }]);
    expect(facts.events).toEqual([]);
    expect(facts.audience).toBe("parents");
  });
});
