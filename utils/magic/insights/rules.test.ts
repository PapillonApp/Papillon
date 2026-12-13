import { describe, expect, it } from "@jest/globals";

import { Homework } from "@/services/shared/homework";
import { Course, CourseType } from "@/services/shared/timetable";

import { bagDay, buildBag, findStarDish, gearForSubject, pickInsights } from "./rules";

const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes);

const course = (subject: string, from: Date, to: Date): Course => ({
  id: `${subject}-${from.getTime()}`,
  subject,
  type: CourseType.LESSON,
  from,
  to,
  createdByAccount: "account",
});

const homework = (subject: string, dueDate: Date, isDone = false): Homework => ({
  id: `${subject}-${dueDate.getTime()}`,
  subject,
  content: "<p>Exercice 4</p>",
  dueDate,
  isDone,
  attachments: [],
  evaluation: false,
  custom: false,
  createdByAccount: "account",
});

const tuesday = {
  date: at(15, 0),
  courses: [
    course("MATHEMATIQUES", at(15, 8), at(15, 9)),
    course("ED.PHYSIQUE & SPORT.", at(15, 9), at(15, 11)),
    course("PHYSIQUE-CHIMIE", at(15, 14), at(15, 15)),
  ],
};

describe("gearForSubject", () => {
  it("does not mistake sport for physics", () => {
    expect(gearForSubject("Éducation Physique & Sportive").map(g => g.gear)).toEqual(["sport"]);
    expect(gearForSubject("Ed Physique &amp Sport").map(g => g.gear)).toEqual(["sport"]);
  });

  it("prefers swimwear for swimming", () => {
    expect(gearForSubject("NATATION").map(g => g.gear)).toEqual(["swim"]);
  });

  it("asks for a calculator in sciences", () => {
    expect(gearForSubject("Sciences Physiques").map(g => g.gear)).toEqual(["calculator"]);
    expect(gearForSubject("Maths-Expertes").map(g => g.gear)).toEqual(["calculator"]);
  });

  it("ignores subjects without gear", () => {
    expect(gearForSubject("HISTOIRE-GEOGRAPHIE")).toEqual([]);
  });
});

describe("buildBag", () => {
  it("lists each gear once and homework due that day", () => {
    const items = buildBag(tuesday, [
      homework("PHYSIQUE-CHIMIE", at(15, 0)),
      homework("FRANCAIS", at(15, 0), true),
      homework("ANGLAIS", at(16, 0)),
    ]);

    expect(items.map(item => item.id)).toEqual([
      "gear:calculator",
      "gear:sport",
      `homework:PHYSIQUE-CHIMIE-${at(15, 0).getTime()}`,
    ]);
  });
});

describe("findStarDish", () => {
  it("finds fries first", () => {
    const dish = findStarDish({
      entry: [{ name: "Salade" }],
      main: [{ name: "Pizza reine" }],
      side: [{ name: "Frites" }],
    });
    expect(dish).toEqual({ id: "fries", emoji: "🍟", name: "Frites" });
  });

  it("ignores accents and case", () => {
    expect(findStarDish({ entry: [], dessert: [{ name: "CRÊPES au sucre" }] })?.id).toBe("crepe");
  });

  it("returns nothing for an ordinary meal", () => {
    expect(findStarDish({ entry: [], main: [{ name: "Poisson pané" }] })).toBeUndefined();
  });
});

describe("bagDay", () => {
  it("prepares tomorrow's bag in the evening", () => {
    expect(bagDay(at(14, 18), [tuesday])).toEqual({ day: tuesday, isToday: false });
  });

  it("stays quiet in the afternoon", () => {
    expect(bagDay(at(14, 13), [tuesday])).toBeUndefined();
  });

  it("offers a last check before the first course", () => {
    expect(bagDay(at(15, 7), [tuesday])).toEqual({ day: tuesday, isToday: true });
    expect(bagDay(at(15, 8, 30), [tuesday])).toBeUndefined();
  });

  it("looks over a weekend but not further", () => {
    expect(bagDay(at(12, 19), [tuesday])).toEqual({ day: tuesday, isToday: false });
    expect(bagDay(at(10, 19), [tuesday])).toBeUndefined();
  });
});

describe("pickInsights", () => {
  const base = {
    upcomingDays: [tuesday],
    hasCanteenQR: true,
    todayLunch: { entry: [], side: [{ name: "Frites" }] },
    bagItems: [],
    dismissed: [],
  };

  it("shows the QR code and the dish at lunch", () => {
    const kinds = pickInsights({ ...base, now: at(15, 12) }).map(i => i.kind);
    expect(kinds).toEqual(["qr", "dish"]);
  });

  it("hides the QR code outside lunch", () => {
    const kinds = pickInsights({ ...base, now: at(15, 10) }).map(i => i.kind);
    expect(kinds).toEqual(["dish"]);
  });

  it("shows nothing on a day without school", () => {
    expect(pickInsights({ ...base, now: at(13, 12) })).toEqual([]);
  });

  it("respects dismissals", () => {
    expect(pickInsights({ ...base, now: at(15, 12), dismissed: ["qr", "dish"] })).toEqual([]);
  });

  it("needs bag items to show the bag", () => {
    const items = buildBag(tuesday, []);
    const kinds = pickInsights({ ...base, now: at(14, 19), bagItems: items }).map(i => i.kind);
    expect(kinds).toEqual(["bag"]);
  });
});

describe("buildBag with extracted items", () => {
  const due = homework("MATHEMATIQUES", at(15, 0));

  it("replaces the homework with what to bring", () => {
    const items = buildBag(tuesday, [due], [
      { emoji: "📐", label: "Compas", homeworkId: due.id },
    ]);
    expect(items.map(item => item.kind)).toEqual(["gear", "gear", "extracted"]);
  });

  it("skips what the gear already covers", () => {
    const items = buildBag(tuesday, [due], [
      { emoji: "🧮", label: "Calculatrice", homeworkId: due.id },
    ]);
    expect(items.map(item => item.kind)).toEqual(["gear", "gear"]);
  });

  it("keeps the homework when nothing was extracted for it", () => {
    const items = buildBag(tuesday, [due], []);
    expect(items.map(item => item.kind)).toEqual(["gear", "gear", "homework"]);
  });
});
