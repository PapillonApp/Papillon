import regexPatterns from "./homeworkPatterns.json";

import {
  EVALUATION_TYPES,
  EvaluationType,
  HOMEWORK_CATEGORIES,
  HomeworkCategory,
  HomeworkFacts,
  SourceItem,
} from "../types";
import {
  actionList,
  actionsSchema,
  AnalyzerSpec,
  bagList,
  bool,
  confidenceSchema,
  enumSchema,
  int,
  intSchema,
  num,
  pickEnum,
  quotedList,
  quotedSchema,
  str,
  stringList,
  strings,
  summarySchema,
} from "./shared";

const RETURN_FORMATS = ["papier", "numerique", "oral", "aucun"] as const;
const WORK_MODES = ["seul", "groupe"] as const;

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
    summary: "",
    language: "fr",
    confidence: 0.3,
  };
}

export const homeworkSpec: AnalyzerSpec<"homework"> = {
  type: "homework",
  batchSize: 3,
  instructions: [
    "Chaque élément est un devoir donné par un professeur.",
    "Estime sa nature, sa difficulté pour un élève moyen de ce niveau, le temps qu'il prendra, et son importance.",
    "Une évaluation annoncée (DS, contrôle, interro, oral noté) a une importance de 3.",
    "Les objets à apporter (bag) sont des choses concrètes à mettre dans le sac : livre, cahier, matériel, document à rendre. Un exercice n'est pas un objet.",
    "La prochaine étape est la toute première action concrète pour commencer, à l'impératif, en moins de 8 mots.",
  ].join(" "),
  properties: {
    category: enumSchema(HOMEWORK_CATEGORIES, "La nature du travail demandé."),
    evaluationType: enumSchema(EVALUATION_TYPES, "Le type d'évaluation annoncé, ou aucun."),
    graded: { type: "boolean", description: "Vrai si ce travail sera noté." },
    difficulty: intSchema(1, 5, "Difficulté estimée, de 1 (très facile) à 5 (très difficile)."),
    effortMinutes: intSchema(5, 240, "Temps de travail estimé en minutes."),
    importance: intSchema(0, 3, "Importance, de 0 (anecdotique) à 3 (critique)."),
    returnFormat: enumSchema(RETURN_FORMATS, "Comment le travail est rendu."),
    needsComputer: { type: "boolean", description: "Vrai s'il faut un ordinateur ou internet." },
    needsPrinting: { type: "boolean", description: "Vrai s'il faut imprimer quelque chose." },
    workMode: enumSchema(WORK_MODES),
    resources: quotedSchema(3, "Les ressources citées : livre et pages, fiche, exercices, lien."),
    topics: stringList(3, "1 à 3 notions du programme concernées, en 1 à 4 mots chacune."),
    skills: stringList(3, "Les compétences travaillées, en 1 à 4 mots chacune."),
    nextStep: { type: "string", description: "La première action concrète, à l'impératif." },
    bag: {
      type: "array",
      maxItems: 4,
      description: "Les objets à mettre dans le sac pour ce jour-là. Vide s'il n'y en a pas.",
      items: {
        type: "object",
        properties: {
          emoji: { type: "string", description: "Un seul emoji." },
          label: { type: "string", description: "L'objet, en moins de 6 mots, sans verbe." },
          quote: { type: "string", description: "La phrase qui le demande, recopiée mot pour mot." },
        },
        required: ["emoji", "label", "quote"],
      },
    },
    actions: actionsSchema,
    summary: summarySchema,
    language: enumSchema(["fr", "en", "es", "de", "it", "autre"], "La langue du devoir."),
    confidence: confidenceSchema,
  },
  required: ["category", "evaluationType", "graded", "difficulty", "effortMinutes", "importance", "topics", "summary", "confidence"],
  describe: item =>
    [
      `Matière : ${item.subject ?? "inconnue"}`,
      `À faire pour : ${formatDate(item.date)}`,
      `Marqué comme évaluation par le professeur : ${item.computed.evaluationFlag ? "oui" : "non"}`,
      `Texte : ${item.text}`,
    ].join("\n"),
  sanitize: (raw, item) => {
    const fallback = ruleHomework(item);
    const category = pickEnum(raw.category, HOMEWORK_CATEGORIES, fallback.category);
    return {
      category,
      evaluationType: pickEnum(raw.evaluationType, EVALUATION_TYPES, fallback.evaluationType),
      graded: bool(raw.graded, fallback.graded),
      difficulty: int(raw.difficulty, 1, 5, fallback.difficulty),
      effortMinutes: int(raw.effortMinutes, 5, 240, fallback.effortMinutes),
      importance: int(raw.importance, 0, 3, fallback.importance),
      returnFormat: pickEnum(raw.returnFormat, RETURN_FORMATS, "aucun"),
      needsComputer: bool(raw.needsComputer, fallback.needsComputer),
      needsPrinting: bool(raw.needsPrinting, fallback.needsPrinting),
      workMode: pickEnum(raw.workMode, WORK_MODES, fallback.workMode),
      resources: quotedList(raw.resources, item.text, 3),
      topics: strings(raw.topics, 3),
      skills: strings(raw.skills, 3),
      nextStep: str(raw.nextStep, 80),
      bag: bagList(raw.bag, item.text),
      actions: actionList(raw.actions, item.text),
      summary: str(raw.summary, 140),
      language: str(raw.language, 8) || "fr",
      confidence: num(raw.confidence, 0, 1, 0.5),
    };
  },
  fallback: ruleHomework,
};
