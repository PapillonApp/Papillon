import { Homework } from "@/services/shared/homework";
import { Course, CourseType } from "@/services/shared/timetable";
import { BagItem, CourseDay, MagicInsight } from "@/utils/magic/insights/rules";

export type MagicScenario = {
  id: string;
  label: string;
  description: string;
  insights: MagicInsight[];
  bagItems: BagItem[];
  checked: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

const today = () => {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day;
};

const at = (offsetDays: number, hours: number, minutes = 0) => {
  const date = new Date(today().getTime() + offsetDays * DAY_MS);
  date.setHours(hours, minutes, 0, 0);
  return date;
};

const course = (subject: string, offsetDays: number, from: number, to: number): Course => ({
  id: `mock-${subject}-${offsetDays}-${from}`,
  subject,
  type: CourseType.LESSON,
  from: at(offsetDays, from),
  to: at(offsetDays, to),
  room: "B204",
  teacher: "M. Martin",
  createdByAccount: "mock",
});

const homework = (id: string, subject: string, content: string, offsetDays: number): Homework => ({
  id,
  subject,
  content,
  dueDate: at(offsetDays, 0),
  isDone: false,
  attachments: [],
  evaluation: false,
  custom: false,
  createdByAccount: "mock",
});

const tomorrow: CourseDay = {
  date: at(1, 0),
  courses: [
    course("MATHEMATIQUES", 1, 8, 9),
    course("ED.PHYSIQUE & SPORT.", 1, 9, 11),
    course("FRANCAIS", 1, 13, 14),
    course("PHYSIQUE-CHIMIE", 1, 14, 16),
  ],
};

const longDay: CourseDay = {
  date: at(1, 0),
  courses: [
    course("ENSEIGNEMENT SCIENTIFIQUE ET NUMERIQUE OPTION RENFORCEE", 1, 8, 10),
    course("ARTS PLASTIQUES", 1, 10, 12),
    course("EDUCATION MUSICALE", 1, 13, 15),
    course("NATATION", 1, 15, 17),
  ],
};

const bag: BagItem[] = [
  { kind: "gear", id: "gear:calculator", emoji: "🧮", gear: "calculator" },
  { kind: "gear", id: "gear:sport", emoji: "👟", gear: "sport" },
  {
    kind: "extracted",
    id: "extracted:compas",
    emoji: "📐",
    label: "Compas",
    homework: homework("h1", "MATHEMATIQUES", "Apporter votre compas", 1),
  },
  {
    kind: "extracted",
    id: "extracted:autorisation",
    emoji: "✍️",
    label: "Autorisation de sortie signée",
    homework: homework("h2", "FRANCAIS", "Rendre l'autorisation signée pour la sortie au théâtre", 1),
  },
  {
    kind: "homework",
    id: "homework:h3",
    homework: homework("h3", "PHYSIQUE-CHIMIE", "<p>Exercices 12, 13 et 14 page 87 sur la loi d'Ohm</p>", 1),
  },
];

const longBag: BagItem[] = [
  { kind: "gear", id: "gear:arts", emoji: "🎨", gear: "arts" },
  { kind: "gear", id: "gear:music", emoji: "🎵", gear: "music" },
  { kind: "gear", id: "gear:swim", emoji: "🩱", gear: "swim" },
  {
    kind: "extracted",
    id: "extracted:long",
    emoji: "📚",
    label: "Le manuel de littérature et le cahier d'exercices",
    homework: homework("h4", "ENSEIGNEMENT SCIENTIFIQUE ET NUMERIQUE OPTION RENFORCEE", "Apporter le manuel", 1),
  },
  {
    kind: "homework",
    id: "homework:h5",
    homework: homework(
      "h5",
      "HISTOIRE-GEOGRAPHIE",
      "<p>Rédiger une composition de deux pages sur les transformations de l'espace méditerranéen au Moyen Âge, en vous appuyant sur les documents 1 à 6</p>",
      1
    ),
  },
];

const qr: MagicInsight = { kind: "qr" };
const fries: MagicInsight = { kind: "dish", dish: { id: "fries", emoji: "🍟", name: "Frites" } };
const pizza: MagicInsight = { kind: "dish", dish: { id: "pizza", emoji: "🍕", name: "Pizza 4 fromages" } };

const evaluation: MagicInsight = {
  kind: "evaluation",
  key: "eval:maths:mock",
  subject: "Mathématiques",
  type: "ds",
  date: at(1, 0).getTime(),
  topics: ["Fonctions affines", "Équations"],
  remaining: 2,
  remainingMinutes: 45,
  stakes: { down: -1.2, up: 0.8 },
};

const goodResult: MagicInsight = {
  kind: "result",
  key: "eval:maths:result",
  subject: "Mathématiques",
  type: "ds",
  value: 15.5,
  deltaOwn: 2.3,
  impact: 0.4,
};

const hardResult: MagicInsight = {
  kind: "result",
  key: "eval:physique:result",
  subject: "Physique-Chimie",
  type: "interro",
  value: 8,
  deltaOwn: -3.1,
  impact: -0.6,
};

export const MAGIC_SCENARIOS: MagicScenario[] = [
  {
    id: "lunch",
    label: "Midi",
    description: "QR code cantine et frites au menu",
    insights: [qr, fries],
    bagItems: [],
    checked: [],
  },
  {
    id: "morning",
    label: "Matin",
    description: "Plat du jour et DS de demain",
    insights: [pizza, evaluation],
    bagItems: [],
    checked: [],
  },
  {
    id: "evening",
    label: "Soir",
    description: "Sac magique pour demain",
    insights: [{ kind: "bag", day: tomorrow, isToday: false }],
    bagItems: bag,
    checked: ["gear:sport"],
  },
  {
    id: "morning-check",
    label: "Avant de partir",
    description: "Dernière vérif du sac le matin",
    insights: [{ kind: "bag", day: tomorrow, isToday: true }],
    bagItems: bag,
    checked: [],
  },
  {
    id: "bag-ready",
    label: "Sac prêt",
    description: "Tout est coché",
    insights: [{ kind: "bag", day: tomorrow, isToday: false }],
    bagItems: bag,
    checked: bag.map(item => item.id),
  },
  {
    id: "good-grade",
    label: "Bonne note",
    description: "Résultat au-dessus de la moyenne",
    insights: [goodResult],
    bagItems: [],
    checked: [],
  },
  {
    id: "hard-grade",
    label: "Note difficile",
    description: "Résultat en dessous de la moyenne",
    insights: [hardResult],
    bagItems: [],
    checked: [],
  },
  {
    id: "everything",
    label: "Tout en même temps",
    description: "Toutes les cartes empilées",
    insights: [qr, fries, evaluation, goodResult, { kind: "bag", day: tomorrow, isToday: false }],
    bagItems: bag,
    checked: [],
  },
  {
    id: "long",
    label: "Textes longs",
    description: "Noms de matières et contenus très longs",
    insights: [
      { kind: "dish", dish: { id: "burger", emoji: "🍔", name: "Burger de bœuf charolais sauce barbecue maison et potatoes" } },
      {
        ...evaluation,
        subject: "Enseignement scientifique et numérique option renforcée",
        type: "examen_blanc",
        topics: ["Transformations chimiques en solution aqueuse", "Énergie", "Ondes mécaniques"],
        remaining: 5,
        remainingMinutes: 240,
      },
      { kind: "bag", day: longDay, isToday: false },
    ],
    bagItems: longBag,
    checked: [],
  },
];
