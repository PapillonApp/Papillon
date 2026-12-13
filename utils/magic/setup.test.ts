import { describe, expect, it, jest } from "@jest/globals";

jest.mock("@/utils/subjects/name", () => ({
  getSubjectName: (subject: string) => (subject === "MATHEMATIQUES" ? "Mathématiques" : subject),
}));
jest.mock("./index/queue", () => ({}));
jest.mock("@/stores/magicIndex", () => ({ useMagicIndexStore: { getState: () => ({}) } }));
jest.mock("@/utils/logger/logger", () => ({ warn: () => {} }));

import { buildSetupSections } from "./setup";
import { SourceSnapshot } from "./index/sources";

const NOW = new Date(2026, 11, 14, 10, 0);
const day = (offset: number, hours = 8) => new Date(2026, 11, 14 + offset, hours, 0);

const snapshot = (overrides: Partial<SourceSnapshot> = {}): SourceSnapshot => ({
  homeworks: [],
  grades: [],
  news: [],
  threads: [],
  attendance: [],
  courses: [],
  periods: [],
  ...overrides,
});

const homework = (id: string, content: string, dueDate: Date) =>
  ({ id, subject: "MATHEMATIQUES", content, dueDate, isDone: false, attachments: [], evaluation: false, custom: false, createdByAccount: "a" }) as never;

describe("buildSetupSections", () => {
  it("shows nothing for an empty account", () => {
    expect(buildSetupSections(snapshot(), NOW)).toEqual([]);
  });

  it("lists upcoming homework first, soonest first, then the latest past ones", () => {
    const sections = buildSetupSections(
      snapshot({
        homeworks: [
          homework("old", "<p>Vieux devoir</p>", day(-3)),
          homework("later", "Exercice 4 page 42", day(5)),
          homework("tomorrow", "Lire le chapitre 3", day(1)),
          homework("broken", "Date cassée", new Date("nope")),
        ],
      }),
      NOW
    );
    expect(sections).toHaveLength(1);
    expect(sections[0].items).toEqual([
      { title: "Mathématiques · Lire le chapitre 3", value: "demain" },
      { title: "Mathématiques · Exercice 4 page 42", value: expect.any(String) },
      { title: "Mathématiques · Vieux devoir", value: expect.any(String) },
    ]);
  });

  it("shows the same homework once", () => {
    const [section] = buildSetupSections(
      snapshot({ homeworks: [homework("a", "Vocabulaire", day(1)), homework("b", "Vocabulaire", day(1)), homework("c", "Vocabulaire", day(2))] }),
      NOW
    );
    expect(section.items).toHaveLength(2);
  });

  it("keeps at most six rows per section and shortens long texts", () => {
    const homeworks = Array.from({ length: 10 }, (_, index) => homework(`h${index}`, "x".repeat(80), day(index + 1)));
    const [section] = buildSetupSections(snapshot({ homeworks }), NOW);
    expect(section.items).toHaveLength(6);
    expect(section.items[0].title.length).toBeLessThanOrEqual("Mathématiques · ".length + 42);
    expect(section.items[0].title.endsWith("…")).toBe(true);
  });

  it("prints grades as the school wrote them", () => {
    const grade = (id: string, value: number, extra: object = {}) => ({
      id,
      subjectName: "MATHEMATIQUES",
      givenAt: day(-Number(id.slice(1))),
      coefficient: 1,
      outOf: { value: 20 },
      studentScore: { value },
      ...extra,
    });
    const [section] = buildSetupSections(
      snapshot({
        grades: [
          {
            subjects: [
              {
                grades: [
                  grade("g1", 16.5),
                  grade("g2", 8, { outOf: { value: 10 } }),
                  grade("g3", 0, { studentScore: { value: 0, status: "Abs", disabled: true } }),
                  grade("g4", 12, { givenAt: undefined }),
                ],
              },
            ],
          },
        ],
      } as never),
      NOW
    );
    expect(section.label).toBe("Magic_Setup_Step_Grades");
    expect(section.items.map(item => item.value)).toEqual(["16,5", "8/10", "Abs"]);
  });

  it("only keeps recent messages and labels school life", () => {
    const sections = buildSetupSections(
      snapshot({
        threads: [
          {
            chatId: "c",
            subject: "Changement de salle",
            messages: [
              { id: "m1", author: "M. Lefèvre", content: "", date: day(-1) },
              { id: "m2", author: "M. Lefèvre", content: "", date: day(-200) },
            ],
          },
        ],
        attendance: [
          {
            absences: [{ id: "a", from: day(-2), to: day(-2, 10), timeMissed: 120, justified: false }],
            punishments: [{ id: "p", givenAt: day(-4), nature: "Retenue" }],
            observations: [{ id: "o", givenAt: day(-1), sectionName: "Oubli de matériel", subjectName: "MATHEMATIQUES" }],
          },
        ],
      } as never),
      NOW
    );
    expect(sections.map(section => section.id)).toEqual(["message", "life"]);
    expect(sections[0].items).toEqual([{ title: "M. Lefèvre · Changement de salle", value: "hier" }]);
    expect(sections[1].items).toEqual([
      { title: "Oubli de matériel · Mathématiques", value: "hier" },
      { title: "Absence à justifier", value: "2 h" },
      { title: "Retenue", value: expect.any(String) },
    ]);
  });
});
