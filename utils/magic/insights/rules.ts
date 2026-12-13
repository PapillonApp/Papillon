import { Meal } from "@/services/shared/canteen";
import { Homework } from "@/services/shared/homework";
import { Course } from "@/services/shared/timetable";
import type { Services } from "@/stores/account/types";

export type CanteenQRService = {
  id: string;
  serviceId: Services;
};

export type CourseDay = {
  date: Date;
  courses: Course[];
};

export type BagItem =
  | { kind: "gear"; id: string; emoji: string; gear: GearId }
  | { kind: "homework"; id: string; homework: Homework }
  | { kind: "extracted"; id: string; emoji: string; label: string; homework: Homework };

export type ExtractedItem = {
  emoji: string;
  label: string;
  homeworkId: string;
};

export type GearId = "swim" | "sport" | "calculator" | "arts" | "music";

export type StarDish = {
  id: string;
  emoji: string;
  name: string;
};

export type EvaluationInsight = {
  kind: "evaluation";
  key: string;
  subject: string;
  type: string;
  date: number;
  topics: string[];
  remaining: number;
  remainingMinutes: number;
  stakes?: { down: number; up: number };
};

export type ResultInsight = {
  kind: "result";
  key: string;
  subject: string;
  type: string;
  value: number;
  deltaOwn?: number;
  impact?: number;
};

export type MagicInsight =
  | { kind: "qr" }
  | { kind: "dish"; dish: StarDish }
  | EvaluationInsight
  | ResultInsight
  | { kind: "bag"; day: CourseDay; isToday: boolean };

const LUNCH_START = 11 * 60 + 15;
const LUNCH_END = 13 * 60 + 45;
const MORNING_START = 5 * 60;
const EVENING_START = 15 * 60;
const BAG_LOOKAHEAD_DAYS = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

const GEAR_RULES: { gear: GearId; emoji: string; test: RegExp; exclusive?: boolean }[] = [
  { gear: "swim", emoji: "🩱", test: /natation|piscine/, exclusive: true },
  { gear: "sport", emoji: "👟", test: /\beps\b|sport|ed physique|education physique/, exclusive: true },
  { gear: "calculator", emoji: "🧮", test: /math|chimie|physique/ },
  { gear: "arts", emoji: "🎨", test: /arts? plast|dessin/ },
  { gear: "music", emoji: "🎵", test: /musi/ },
];

const GEAR_WORDS: Record<GearId, RegExp> = {
  swim: /maillot|serviette|bonnet/,
  sport: /tenue|basket|sport/,
  calculator: /calcul/,
  arts: /peinture|pinceau|crayons? de couleur/,
  music: /musique|flute/,
};

const STAR_DISHES: { id: string; emoji: string; test: RegExp }[] = [
  { id: "fries", emoji: "🍟", test: /\bfrites?\b|potatoes/ },
  { id: "pizza", emoji: "🍕", test: /pizza/ },
  { id: "burger", emoji: "🍔", test: /burger/ },
  { id: "nuggets", emoji: "🍗", test: /nuggets?/ },
  { id: "tacos", emoji: "🌮", test: /\btacos?\b/ },
  { id: "croque", emoji: "🥪", test: /croque/ },
  { id: "crepe", emoji: "🥞", test: /\bcrepes?\b/ },
  { id: "waffle", emoji: "🧇", test: /\bgaufres?\b/ },
  { id: "churros", emoji: "🍩", test: /churros/ },
];

export const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&amp;|&apos;/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const isSameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const minutesOf = (date: Date): number => date.getHours() * 60 + date.getMinutes();

