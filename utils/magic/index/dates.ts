const MONTHS = [
  "janvier",
  "fevrier",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "aout",
  "septembre",
  "octobre",
  "novembre",
  "decembre",
];

const DAY_MS = 24 * 60 * 60 * 1000;

export const dayKeyOf = (date: Date | number): string => {
  const day = new Date(date);
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${month}-${dayOfMonth}`;
};

export const startOfDay = (date: Date | number): number => {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

export const daysBetween = (from: Date | number, to: Date | number): number =>
  Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);

const strip = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const closestYear = (month: number, day: number, reference: Date): Date => {
  const candidates = [-1, 0, 1].map(offset => new Date(reference.getFullYear() + offset, month, day));
  return candidates.reduce((best, candidate) =>
    Math.abs(candidate.getTime() - reference.getTime()) < Math.abs(best.getTime() - reference.getTime()) ? candidate : best
  );
};

export function parseFrenchDate(text: string | undefined, reference: Date): Date | undefined {
  if (!text) {
    return undefined;
  }
  const value = strip(text);

  const numeric = value.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]) - 1;
    if (day >= 1 && day <= 31 && month >= 0 && month <= 11) {
      if (numeric[3]) {
        const year = Number(numeric[3]) < 100 ? 2000 + Number(numeric[3]) : Number(numeric[3]);
        return new Date(year, month, day);
      }
      return closestYear(month, day, reference);
    }
  }

  const written = value.match(new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MONTHS.join("|")})(?:\\s+(\\d{4}))?`));
  if (written) {
    const day = Number(written[1]);
    const month = MONTHS.indexOf(written[2]);
    if (written[3]) {
      return new Date(Number(written[3]), month, day);
    }
    return closestYear(month, day, reference);
  }

  return undefined;
}
