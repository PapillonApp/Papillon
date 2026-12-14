import regexPatterns from "./homeworkPatterns.json";

import {
  EVALUATION_TYPES,
  EvaluationType,
  HOMEWORK_CATEGORIES,
  HomeworkCategory,
  HomeworkFacts,
  SourceItem,
} from "../types";
import { AnalyzerSpec, enumSchema, int, intSchema, pickEnum, stringList, strings } from "./shared";

const REGEX_CATEGORIES: Record<string, HomeworkCategory> = {
  "Évaluations": "evaluation",
  "Devoirs Maison": "exercice",
  "Tâche Finale": "projet",
  "Présentations Orales": "oral",
  "Fiche": "revision",
  "Compte rendu": "redaction",
  "Lecture": "lecture",
  "Projet": "projet",
  "Analyse": "redaction",
  "Pratique": "exercice",
};

const compiled = Object.entries(regexPatterns as Record<string, string[]>).map(([category, patterns]) => ({
  category: REGEX_CATEGORIES[category] ?? "autre",
  patterns: patterns.map(pattern => new RegExp(pattern, "i")),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDate = (date?: Date) =>
  date ? date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "inconnue";

export function ruleHomework(item: SourceItem<"homework">): HomeworkFacts {
  const text = item.text;
  const matched = compiled.find(entry => entry.patterns.some(pattern => pattern.test(text)));
  const evaluationFlag = item.computed.evaluationFlag === true;
  const category: HomeworkCategory = evaluationFlag ? "evaluation" : matched?.category ?? "exercice";
  const evaluationType: EvaluationType = /\bDS\b|devoir surveill/i.test(text)
    ? "ds"
    : /interro/i.test(text)
      ? "interro"
      : /contr[oô]le/i.test(text)
        ? "controle"
        : /\bDM\b|devoir maison/i.test(text)
          ? "dm"
          : category === "evaluation"
            ? "controle"
            : "aucun";

  return {
    category,
    evaluationType,
    graded: evaluationType !== "aucun",
    difficulty: category === "evaluation" ? 4 : 2,
    effortMinutes: category === "evaluation" ? 60 : Math.min(90, 15 + Math.round(text.length / 20)),
    importance: category === "evaluation" ? 3 : 1,
    returnFormat: "aucun",
    needsComputer: /ordinateur|en ligne|pronote|lien|site|numérique/i.test(text),
    needsPrinting: /imprim/i.test(text),
    workMode: /groupe|bin[oô]me/i.test(text) ? "groupe" : "seul",
    resources: [],
    topics: [],
    skills: [],
    nextStep: "",
    bag: [],
    actions: [],
    summary: (text.split("\n")[0] ?? "").slice(0, 80),
    language: "fr",
    confidence: 0.3,
  };
}

export const homeworkSpec: AnalyzerSpec<"homework"> = {
  type: "homework",
  batchSize: 8,
  instructions: [
    "Chaque élément est un devoir donné par un professeur.",
    "Estime sa nature, sa difficulté pour un élève moyen de ce niveau, le temps qu'il prendra, et son importance.",
    "Une évaluation annoncée (DS, contrôle, interro, oral noté) a une importance de 3.",
  ].join(" "),
  properties: {
    category: enumSchema(HOMEWORK_CATEGORIES),
    evaluationType: enumSchema(EVALUATION_TYPES),
    difficulty: intSchema(1, 5, "1 très facile, 5 très difficile."),
    effortMinutes: intSchema(5, 240, "Minutes de travail."),
    importance: intSchema(0, 3, "0 anecdotique, 3 critique."),
    topics: stringList(2, "1 ou 2 notions du programme, en 1 à 3 mots."),
  },
  required: ["category", "evaluationType", "difficulty", "effortMinutes", "importance", "topics"],
  describe: item =>
    [
      `${item.subject ?? "Matière inconnue"}, pour ${formatDate(item.date)}${item.computed.evaluationFlag ? ", marqué évaluation" : ""}`,
      item.text,
    ].join("\n"),
  modelWorthy: (item, now) => (item.date?.getTime() ?? now.getTime()) >= now.getTime() - DAY_MS,
  sanitize: (raw, item) => {
    const fallback = ruleHomework(item);
    const evaluationType = pickEnum(raw.evaluationType, EVALUATION_TYPES, fallback.evaluationType);
    return {
      ...fallback,
      category: pickEnum(raw.category, HOMEWORK_CATEGORIES, fallback.category),
      evaluationType,
      graded: evaluationType !== "aucun",
      difficulty: int(raw.difficulty, 1, 5, fallback.difficulty),
      effortMinutes: int(raw.effortMinutes, 5, 240, fallback.effortMinutes),
      importance: int(raw.importance, 0, 3, fallback.importance),
      topics: strings(raw.topics, 2, 40),
      confidence: 0.8,
    };
  },
  fallback: ruleHomework,
};
