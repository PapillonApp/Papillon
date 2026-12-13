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
