import { Grade } from "@/services/shared/grade";
import { Course, CourseStatus } from "@/services/shared/timetable";

import { dayKeyOf, daysBetween, parseFrenchDate, startOfDay } from "./dates";
import {
  dayLoad,
  evaluationStakes,
  gradeInsight,
  GradeInsight,
  priorityScore,
  subjectStats,
  SubjectStats,
} from "./metrics";
import { denseCosine, LexicalIndex } from "./lexical";
import { planStudy, PlanTaskInput } from "./planner";
import { subjectKeyOf, topicKeyOf } from "./subjects";
import { gearForSubject, normalize } from "./text";
import { EntityData, EntryData, EvaluationType, FactsBySource, LinkData, Relation } from "./types";

export type GraphInput = {
  entries: EntryData[];
  grades: Grade[];
  courses: Course[];
  now: Date;
  vectors?: Map<string, number[]>;
  arbitrations?: Map<string, string | null>;
};

export type Ambiguity = {
  nodeKey: string;
  text: string;
  candidates: { key: string; title: string; date: number }[];
};

export type GraphOutput = {
  entities: EntityData[];
  links: LinkData[];
  priorities: Map<string, number>;
  ambiguous: Ambiguity[];
};

const PREPARE_WINDOW_DAYS = 14;
const GRADE_WINDOW_DAYS = 3;
const RELATED_THRESHOLD = 0.82;
const LEXICAL_PREPARE_THRESHOLD = 0.35;
const LEXICAL_RELATED_THRESHOLD = 0.45;
const DUPLICATE_THRESHOLD = 0.85;

const TYPE_LABELS: Record<string, string> = {
  ds: "le DS",
  interro: "l'interro",
  controle: "le contrôle",
  oral: "l'oral",
  qcm: "le QCM",
  examen_blanc: "l'examen blanc",
  dm: "le DM",
  aucun: "l'évaluation",
};

const describeType = (type?: string) => TYPE_LABELS[type ?? "aucun"] ?? "l'évaluation";
const formatDay = (date: number) => new Date(date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const percent = (value: number) => `${Math.round(value * 100)} %`;

export const teacherKeyOf = (name: string) => `teacher:${normalize(name).replace(/\b(m|mme|mlle|mr|monsieur|madame)\b/g, "").trim().replace(/\s+/g, "-")}`;

const lastNameOf = (name: string) =>
  normalize(name)
    .split(" ")
    .filter(word => word.length > 2 && !["mme", "mlle", "monsieur", "madame"].includes(word))
    .sort((a, b) => b.length - a.length)[0];

const documentOf = (entry: EntryData) => {
  const facts = entry.payload.facts as { summary?: string; topics?: string[] };
  return [entry.payload.title, entry.payload.text, facts.summary, ...(facts.topics ?? [])].filter(Boolean).join(" ");
};
const ANNOUNCED_TYPES: EvaluationType[] = ["ds", "interro", "controle", "oral", "qcm", "examen_blanc"];
const EVAL_WORDS = /\b(ds|devoir surveille|controle|interro|interrogation|evaluation|examen|bac blanc|brevet blanc|reviser|revision|revisions)\b/;

type Evaluation = {
  key: string;
  subjectKey: string;
  date: number;
  types: EvaluationType[];
  sources: string[];
  courseIds: string[];
  topics: Map<string, string>;
  grade?: { nodeKey: string; insight: GradeInsight; coefficient: number };
};

const facts = <T extends keyof FactsBySource>(entry: EntryData, type: T): FactsBySource[T] | undefined =>
  entry.sourceType === type ? (entry.payload.facts as FactsBySource[T]) : undefined;

const mostFrequent = (values: (string | undefined)[], limit: number) => {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([value]) => value);
};

const addLabel = (labels: Map<string, string>, key: string, label: string) => {
  if (!labels.has(key)) {
    labels.set(key, label);
  }
};

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined);

