export type GearId = "swim" | "sport" | "calculator" | "arts" | "music";

const GEAR_RULES: { gear: GearId; test: RegExp; exclusive?: boolean }[] = [
  { gear: "swim", test: /natation|piscine/, exclusive: true },
  { gear: "sport", test: /\beps\b|sport|ed physique|education physique/, exclusive: true },
  { gear: "calculator", test: /math|chimie|physique/ },
  { gear: "arts", test: /arts? plast|dessin/ },
  { gear: "music", test: /musi/ },
];

export const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&amp;|&apos;/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function gearForSubject(subject: string): GearId[] {
  const name = normalize(subject);
  const found: GearId[] = [];
  for (const rule of GEAR_RULES) {
    if (!rule.test.test(name)) {
      continue;
    }
    if (rule.exclusive) {
      return [rule.gear];
    }
    found.push(rule.gear);
  }
  return found;
}
