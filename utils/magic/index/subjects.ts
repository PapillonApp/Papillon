import { normalize } from "./text";

const ALIASES: [string, RegExp][] = [
  ["eps", /\beps\b|sport|ed physique|education physique|natation/],
  ["mathsexpertes", /maths? expert/],
  ["mathscomplementaires", /maths? complement/],
  ["maths", /\bmath/],
  ["physiquechimie", /physique|chimie|sciences physiques/],
  ["svt", /\bsvt\b|sciences? (de la )?vie|sciences? vie/],
  ["histoiredesarts", /histoire des arts/],
  ["histoiregeo", /\bhist|\bgeo(graphie)?\b/],
  ["emc", /\bemc\b|moral et civique|ed civique|education civique/],
  ["francais", /\bfran(c|ca)ais\b|\bfr\b|litterature/],
  ["philosophie", /philo/],
  ["anglais", /anglais|\blv\d? ?ang|english/],
  ["espagnol", /espagnol|spanish/],
  ["allemand", /allemand|german/],
  ["italien", /italien/],
  ["latin", /\blatin\b|\blca lat/],
  ["grec", /\bgrec\b/],
  ["ses", /\bses\b|sciences? econ/],
  ["nsi", /\bnsi\b|numerique et sciences inf/],
  ["snt", /\bsnt\b|sciences numeriques/],
  ["technologie", /techno/],
  ["artsplastiques", /arts? plast|dessin/],
  ["musique", /musi/],
  ["hggsp", /hggsp|geopolitique/],
  ["llcer", /llcer/],
  ["ap", /accompagnement perso|\bap\b/],
  ["vieclasse", /vie de classe/],
];

const cache = new Map<string, string>();

export function subjectKeyOf(subject: string | undefined): string {
  if (!subject) {
    return "autre";
  }
  const cached = cache.get(subject);
  if (cached) {
    return cached;
  }

  const name = normalize(subject);
  const alias = ALIASES.find(([, test]) => test.test(name));
  const key = alias ? alias[0] : name.replace(/\b(lv\d|grp?\s?\w+|\d+)\b/g, "").replace(/\s+/g, "") || "autre";
  cache.set(subject, key);
  return key;
}

export function topicKeyOf(subjectKey: string, topic: string): string {
  const words = normalize(topic)
    .split(" ")
    .filter(word => word.length > 2 && !STOP_WORDS.has(word))
    .map(word => (word.length > 4 ? word.replace(/(s|x)$/, "") : word));
  return `topic:${subjectKey}:${words.join("-") || normalize(topic).replace(/\s+/g, "-")}`;
}

const STOP_WORDS = new Set([
  "les",
  "des",
  "une",
  "pour",
  "sur",
  "dans",
  "avec",
  "chapitre",
  "chap",
  "partie",
  "lecon",
  "cours",
  "notion",
  "notions",
]);
