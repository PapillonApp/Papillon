import { useMagicIndexStore } from "@/stores/magicIndex";
import type { SourceType } from "@/utils/magic/index/types";

export type SetupScenario = "model" | "rules" | "nothing" | "error";

export const SETUP_SCENARIOS: { id: SetupScenario; label: string }[] = [
  { id: "model", label: "Avec Apple Intelligence" },
  { id: "rules", label: "Sans Apple Intelligence" },
  { id: "nothing", label: "Rien de nouveau" },
  { id: "error", label: "Erreur en cours de route" },
];

const TOTALS: Record<SourceType, number> = {
  homework: 24,
  grade: 18,
  news: 9,
  message: 6,
  absence: 2,
  punishment: 1,
  observation: 3,
};

export type SimulatedSection = {
  id: string;
  /** Translation key of the section's name */
  label: string;
  /** The sources whose progress this section stands for */
  types: SourceType[];
  items: { title: string; value: string }[];
};

// What the setup screen shows being read while the simulation runs, in the order sources are analysed
export const SIMULATED_SECTIONS: SimulatedSection[] = [
  {
    id: "homework",
    label: "Magic_Setup_Step_Homework",
    types: ["homework"],
    items: [
      { title: "Maths · Exercices 12 à 18", value: "lun." },
      { title: "Français · Dissertation", value: "mar." },
      { title: "Histoire · Fiche de révision", value: "mer." },
      { title: "Anglais · Expression écrite", value: "jeu." },
      { title: "SVT · Compte rendu de TP", value: "ven." },
      { title: "Physique · DM n°4", value: "lun." },
    ],
  },
  {
    id: "grade",
    label: "Magic_Setup_Step_Grades",
    types: ["grade"],
    items: [
      { title: "Mathématiques", value: "16,5" },
      { title: "Français", value: "14" },
      { title: "Histoire-Géographie", value: "12,5" },
      { title: "Physique-Chimie", value: "15" },
      { title: "SVT", value: "17" },
      { title: "Anglais", value: "18" },
    ],
  },
  {
    id: "news",
    label: "Magic_Setup_Step_News",
    types: ["news"],
    items: [
      { title: "Sortie au musée d'Orsay", value: "12 mars" },
      { title: "Réunion parents-professeurs", value: "18 mars" },
      { title: "Semaine de l'orientation", value: "24 mars" },
    ],
  },
  {
    id: "message",
    label: "Magic_Setup_Step_Messages",
    types: ["message"],
    items: [
      { title: "M. Lefèvre · Changement de salle", value: "hier" },
      { title: "Vie scolaire · Carnet de liaison", value: "lun." },
    ],
  },
  {
    id: "life",
    label: "Magic_Setup_Step_Life",
    types: ["absence", "punishment", "observation"],
    items: [
      { title: "Absence justifiée", value: "2 h" },
      { title: "Retard", value: "10 min" },
      { title: "Observation · Travail sérieux", value: "mar." },
    ],
  },
];

const ORDER: SourceType[] = ["homework", "grade", "news", "message", "absence", "punishment", "observation"];

export function simulateMagicSetup(scenario: SetupScenario): () => void {
  const store = useMagicIndexStore.getState();
  const timers: ReturnType<typeof setTimeout>[] = [];
  let interval: ReturnType<typeof setInterval> | undefined;
  let ticks = 0;

  store.start(scenario === "rules" ? "rules" : "model");

  timers.push(
    setTimeout(() => {
      const totals = scenario === "nothing" ? Object.fromEntries(ORDER.map(type => [type, 0])) : TOTALS;
      useMagicIndexStore.getState().setTotals(totals);

      interval = setInterval(() => {
        ticks++;
        const state = useMagicIndexStore.getState();
        if (scenario === "error" && ticks === 18) {
          clearInterval(interval);
          state.setPhase("error", "simulation");
          return;
        }
        const next = ORDER.find(type => state.progress[type].done < state.progress[type].total);
        if (next) {
          state.advance(next, 1 + Math.floor(Math.random() * 3));
          return;
        }
        clearInterval(interval);
        state.setPhase("linking");
        timers.push(
          setTimeout(() => {
            useMagicIndexStore.getState().committed(scenario === "nothing" ? 12 : 347);
            useMagicIndexStore.getState().setPhase("done");
          }, 2200)
        );
      }, scenario === "rules" ? 90 : 260);
    }, 1400)
  );

  return () => {
    timers.forEach(clearTimeout);
    if (interval) {
      clearInterval(interval);
    }
  };
}