const startOfDay = (date: Date): number => {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

export function gearForSubject(subject: string): { gear: GearId; emoji: string }[] {
  const name = normalize(subject);
  const found: { gear: GearId; emoji: string }[] = [];

  for (const rule of GEAR_RULES) {
    if (!rule.test.test(name)) {
      continue;
    }
    if (rule.exclusive) {
      return [{ gear: rule.gear, emoji: rule.emoji }];
    }
    found.push({ gear: rule.gear, emoji: rule.emoji });
  }

  return found;
}

export function buildBag(day: CourseDay, homeworks: Homework[], extracted?: ExtractedItem[]): BagItem[] {
  const items: BagItem[] = [];
  const seen = new Set<GearId>();

  for (const course of day.courses) {
    for (const { gear, emoji } of gearForSubject(course.subject)) {
      if (!seen.has(gear)) {
        seen.add(gear);
        items.push({ kind: "gear", id: `gear:${gear}`, emoji, gear });
      }
    }
  }

  const coveredByGear = (label: string) =>
    [...seen].some(gear => GEAR_WORDS[gear].test(normalize(label)));

  for (const homework of homeworks) {
    if (homework.isDone || !isSameDay(homework.dueDate, day.date)) {
      continue;
    }

    const found = extracted?.filter(item => item.homeworkId === homework.id) ?? [];
    if (found.length === 0) {
      items.push({ kind: "homework", id: `homework:${homework.id}`, homework });
      continue;
    }

    for (const item of found) {
      if (!coveredByGear(item.label)) {
        items.push({
          kind: "extracted",
          id: `extracted:${homework.id}:${normalize(item.label)}`,
          emoji: item.emoji,
          label: item.label,
          homework,
        });
      }
    }
  }

  return items;
}

export function findStarDish(meal: Meal | undefined): StarDish | undefined {
  if (!meal) {
    return undefined;
  }

  const foods = [meal.main, meal.side, meal.entry, meal.dessert]
    .flatMap(group => group ?? [])
    .map(food => ({ name: food.name, normalized: normalize(food.name) }));

  for (const dish of STAR_DISHES) {
    const food = foods.find(candidate => dish.test.test(candidate.normalized));
    if (food) {
      return { id: dish.id, emoji: dish.emoji, name: food.name };
    }
  }

  return undefined;
}

export function bagDay(now: Date, upcomingDays: CourseDay[]): { day: CourseDay; isToday: boolean } | undefined {
  const next = upcomingDays.find(day => day.courses.length > 0);
  if (!next) {
    return undefined;
  }

  const minutes = minutesOf(now);

  if (isSameDay(next.date, now)) {
    const started = next.courses[0].from.getTime() <= now.getTime();
    return !started && minutes >= MORNING_START ? { day: next, isToday: true } : undefined;
  }

  const daysAhead = Math.round((startOfDay(next.date) - startOfDay(now)) / DAY_MS);
  if (minutes >= EVENING_START && daysAhead > 0 && daysAhead <= BAG_LOOKAHEAD_DAYS) {
    return { day: next, isToday: false };
  }

  return undefined;
}

export function pickInsights(context: {
  now: Date;
  upcomingDays: CourseDay[];
  hasCanteenQR: boolean;
  todayLunch?: Meal;
  bagItems: BagItem[];
  dismissed: string[];
}): MagicInsight[] {
  const { now, upcomingDays, hasCanteenQR, todayLunch, bagItems, dismissed } = context;
  const minutes = minutesOf(now);
  const schoolToday = upcomingDays.some(day => isSameDay(day.date, now) && day.courses.length > 0);
  const insights: MagicInsight[] = [];

  if (hasCanteenQR && schoolToday && minutes >= LUNCH_START && minutes <= LUNCH_END) {
    insights.push({ kind: "qr" });
  }

  const dish = findStarDish(todayLunch);
  if (dish && schoolToday && minutes >= MORNING_START && minutes <= LUNCH_END) {
    insights.push({ kind: "dish", dish });
  }

  const bag = bagDay(now, upcomingDays);
  if (bag && bagItems.length > 0) {
    insights.push({ kind: "bag", day: bag.day, isToday: bag.isToday });
  }

  return insights.filter(insight => !dismissed.includes(insight.kind));
}
