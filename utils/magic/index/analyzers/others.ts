import {
  AbsenceFacts,
  EVALUATION_TYPES,
  GradeFacts,
  MessageFacts,
  NEWS_CATEGORIES,
  NewsFacts,
  ObservationFacts,
  PunishmentFacts,
  SourceItem,
} from "../types";
import {
  actionList,
  actionsSchema,
  AnalyzerSpec,
  bool,
  confidenceSchema,
  enumSchema,
  int,
  intSchema,
  num,
  pickEnum,
  quoteIsIn,
  str,
  stringList,
  strings,
  summarySchema,
} from "./shared";

const formatDate = (date?: Date) =>
  date ? date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "inconnue";

const gradeTypeFromText = (text: string) =>
  /\bDS\b|devoir surveill/i.test(text)
    ? "ds"
    : /interro|\bIE\b/i.test(text)
      ? "interro"
      : /\boral\b|exposé/i.test(text)
        ? "oral"
        : /\bDM\b|devoir maison/i.test(text)
          ? "dm"
          : /\bQCM\b/i.test(text)
            ? "qcm"
            : /blanc/i.test(text)
              ? "examen_blanc"
              : "controle";

export const gradeSpec: AnalyzerSpec<"grade"> = {
  type: "grade",
  batchSize: 10,
  instructions:
    "Chaque élément est l'intitulé d'une note. Déduis le type d'évaluation et les notions évaluées, uniquement à partir de l'intitulé.",
  properties: {
    evaluationType: enumSchema(EVALUATION_TYPES),
    topics: stringList(3, "Les notions évaluées, en 1 à 4 mots chacune. Vide si l'intitulé ne les dit pas."),
    confidence: confidenceSchema,
  },
  required: ["evaluationType", "topics", "confidence"],
  describe: item => `Matière : ${item.subject ?? "inconnue"}\nIntitulé : ${item.text || "(aucun)"}`,
  sanitize: (raw, item): GradeFacts => ({
    evaluationType: pickEnum(raw.evaluationType, EVALUATION_TYPES, gradeTypeFromText(item.text)),
    topics: strings(raw.topics, 3),
    confidence: num(raw.confidence, 0, 1, 0.5),
  }),
  fallback: (item): GradeFacts => ({ evaluationType: gradeTypeFromText(item.text), topics: [], confidence: 0.3 }),
};

const AUDIENCES = ["eleve", "parents", "tous"] as const;

export const newsSpec: AnalyzerSpec<"news"> = {
  type: "news",
  batchSize: 2,
  instructions: [
    "Chaque élément est une actualité publiée par l'établissement.",
    "Une simple information (fermeture, changement d'horaire, menu, rappel général) n'est pas une action.",
    "Les événements sont les rendez-vous datés : réunion, sortie, examen, fermeture.",
  ].join(" "),
  properties: {
    category: enumSchema(NEWS_CATEGORIES),
    audience: enumSchema(AUDIENCES, "À qui s'adresse le message."),
    importance: intSchema(0, 3, "Importance pour l'élève et sa famille."),
    actions: actionsSchema,
    events: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          date: { type: "string", nullable: true, description: "La date recopiée mot pour mot, ou null." },
          time: { type: "string", nullable: true, description: "L'heure recopiée mot pour mot, ou null." },
          place: { type: "string", nullable: true, description: "Le lieu recopié mot pour mot, ou null." },
          quote: { type: "string", description: "Le passage qui annonce l'événement, recopié mot pour mot." },
        },
        required: ["label", "quote"],
      },
    },
    replyRequired: { type: "boolean", description: "Vrai si une réponse ou un accusé de lecture est demandé." },
    subjects: stringList(3, "Les matières concernées, s'il y en a."),
    reminder: { type: "boolean", description: "Vrai si c'est un rappel d'une information déjà donnée." },
    summary: summarySchema,
    confidence: confidenceSchema,
  },
  required: ["category", "audience", "importance", "actions", "summary", "confidence"],
  describe: item => `Publiée le : ${formatDate(item.date)}\n${item.text}`,
  sanitize: (raw, item): NewsFacts => ({
    category: pickEnum(raw.category, NEWS_CATEGORIES, "info"),
    audience: pickEnum(raw.audience, AUDIENCES, "tous"),
    importance: int(raw.importance, 0, 3, 1),
    actions: actionList(raw.actions, item.text),
    events: (Array.isArray(raw.events) ? (raw.events as Record<string, unknown>[]) : [])
      .filter(event => event && quoteIsIn(event.quote, item.text) && str(event.label).length > 0)
      .slice(0, 3)
      .map(event => ({
        label: str(event.label, 80),
        quote: str(event.quote, 240),
        ...(str(event.date, 60) ? { date: str(event.date, 60) } : {}),
        ...(str(event.time, 30) ? { time: str(event.time, 30) } : {}),
        ...(str(event.place, 80) ? { place: str(event.place, 80) } : {}),
      })),
    replyRequired: bool(raw.replyRequired, item.computed.question === true),
    subjects: strings(raw.subjects, 3),
    reminder: bool(raw.reminder),
    summary: str(raw.summary, 140),
    confidence: num(raw.confidence, 0, 1, 0.5),
  }),
  fallback: (item): NewsFacts => ({
    category: "info",
    audience: "tous",
    importance: item.computed.question === true ? 2 : 1,
    actions: [],
    events: [],
    replyRequired: item.computed.question === true,
    subjects: [],
    reminder: /rappel/i.test(item.text),
    summary: "",
    confidence: 0.2,
  }),
};