export function buildGraph(input: GraphInput): GraphOutput {
  const { entries, grades, courses, now, vectors, arbitrations } = input;
  const links: LinkData[] = [];
  const linkSet = new Set<string>();
  const link = (
    fromKey: string,
    toKey: string,
    relation: Relation,
    confidence: number,
    method: LinkData["method"],
    reason: string,
    quote?: string
  ) => {
    const id = `${fromKey}|${toKey}|${relation}`;
    if (fromKey === toKey || linkSet.has(id)) {
      return;
    }
    linkSet.add(id);
    links.push({ fromKey, toKey, relation, confidence: Number(confidence.toFixed(3)), method, reason, ...(quote ? { quote } : {}) });
  };

  const lexical = new LexicalIndex(new Map(entries.map(entry => [entry.nodeKey, documentOf(entry)])));

  const byKey = new Map(entries.map(entry => [entry.nodeKey, entry]));
  const gradeById = new Map(grades.map(grade => [grade.id, grade]));
  const gradesBySubject = new Map<string, Grade[]>();
  for (const grade of grades) {
    const key = subjectKeyOf(grade.subjectName);
    gradesBySubject.set(key, [...(gradesBySubject.get(key) ?? []), grade]);
  }
  const stats = new Map<string, SubjectStats>();
  for (const [key, list] of gradesBySubject) {
    stats.set(key, subjectStats(list));
  }

  const homeworks = entries.filter(entry => entry.sourceType === "homework");
  const gradeEntries = entries.filter(entry => entry.sourceType === "grade");

  const evaluations = new Map<string, Evaluation>();
  const evaluationAt = (subjectKey: string, date: number, type?: EvaluationType) => {
    const key = `eval:${subjectKey}:${dayKeyOf(date)}`;
    const existing = evaluations.get(key);
    if (existing) {
      if (type && !existing.types.includes(type)) {
        existing.types.push(type);
      }
      return existing;
    }
    const created: Evaluation = {
      key,
      subjectKey,
      date: startOfDay(date),
      types: type ? [type] : [],
      sources: [],
      courseIds: [],
      topics: new Map(),
    };
    evaluations.set(key, created);
    return created;
  };

  for (const entry of homeworks) {
    const homework = facts(entry, "homework");
    if (!homework || entry.dueAt === undefined) {
      continue;
    }
    const announces =
      homework.category === "evaluation" ||
      ANNOUNCED_TYPES.includes(homework.evaluationType) ||
      entry.payload.computed.evaluationFlag === true;
    if (announces) {
      const evaluation = evaluationAt(
        entry.subjectKey,
        entry.dueAt,
        homework.evaluationType === "aucun" ? "controle" : homework.evaluationType
      );
      evaluation.sources.push(entry.nodeKey);
      homework.topics.forEach(topic => addLabel(evaluation.topics, topicKeyOf(entry.subjectKey, topic), topic));
      link(entry.nodeKey, evaluation.key, "mentions", 0.95, "rule", `Le devoir annonce ${describeType(evaluation.types[0])} du ${formatDay(evaluation.date)}`);
    }
  }

  for (const course of courses) {
    if (course.status === CourseStatus.EVALUATED) {
      const evaluation = evaluationAt(subjectKeyOf(course.subject), new Date(course.from).getTime(), "controle");
      evaluation.courseIds.push(course.id);
    }
  }

  for (const entry of entries) {
    const actions =
      facts(entry, "news")?.actions ?? facts(entry, "message")?.actions ?? [];
    for (const action of actions) {
      if (action.type !== "evaluation") {
        continue;
      }
      const date = parseFrenchDate(action.deadline ?? action.quote, new Date(entry.payload.date ?? now.getTime()));
      const subjects = [...(facts(entry, "news")?.subjects ?? []), entry.payload.subject].filter(Boolean) as string[];
      if (date && subjects.length > 0) {
        const evaluation = evaluationAt(subjectKeyOf(subjects[0]), date.getTime());
        evaluation.sources.push(entry.nodeKey);
        link(
          entry.nodeKey,
          evaluation.key,
          "mentions",
          0.7,
          "rule",
          `${entry.sourceType === "news" ? "Une actu" : "Un message"} annonce une évaluation le ${formatDay(evaluation.date)}`,
          action.quote
        );
      }
    }
  }

  for (const entry of gradeEntries) {
    const grade = gradeById.get(entry.sourceId);
    const gradeFacts = facts(entry, "grade");
    if (!grade || !grade.givenAt) {
      continue;
    }
    const givenAt = new Date(grade.givenAt).getTime();
    const candidates = [...evaluations.values()].filter(
      evaluation =>
        evaluation.subjectKey === entry.subjectKey &&
        !evaluation.grade &&
        Math.abs(daysBetween(evaluation.date, givenAt)) <= GRADE_WINDOW_DAYS
    );
    const topicKeys = new Set((gradeFacts?.topics ?? []).map(topic => topicKeyOf(entry.subjectKey, topic)));
    const scored = candidates
      .map(evaluation => ({
        evaluation,
        overlap: [...evaluation.topics.keys()].filter(key => topicKeys.has(key)).length,
        distance: Math.abs(daysBetween(evaluation.date, givenAt)),
      }))
      .sort((a, b) => b.overlap - a.overlap || a.distance - b.distance);

    const evaluation = scored[0]?.evaluation ?? evaluationAt(entry.subjectKey, givenAt, gradeFacts?.evaluationType);
    if (gradeFacts && !evaluation.types.includes(gradeFacts.evaluationType)) {
      evaluation.types.push(gradeFacts.evaluationType);
    }
    gradeFacts?.topics.forEach(topic => addLabel(evaluation.topics, topicKeyOf(entry.subjectKey, topic), topic));
    evaluation.grade = {
      nodeKey: entry.nodeKey,
      insight: gradeInsight(grade, gradesBySubject.get(entry.subjectKey) ?? []),
      coefficient: grade.coefficient > 0 ? grade.coefficient : 1,
    };
    link(
      evaluation.key,
      entry.nodeKey,
      "graded_by",
      scored[0] ? (scored[0].overlap > 0 ? 0.95 : 0.8) : 0.9,
      "rule",
      scored[0]
        ? `Même matière, note du ${formatDay(givenAt)}${scored[0].overlap > 0 ? ", notion commune" : `, ${scored[0].distance} jour(s) d'écart`}`
        : `Évaluation déduite de la note du ${formatDay(givenAt)}`
    );
  }

  const ambiguous: Ambiguity[] = [];
  const preparesFor = new Map<string, Evaluation>();
  for (const entry of homeworks) {
    const homework = facts(entry, "homework");
    if (!homework || entry.dueAt === undefined || links.some(l => l.fromKey === entry.nodeKey && l.relation === "mentions")) {
      continue;
    }
    const candidates = [...evaluations.values()].filter(evaluation => {
      const gap = daysBetween(entry.dueAt!, evaluation.date);
      return evaluation.subjectKey === entry.subjectKey && gap >= 0 && gap <= PREPARE_WINDOW_DAYS;
    });
    if (candidates.length === 0) {
      continue;
    }

    const topicKeys = new Set(homework.topics.map(topic => topicKeyOf(entry.subjectKey, topic)));
    const mentionsEval = EVAL_WORDS.test(normalize(`${entry.payload.title ?? ""} ${homework.summary} ${homework.nextStep}`)) ||
      homework.category === "revision";
    const scored = candidates
      .map(evaluation => {
        const overlap = [...evaluation.topics.keys()].filter(key => topicKeys.has(key)).length;
        const sourceVectors = evaluation.sources.map(source => vectors?.get(source)).filter((v): v is number[] => !!v);
        const own = vectors?.get(entry.nodeKey);
        const similarity = own && sourceVectors.length ? Math.max(...sourceVectors.map(v => denseCosine(own, v))) : 0;
        const words = evaluation.sources.length ? Math.max(...evaluation.sources.map(source => lexical.similarity(entry.nodeKey, source))) : 0;
        const gap = daysBetween(entry.dueAt!, evaluation.date);
        return {
          evaluation,
          overlap,
          similarity,
          words,
          gap,
          score: overlap * 2 + similarity * 2 + words + (mentionsEval ? 1 : 0) - gap / 14,
        };
      })
      .sort((a, b) => b.score - a.score);

    const arbitration = arbitrations?.get(entry.nodeKey);
    let chosen: Evaluation | undefined;
    let method: LinkData["method"] = "rule";
    let confidence = 0;
    let reason = "";

    if (arbitration !== undefined) {
      chosen = arbitration === null ? undefined : candidates.find(evaluation => evaluation.key === arbitration);
      method = "model";
      confidence = 0.75;
      reason = `Choisie par le modèle parmi ${candidates.length} évaluations proches`;
    } else if (scored[0].overlap > 0) {
      chosen = scored[0].evaluation;
      confidence = 0.9;
      const common = homework.topics.filter(topic => chosen!.topics.has(topicKeyOf(entry.subjectKey, topic)));
      reason = `Notion commune : ${common.join(", ")}`;
    } else if (scored[0].similarity >= RELATED_THRESHOLD) {
      chosen = scored[0].evaluation;
      method = "embedding";
      confidence = scored[0].similarity;
      reason = `Sens proche de l'annonce (${percent(scored[0].similarity)})`;
    } else if (scored[0].words >= LEXICAL_PREPARE_THRESHOLD) {
      chosen = scored[0].evaluation;
      method = "lexical";
      confidence = 0.6 + scored[0].words * 0.3;
      reason = `Mots communs avec l'annonce (${percent(scored[0].words)})`;
    } else if (mentionsEval && scored.length === 1) {
      chosen = scored[0].evaluation;
      confidence = 0.7;
      reason = `Parle de révision, seule évaluation dans les ${PREPARE_WINDOW_DAYS} jours`;
    } else if (mentionsEval || homework.category === "lecon") {
      ambiguous.push({
        nodeKey: entry.nodeKey,
        text: `${entry.payload.subject ?? ""} : ${homework.summary || entry.payload.title || ""}`,
        candidates: scored.map(({ evaluation }) => ({
          key: evaluation.key,
          title: `${evaluation.types[0] ?? "évaluation"} du ${new Date(evaluation.date).toLocaleDateString("fr-FR")}`,
          date: evaluation.date,
        })),
      });
    }

    if (chosen) {
      link(entry.nodeKey, chosen.key, "prepares", confidence, method, `${reason}, à faire ${scored.find(item => item.evaluation === chosen)?.gap ?? 0} jour(s) avant`);
      homework.topics.forEach(topic => addLabel(chosen!.topics, topicKeyOf(entry.subjectKey, topic), topic));
      preparesFor.set(entry.nodeKey, chosen);
    }
  }

  const subjectKeys = new Set<string>([
    ...entries.map(entry => entry.subjectKey),
    ...courses.map(course => subjectKeyOf(course.subject)),
    ...gradesBySubject.keys(),
  ]);
  subjectKeys.delete("autre");

  for (const entry of entries) {
    if (entry.subjectKey !== "autre") {
      link(entry.nodeKey, `subject:${entry.subjectKey}`, "about_subject", 1, "rule", "Même matière");
    }
    for (const subject of facts(entry, "news")?.subjects ?? []) {
      const key = subjectKeyOf(subject);
      if (key !== "autre" && subjectKeys.has(key)) {
        link(entry.nodeKey, `subject:${key}`, "about_subject", 0.7, "model", `Matière citée : ${subject}`);
      }
    }
  }

  const topicMembers = new Map<string, { label: string; subjectKey: string; members: string[] }>();
  const addTopic = (nodeKey: string, subjectKey: string, topic: string) => {
    const key = topicKeyOf(subjectKey, topic);
    const existing = topicMembers.get(key) ?? { label: topic, subjectKey, members: [] };
    existing.members.push(nodeKey);
    topicMembers.set(key, existing);
    link(nodeKey, key, "covers_topic", 0.8, "model", `Notion « ${topic} » repérée`);
  };
  for (const entry of entries) {
    const topics = facts(entry, "homework")?.topics ?? facts(entry, "grade")?.topics ?? facts(entry, "message")?.topics ?? [];
    topics.forEach(topic => addTopic(entry.nodeKey, entry.subjectKey, topic));
  }
  for (const evaluation of evaluations.values()) {
    if (subjectKeys.has(evaluation.subjectKey)) {
      link(evaluation.key, `subject:${evaluation.subjectKey}`, "about_subject", 1, "rule", "Même matière")
    }

    evaluation.topics.forEach(topic => addTopic(evaluation.key, evaluation.subjectKey, topic));
  }

  const coursesByDay = new Map<string, Course[]>();
  for (const course of courses) {
    if (course.status === CourseStatus.CANCELED) {
      continue;
    }
    const key = dayKeyOf(new Date(course.from));
    coursesByDay.set(key, [...(coursesByDay.get(key) ?? []), course]);
  }

  for (const entry of entries) {
    if (entry.sourceType !== "absence") {
      continue;
    }
    const from = Number(entry.payload.computed.from);
    const to = Number(entry.payload.computed.to);
    const missed = courses.filter(course => {
      const start = new Date(course.from).getTime();
      return start < to && new Date(course.to).getTime() > from && course.status !== CourseStatus.CANCELED;
    });
    for (const subject of new Set(missed.map(course => subjectKeyOf(course.subject)))) {
      link(entry.nodeKey, `subject:${subject}`, "missed", 1, "rule", "Cours manqué pendant l'absence");
    }
    for (const homework of homeworks) {
      if (homework.dueAt !== undefined && homework.dueAt >= startOfDay(from) && homework.dueAt <= to) {
        link(entry.nodeKey, homework.nodeKey, "missed", 0.8, "rule", "Devoir à rendre pendant l'absence");
      }
    }
  }

  const duplicates = new Set<string>();
  const bySubject = new Map<string, EntryData[]>();
  for (const entry of entries) {
    if (entry.subjectKey !== "autre" && entry.sourceType !== "absence") {
      bySubject.set(entry.subjectKey, [...(bySubject.get(entry.subjectKey) ?? []), entry]);
    }
  }

  for (const group of bySubject.values()) {
    for (let i = 0; i < group.length; i++) {
      const entry = group[i];
      const own = vectors?.get(entry.nodeKey);
      const scored: { other: EntryData; score: number; method: "embedding" | "lexical" }[] = [];

      for (let j = 0; j < group.length; j++) {
        const other = group[j];
        if (i === j) {
          continue;
        }
        const words = lexical.similarity(entry.nodeKey, other.nodeKey);

        if (
          j > i &&
          entry.sourceType === "homework" &&
          other.sourceType === "homework" &&
          entry.dueAt !== undefined &&
          other.dueAt !== undefined &&
          dayKeyOf(entry.dueAt) === dayKeyOf(other.dueAt) &&
          words >= DUPLICATE_THRESHOLD
        ) {
          duplicates.add(other.nodeKey);
          link(other.nodeKey, entry.nodeKey, "duplicate", words, "lexical", `Même devoir, même jour (${percent(words)} de mots communs)`);
          continue;
        }

        const otherVector = vectors?.get(other.nodeKey);
        const dense = own && otherVector ? denseCosine(own, otherVector) : 0;
        if (dense >= RELATED_THRESHOLD) {
          scored.push({ other, score: dense, method: "embedding" });
        } else if (!(own && otherVector) && words >= LEXICAL_RELATED_THRESHOLD) {
          scored.push({ other, score: words, method: "lexical" });
        }
      }

      scored
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .forEach(({ other, score, method }) =>
          link(
            entry.nodeKey,
            other.nodeKey,
            "related",
            score,
            method,
            method === "embedding" ? `Sens proche (${percent(score)})` : `Mots communs (${percent(score)})`
          )
        );
    }
  }

  const teachers = new Map<string, { name: string; subjects: Set<string>; minutes: number; rooms: string[] }>();
  for (const course of courses) {
    if (!course.teacher || course.status === CourseStatus.CANCELED) {
      continue;
    }
    for (const name of course.teacher.split(/,|\//).map(part => part.trim()).filter(Boolean)) {
      const key = teacherKeyOf(name);
      const teacher = teachers.get(key) ?? { name, subjects: new Set<string>(), minutes: 0, rooms: [] };
      teacher.subjects.add(subjectKeyOf(course.subject));
      teacher.minutes += (new Date(course.to).getTime() - new Date(course.from).getTime()) / 60000;
      if (course.room) {
        teacher.rooms.push(course.room);
      }
      teachers.set(key, teacher);
    }
  }

  const messageCounts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.sourceType !== "message") {
      continue;
    }
    const author = normalize(String(entry.payload.computed.author ?? ""));
    for (const [key, teacher] of teachers) {
      const lastName = lastNameOf(teacher.name);
      if (lastName && author.split(" ").includes(lastName)) {
        link(entry.nodeKey, key, "sent_by", 0.85, "rule", `Signé ${String(entry.payload.computed.author)}`);
        messageCounts.set(key, (messageCounts.get(key) ?? 0) + 1);
      }
    }
  }

  const activeHomeworks = homeworks.filter(entry => !duplicates.has(entry.nodeKey));
  const evaluationDifficulty = new Map<string, number>();
  const dayLoads = new Map<string, number>();

  const entities: EntityData[] = [];
  const nowMs = now.getTime();
  const weekAhead = nowMs + 7 * 24 * 60 * 60 * 1000;

  const coefficientFor = (evaluation: Evaluation) => {
    const subjectGrades = gradeEntries.filter(entry => entry.subjectKey === evaluation.subjectKey);
    const sameType = subjectGrades.filter(entry => evaluation.types.includes(facts(entry, "grade")!.evaluationType));
    const coefficients = sameType
      .map(entry => gradeById.get(entry.sourceId)?.coefficient)
      .filter((value): value is number => typeof value === "number" && value > 0);
    return average(coefficients) ?? stats.get(evaluation.subjectKey)?.medianCoefficient ?? 1;
  };

  const topicStrength = new Map<string, number>();
  for (const [key, topic] of topicMembers) {
    const values = topic.members
      .map(member => byKey.get(member))
      .filter((entry): entry is EntryData => entry?.sourceType === "grade")
      .map(entry => gradeInsight(gradeById.get(entry.sourceId)!, gradesBySubject.get(entry.subjectKey) ?? []).deltaOwn)
      .filter((value): value is number => value !== undefined);
    const strength = average(values);
    if (strength !== undefined) {
      topicStrength.set(key, strength);
    }
  }

  for (const evaluation of evaluations.values()) {
    const preparing = activeHomeworks.filter(entry => preparesFor.get(entry.nodeKey)?.key === evaluation.key);
    const remaining = preparing.filter(entry => entry.payload.computed.done !== true);
    const coefficient = evaluation.grade?.coefficient ?? coefficientFor(evaluation);
    const subjectStat = stats.get(evaluation.subjectKey);
    const weakTopics = [...evaluation.topics.entries()].filter(([key]) => (topicStrength.get(key) ?? 0) <= -1).map(([, label]) => label);
    const sourceDifficulties = evaluation.sources
      .map(source => facts(byKey.get(source) ?? ({} as EntryData), "homework")?.difficulty)
      .filter((value): value is number => typeof value === "number");
    const difficulty = Math.min(
      5,
      (average(sourceDifficulties) ?? 3) + (weakTopics.length > 0 ? 0.5 : 0) + (subjectStat?.fragility ?? 0)
    );
    evaluationDifficulty.set(evaluation.key, difficulty);

    entities.push({
      nodeKey: evaluation.key,
      kind: "evaluation",
      subjectKey: evaluation.subjectKey,
      title: evaluation.types[0] ?? "controle",
      date: evaluation.date,
      status: evaluation.grade ? "graded" : evaluation.date >= startOfDay(nowMs) ? "upcoming" : "past",
      payload: {
        types: evaluation.types,
        topics: [...evaluation.topics.values()],
        sources: evaluation.sources,
        courseIds: evaluation.courseIds,
        coefficient: Number(coefficient.toFixed(2)),
        stakes: subjectStat ? evaluationStakes(coefficient, subjectStat) : undefined,
        difficulty: Number(difficulty.toFixed(1)),
        weakTopics,
        preparation: {
          total: preparing.length,
          remaining: remaining.length,
          remainingMinutes: remaining.reduce((sum, entry) => sum + (facts(entry, "homework")?.effortMinutes ?? 0), 0),
        },
        result: evaluation.grade?.insight,
        gradeKey: evaluation.grade?.nodeKey,
      },
    });
  }

  for (const [key, topic] of topicMembers) {
    const strength = topicStrength.get(key);
    entities.push({
      nodeKey: key,
      kind: "topic",
      subjectKey: topic.subjectKey,
      title: topic.label,
      status: strength === undefined ? "unknown" : strength <= -1 ? "weak" : strength >= 1 ? "strong" : "neutral",
      payload: { members: topic.members.length, strength },
    });
  }

  const subjectNames = new Map<string, string>();
  for (const entry of entries) {
    if (entry.payload.subject && !subjectNames.has(entry.subjectKey)) {
      subjectNames.set(entry.subjectKey, entry.payload.subject);
    }
  }
  for (const course of courses) {
    const key = subjectKeyOf(course.subject);
    if (!subjectNames.has(key)) {
      subjectNames.set(key, course.subject);
    }
  }

  const courseSpan = courses.length
    ? Math.max(1, Math.ceil(daysBetween(Math.min(...courses.map(c => new Date(c.from).getTime())), Math.max(...courses.map(c => new Date(c.to).getTime()))) / 7))
    : 1;

  for (const subjectKey of subjectKeys) {
    const subjectCourses = courses.filter(course => subjectKeyOf(course.subject) === subjectKey && course.status !== CourseStatus.CANCELED);
    const subjectHomeworks = activeHomeworks.filter(entry => entry.subjectKey === subjectKey);
    const upcoming = [...evaluations.values()]
      .filter(evaluation => evaluation.subjectKey === subjectKey && evaluation.date >= startOfDay(nowMs) && !evaluation.grade)
      .sort((a, b) => a.date - b.date);
    const difficulties = subjectHomeworks.map(entry => facts(entry, "homework")!.difficulty);
    const subjectTopics = [...topicMembers.entries()].filter(([, topic]) => topic.subjectKey === subjectKey);
    const stat = stats.get(subjectKey);
    const name = subjectNames.get(subjectKey) ?? subjectKey;
    const nextCoefficient = upcoming[0] ? coefficientFor(upcoming[0]) : stat?.medianCoefficient ?? 1;
    const neededFor = (target: number) =>
      stat?.average !== undefined && stat.totalCoefficient > 0
        ? Number(((target * (stat.totalCoefficient + nextCoefficient) - stat.average * stat.totalCoefficient) / nextCoefficient).toFixed(1))
        : undefined;
    const targets =
      stat?.average !== undefined
        ? [Math.floor(stat.average), Math.floor(stat.average) + 1, Math.floor(stat.average) + 2]
            .filter(target => target > 0 && target <= 20)
            .map(target => ({ target, needed: neededFor(target), reachable: (neededFor(target) ?? 99) <= 20 }))
        : [];

    entities.push({
      nodeKey: `subject:${subjectKey}`,
      kind: "subject",
      subjectKey,
      title: name,
      status: (stat?.fragility ?? 0) >= 0.4 ? "watch" : "ok",
      payload: {
        teachers: mostFrequent(subjectCourses.map(course => course.teacher), 2),
        rooms: mostFrequent(subjectCourses.map(course => course.room), 3),
        hoursPerWeek: Number(
          (subjectCourses.reduce((sum, course) => sum + (new Date(course.to).getTime() - new Date(course.from).getTime()), 0) / 3_600_000 / courseSpan).toFixed(1)
        ),
        gear: gearForSubject(name),
        stats: stat,
        workloadMinutesNextWeek: subjectHomeworks
          .filter(entry => entry.dueAt !== undefined && entry.dueAt >= startOfDay(nowMs) && entry.dueAt <= weekAhead && entry.payload.computed.done !== true)
          .reduce((sum, entry) => sum + facts(entry, "homework")!.effortMinutes, 0),
        homeworksPerWeek: Number((subjectHomeworks.length / courseSpan).toFixed(1)),
        perceivedDifficulty: average(difficulties) === undefined ? undefined : Number(average(difficulties)!.toFixed(1)),
        nextEvaluation: upcoming[0]?.key,
        nextCoefficient: Number(nextCoefficient.toFixed(2)),
        targets,
        projectedAverage:
          stat?.average === undefined
            ? undefined
            : Number(Math.min(20, Math.max(0, stat.average + stat.trend * 0.5 * Math.min(3, upcoming.length))).toFixed(2)),
        upcomingEvaluations: upcoming.length,
        weakTopics: subjectTopics.filter(([key]) => (topicStrength.get(key) ?? 0) <= -1).map(([, topic]) => topic.label),
        strongTopics: subjectTopics.filter(([key]) => (topicStrength.get(key) ?? 0) >= 1).map(([, topic]) => topic.label),
      },
    });
  }

  for (const [key, teacher] of teachers) {
    const subjectList = [...teacher.subjects].filter(subject => subject !== "autre");
    const hoursPerWeek = Number((teacher.minutes / 60 / courseSpan).toFixed(1));
    for (const subject of subjectList) {
      link(`subject:${subject}`, key, "taught_by", 1, "rule", `${teacher.name}, ${hoursPerWeek} h par semaine`);
    }
    const theirHomeworks = activeHomeworks.filter(entry => teacher.subjects.has(entry.subjectKey));
    const theirGrades = grades.filter(grade => teacher.subjects.has(subjectKeyOf(grade.subjectName)));
    const difficulty = average(theirHomeworks.map(entry => facts(entry, "homework")!.difficulty));
    const effort = average(theirHomeworks.map(entry => facts(entry, "homework")!.effortMinutes));
    entities.push({
      nodeKey: key,
      kind: "teacher",
      subjectKey: subjectList[0] ?? "autre",
      title: teacher.name,
      status: "ok",
      payload: {
        subjects: subjectList,
        hoursPerWeek,
        rooms: mostFrequent(teacher.rooms, 3),
        homeworksPerWeek: Number((theirHomeworks.length / courseSpan).toFixed(1)),
        averageDifficulty: difficulty === undefined ? undefined : Number(difficulty.toFixed(1)),
        averageEffortMinutes: effort === undefined ? undefined : Math.round(effort),
        classAverage: subjectStats(theirGrades).classAverage,
        messages: messageCounts.get(key) ?? 0,
      },
    });
  }

  const usualEnd = new Map<number, number>();
  for (let weekday = 0; weekday < 7; weekday++) {
    const ends = [...coursesByDay.values()]
      .filter(list => new Date(list[0].from).getDay() === weekday)
      .map(list => Math.max(...list.map(course => new Date(course.to).getHours() * 60 + new Date(course.to).getMinutes())))
      .sort((a, b) => a - b);
    if (ends.length >= 2) {
      usualEnd.set(weekday, ends[Math.floor(ends.length / 2)]);
    }
  }

  const peaks: string[] = [];
  for (let offset = 0; offset < 14; offset++) {
    const day = new Date(startOfDay(nowMs) + offset * 24 * 60 * 60 * 1000);
    const key = dayKeyOf(day);
    const dayCourses = coursesByDay.get(key) ?? [];
    const dayEvaluations = [...evaluations.values()].filter(evaluation => dayKeyOf(evaluation.date) === key);
    const dueMinutes = activeHomeworks
      .filter(entry => entry.dueAt !== undefined && dayKeyOf(entry.dueAt) === key && entry.payload.computed.done !== true)
      .reduce((sum, entry) => sum + facts(entry, "homework")!.effortMinutes, 0);
    if (dayCourses.length === 0 && dayEvaluations.length === 0 && dueMinutes === 0) {
      continue;
    }
    const courseMinutes = dayCourses.reduce((sum, course) => sum + (new Date(course.to).getTime() - new Date(course.from).getTime()) / 60000, 0);
    const load = dayLoad({ courseMinutes, evaluations: dayEvaluations.length, homeworkMinutes: dueMinutes });
    const end = dayCourses.length
      ? Math.max(...dayCourses.map(course => new Date(course.to).getHours() * 60 + new Date(course.to).getMinutes()))
      : undefined;
    const usual = usualEnd.get(day.getDay());
    dayLoads.set(key, load);
    if (load >= 70) {
      peaks.push(key);
    }
    entities.push({
      nodeKey: `day:${key}`,
      kind: "day",
      subjectKey: "autre",
      title: key,
      date: day.getTime(),
      status: load >= 70 ? "busy" : load >= 40 ? "normal" : "light",
      payload: {
        load,
        courseMinutes: Math.round(courseMinutes),
        evaluations: dayEvaluations.map(evaluation => evaluation.key),
        homeworkMinutes: dueMinutes,
        endsAt: end,
        endsEarly: end !== undefined && usual !== undefined && end <= usual - 60,
      },
    });
  }

  const pastHomeworks = homeworks.filter(entry => entry.dueAt !== undefined && entry.dueAt < startOfDay(nowMs));
  const absences = entries.filter(entry => entry.sourceType === "absence");
  const ranked = [...stats.entries()].filter(([, stat]) => stat.average !== undefined).sort((a, b) => b[1].average! - a[1].average!);

  entities.push({
    nodeKey: "student",
    kind: "student",
    subjectKey: "autre",
    title: "student",
    status: "ok",
    payload: {
      strongSubjects: ranked.slice(0, 3).map(([key]) => key),
      fragileSubjects: ranked.filter(([, stat]) => stat.fragility >= 0.4).map(([key]) => key),
      homeworkDoneRate: pastHomeworks.length
        ? Number((pastHomeworks.filter(entry => entry.payload.computed.done === true).length / pastHomeworks.length).toFixed(2))
        : undefined,
      busyDays: peaks,
      workloadMinutesNextWeek: activeHomeworks
        .filter(entry => entry.dueAt !== undefined && entry.dueAt >= startOfDay(nowMs) && entry.dueAt <= weekAhead && entry.payload.computed.done !== true)
        .reduce((sum, entry) => sum + facts(entry, "homework")!.effortMinutes, 0),
      duplicates: duplicates.size,
      absenceMinutes: absences.reduce((sum, entry) => sum + Number(entry.payload.computed.minutesMissed ?? 0), 0),
      unjustifiedAbsences: absences.filter(entry => entry.payload.computed.needsJustification === true).length,
    },
  });

  const priorities = new Map<string, number>();
  for (const entry of entries) {
    if (duplicates.has(entry.nodeKey)) {
      priorities.set(entry.nodeKey, 0);
      continue;
    }
    if (entry.sourceType === "homework") {
      const homework = facts(entry, "homework")!;
      const evaluation = preparesFor.get(entry.nodeKey) ?? [...evaluations.values()].find(e => e.sources.includes(entry.nodeKey));
      priorities.set(
        entry.nodeKey,
        priorityScore({
          importance: homework.importance,
          difficulty: homework.difficulty,
          daysLeft: entry.dueAt === undefined ? 30 : daysBetween(nowMs, entry.dueAt),
          done: entry.payload.computed.done === true,
          evaluationCoefficient: evaluation ? coefficientFor(evaluation) : undefined,
          subjectFragility: stats.get(entry.subjectKey)?.fragility,
        })
      );
      continue;
    }
    const ageDays = entry.payload.date ? Math.max(0, daysBetween(entry.payload.date, nowMs)) : 30;
    const freshness = Math.max(0, 1 - ageDays / 30);
    const actions = (entry.payload.facts as { actions?: unknown[] }).actions?.length ?? 0;
    const base = entry.importance * 20 + (actions > 0 ? 20 : 0) + (entry.payload.computed.needsJustification ? 20 : 0);
    priorities.set(entry.nodeKey, Math.min(100, Math.round(base * (0.4 + 0.6 * freshness))));
  }

  const tasks: PlanTaskInput[] = [
    ...activeHomeworks
      .filter(entry => entry.dueAt !== undefined && entry.dueAt >= startOfDay(nowMs) && entry.payload.computed.done !== true)
      .map(entry => {
        const homework = facts(entry, "homework")!;
        return {
          nodeKey: entry.nodeKey,
          label: homework.summary || entry.payload.title || entry.payload.text?.slice(0, 60) || entry.subjectKey,
          subjectKey: entry.subjectKey,
          minutes: homework.effortMinutes,
          dueAt: entry.dueAt!,
          kind: "homework" as const,
          priority: priorities.get(entry.nodeKey) ?? 0,
        };
      }),
    ...[...evaluations.values()]
      .filter(evaluation => !evaluation.grade && evaluation.date >= startOfDay(nowMs))
      .map(evaluation => {
        const prepared = activeHomeworks
          .filter(entry => preparesFor.get(entry.nodeKey)?.key === evaluation.key && entry.payload.computed.done !== true)
          .reduce((sum, entry) => sum + facts(entry, "homework")!.effortMinutes, 0);
        const wanted = Math.round(((evaluationDifficulty.get(evaluation.key) ?? 3) * 20) / 5) * 5;
        return {
          nodeKey: evaluation.key,
          label: `Réviser ${describeType(evaluation.types[0])} de ${subjectNames.get(evaluation.subjectKey) ?? evaluation.subjectKey}`,
          subjectKey: evaluation.subjectKey,
          minutes: Math.min(120, Math.max(0, wanted - prepared)),
          dueAt: evaluation.date,
          kind: "revision" as const,
          priority: 80,
        };
      }),
  ];

  for (const day of planStudy(tasks, dayLoads, now)) {
    entities.push({
      nodeKey: `plan:${day.key}`,
      kind: "plan",
      subjectKey: "autre",
      title: day.key,
      date: day.date,
      status: day.overload ? "overload" : day.planned > 0 ? "planned" : "free",
      payload: { capacity: day.capacity, planned: day.planned, tasks: day.tasks },
    });
  }

  return { entities, links, priorities, ambiguous };
}
