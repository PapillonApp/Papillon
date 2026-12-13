export const INDEX_VERSION = 1;

export type SourceType =
  | "homework"
  | "grade"
  | "news"
  | "message"
  | "absence"
  | "punishment"
  | "observation";

export type Engine = "model" | "rules";

export const ACTION_TYPES = [
  "signature",
  "paiement",
  "document",
  "materiel",
  "sortie",
  "rendez_vous",
  "evaluation",
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export type MagicAction = {
  type: ActionType;
  label: string;
  quote: string;
  deadline?: string;
  amount?: string;
};

export type Quoted = { label: string; quote: string };
export type BagThing = Quoted & { emoji: string };

export const HOMEWORK_CATEGORIES = [
  "exercice",
  "redaction",
  "oral",
  "lecture",
  "lecon",
  "revision",
  "evaluation",
  "projet",
  "recherche",
  "administratif",
  "materiel",
  "autre",
] as const;
export type HomeworkCategory = (typeof HOMEWORK_CATEGORIES)[number];

export const EVALUATION_TYPES = [
  "ds",
  "interro",
  "controle",
  "oral",
  "dm",
  "qcm",
  "examen_blanc",
  "aucun",
] as const;
export type EvaluationType = (typeof EVALUATION_TYPES)[number];

export type HomeworkFacts = {
  category: HomeworkCategory;
  evaluationType: EvaluationType;
  graded: boolean;
  difficulty: number;
  effortMinutes: number;
  importance: number;
  returnFormat: "papier" | "numerique" | "oral" | "aucun";
  needsComputer: boolean;
  needsPrinting: boolean;
  workMode: "seul" | "groupe";
  resources: Quoted[];
  topics: string[];
  skills: string[];
  nextStep: string;
  bag: BagThing[];
  actions: MagicAction[];
  summary: string;
  language: string;
  confidence: number;
};

export type GradeFacts = {
  evaluationType: EvaluationType;
  topics: string[];
  confidence: number;
};

export const NEWS_CATEGORIES = [
  "info",
  "action",
  "evenement",
  "sortie",
  "reunion",
  "menu",
  "securite",
  "orientation",
  "examen",
  "vie_de_classe",
] as const;

export type DatedEvent = Quoted & { date?: string; time?: string; place?: string };

export type NewsFacts = {
  category: (typeof NEWS_CATEGORIES)[number];
  audience: "eleve" | "parents" | "tous";
  importance: number;
  actions: MagicAction[];
  events: DatedEvent[];
  replyRequired: boolean;
  subjects: string[];
  reminder: boolean;
  summary: string;
  confidence: number;
};

export type MessageFacts = {
  senderRole: "prof" | "cpe" | "direction" | "vie_scolaire" | "parent" | "autre";
  kind: "convocation" | "info" | "demande" | "relance" | "felicitation" | "avertissement" | "organisation";
  replyExpected: boolean;
  deadline?: string;
  tone: "neutre" | "positif" | "alerte";
  importance: number;
  actions: MagicAction[];
  topics: string[];
  summary: string;
  confidence: number;
};

export type AbsenceFacts = {
  reasonCategory: "maladie" | "rendez_vous" | "transport" | "familial" | "autre" | "inconnu";
  summary: string;
  confidence: number;
};

export type PunishmentFacts = {
  severity: number;
  parentSignature: boolean;
  workRequired: string;
  summary: string;
  confidence: number;
};

export type ObservationFacts = {
  kind: "oubli" | "comportement" | "travail_non_fait" | "encouragement" | "autre";
  positive: boolean;
  summary: string;
  confidence: number;
};

export type FactsBySource = {
  homework: HomeworkFacts;
  grade: GradeFacts;
  news: NewsFacts;
  message: MessageFacts;
  absence: AbsenceFacts;
  punishment: PunishmentFacts;
  observation: ObservationFacts;
};

export type SourceItem<T extends SourceType = SourceType> = {
  sourceType: T;
  sourceId: string;
  nodeKey: string;
  subject?: string;
  subjectKey: string;
  title?: string;
  text: string;
  date?: Date;
  contentHash: string;
  computed: Record<string, unknown>;
};

export type EntryPayload<T extends SourceType = SourceType> = {
  facts: FactsBySource[T];
  computed: Record<string, unknown>;
  text?: string;
  title?: string;
  subject?: string;
  date?: number;
};

export type EntryData<T extends SourceType = SourceType> = {
  nodeKey: string;
  sourceType: T;
  sourceId: string;
  subjectKey: string;
  contentHash: string;
  engine: Engine;
  version: number;
  category: string;
  importance: number;
  priority: number;
  dueAt?: number;
  payload: EntryPayload<T>;
  attempts: number;
  indexedAt: number;
};

export type EntityKind = "subject" | "evaluation" | "topic" | "student" | "day" | "teacher" | "plan";

export type EntityData = {
  nodeKey: string;
  kind: EntityKind;
  subjectKey: string;
  title: string;
  date?: number;
  status: string;
  payload: Record<string, unknown>;
};

export type Relation =
  | "about_subject"
  | "prepares"
  | "graded_by"
  | "covers_topic"
  | "mentions"
  | "requires"
  | "missed"
  | "taught_by"
  | "sent_by"
  | "duplicate"
  | "related";

export type LinkData = {
  fromKey: string;
  toKey: string;
  relation: Relation;
  confidence: number;
  method: "rule" | "model" | "embedding" | "lexical";
  quote?: string;
  reason?: string;
};

export type OverrideData = {
  nodeKey: string;
  property: string;
  value: unknown;
  createdAt: number;
};

export const nodeKeyOf = (sourceType: SourceType, sourceId: string) => `${sourceType}:${sourceId}`;