const ROLES = ["prof", "cpe", "direction", "vie_scolaire", "parent", "autre"] as const;
const KINDS = ["convocation", "info", "demande", "relance", "felicitation", "avertissement", "organisation"] as const;
const TONES = ["neutre", "positif", "alerte"] as const;

export const messageSpec: AnalyzerSpec<"message"> = {
  type: "message",
  batchSize: 2,
  instructions:
    "Chaque élément est un message reçu dans la messagerie de l'établissement. Identifie qui écrit, ce qui est attendu de l'élève ou de ses parents, et le ton.",
  properties: {
    senderRole: enumSchema(ROLES, "Le rôle de l'expéditeur, déduit de la signature ou du contenu."),
    kind: enumSchema(KINDS),
    replyExpected: { type: "boolean" },
    deadline: { type: "string", nullable: true, description: "La date limite recopiée mot pour mot, ou null." },
    tone: enumSchema(TONES),
    importance: intSchema(0, 3, "Importance pour l'élève."),
    actions: actionsSchema,
    topics: stringList(3, "Les sujets abordés, en 1 à 4 mots."),
    summary: summarySchema,
    confidence: confidenceSchema,
  },
  required: ["senderRole", "kind", "replyExpected", "tone", "importance", "summary", "confidence"],
  describe: item => `Reçu le : ${formatDate(item.date)}\nDe : ${String(item.computed.author ?? "inconnu")}\n${item.text}`,
  sanitize: (raw, item): MessageFacts => {
    const deadline = str(raw.deadline, 60);
    return {
      senderRole: pickEnum(raw.senderRole, ROLES, "autre"),
      kind: pickEnum(raw.kind, KINDS, "info"),
      replyExpected: bool(raw.replyExpected),
      ...(deadline && item.text.toLowerCase().includes(deadline.toLowerCase()) ? { deadline } : {}),
      tone: pickEnum(raw.tone, TONES, "neutre"),
      importance: int(raw.importance, 0, 3, 1),
      actions: actionList(raw.actions, item.text),
      topics: strings(raw.topics, 3),
      summary: str(raw.summary, 140),
      confidence: num(raw.confidence, 0, 1, 0.5),
    };
  },
  fallback: (item): MessageFacts => ({
    senderRole: "autre",
    kind: /convoqu/i.test(item.text) ? "convocation" : "info",
    replyExpected: /\?/.test(item.text),
    tone: "neutre",
    importance: /convoqu|urgent|important/i.test(item.text) ? 2 : 1,
    actions: [],
    topics: [],
    summary: "",
    confidence: 0.2,
  }),
};

const REASONS = ["maladie", "rendez_vous", "transport", "familial", "autre", "inconnu"] as const;

const reasonFromText = (text: string): AbsenceFacts["reasonCategory"] =>
  !text.trim()
    ? "inconnu"
    : /malad|fi[eè]vre|m[ée]decin|sant[ée]|bless/i.test(text)
      ? "maladie"
      : /rdv|rendez/i.test(text)
        ? "rendez_vous"
        : /bus|train|transport|gr[eè]ve/i.test(text)
          ? "transport"
          : /famil|deuil|d[ée]c[eè]s/i.test(text)
            ? "familial"
            : "autre";

export const absenceSpec: AnalyzerSpec<"absence"> = {
  type: "absence",
  batchSize: 8,
  modelWorthy: () => false,
  instructions: "Chaque élément est le motif d'une absence. Classe le motif et résume-le.",
  properties: {
    reasonCategory: enumSchema(REASONS),
    summary: summarySchema,
    confidence: confidenceSchema,
  },
  required: ["reasonCategory", "summary", "confidence"],
  describe: item => `Le : ${formatDate(item.date)}\nMotif : ${item.text || "(aucun)"}`,
  sanitize: (raw, item): AbsenceFacts => ({
    reasonCategory: pickEnum(raw.reasonCategory, REASONS, reasonFromText(item.text)),
    summary: str(raw.summary, 140),
    confidence: num(raw.confidence, 0, 1, 0.5),
  }),
  fallback: (item): AbsenceFacts => ({ reasonCategory: reasonFromText(item.text), summary: "", confidence: 0.4 }),
};

export const punishmentSpec: AnalyzerSpec<"punishment"> = {
  type: "punishment",
  batchSize: 3,
  modelWorthy: () => false,
  instructions:
    "Chaque élément est une sanction ou une punition. Estime sa gravité, le travail demandé et si une signature des parents est requise.",
  properties: {
    severity: intSchema(1, 3, "Gravité, de 1 (légère) à 3 (grave)."),
    parentSignature: { type: "boolean", description: "Vrai si le texte demande une signature des parents." },
    workRequired: { type: "string", description: "Le travail à faire, en moins de 12 mots, ou vide." },
    summary: summarySchema,
    confidence: confidenceSchema,
  },
  required: ["severity", "parentSignature", "summary", "confidence"],
  describe: item => `Le : ${formatDate(item.date)}\n${item.text}`,
  sanitize: (raw, item): PunishmentFacts => ({
    severity: int(raw.severity, 1, 3, item.computed.exclusion ? 3 : 1),
    parentSignature: bool(raw.parentSignature, /sign/i.test(item.text)),
    workRequired: str(raw.workRequired, 100),
    summary: str(raw.summary, 140),
    confidence: num(raw.confidence, 0, 1, 0.5),
  }),
  fallback: (item): PunishmentFacts => ({
    severity: item.computed.exclusion ? 3 : 1,
    parentSignature: /sign/i.test(item.text),
    workRequired: "",
    summary: "",
    confidence: 0.4,
  }),
};

const OBSERVATION_KINDS = ["oubli", "comportement", "travail_non_fait", "encouragement", "autre"] as const;

const observationFromType = (item: SourceItem<"observation">): ObservationFacts => {
  const encouragement = item.computed.sectionType === "Encouragement" || /f[ée]licit|encourag|bravo/i.test(item.text);
  return {
    kind: encouragement
      ? "encouragement"
      : /oubli/i.test(item.text)
        ? "oubli"
        : /travail non fait|devoir non fait|pas fait/i.test(item.text)
          ? "travail_non_fait"
          : /comportement|bavard|insolen|retard/i.test(item.text)
            ? "comportement"
            : "autre",
    positive: encouragement,
    summary: "",
    confidence: 0.5,
  };
};

export const observationSpec: AnalyzerSpec<"observation"> = {
  type: "observation",
  batchSize: 6,
  modelWorthy: () => false,
  instructions: "Chaque élément est une observation de la vie scolaire. Dis si elle est positive et classe-la.",
  properties: {
    kind: enumSchema(OBSERVATION_KINDS),
    positive: { type: "boolean" },
    summary: summarySchema,
    confidence: confidenceSchema,
  },
  required: ["kind", "positive", "summary", "confidence"],
  describe: item => `Le : ${formatDate(item.date)}\n${item.text}`,
  sanitize: (raw, item): ObservationFacts => {
    const fallback = observationFromType(item);
    return {
      kind: pickEnum(raw.kind, OBSERVATION_KINDS, fallback.kind),
      positive: bool(raw.positive, fallback.positive),
      summary: str(raw.summary, 140),
      confidence: num(raw.confidence, 0, 1, 0.5),
    };
  },
  fallback: observationFromType,
};
