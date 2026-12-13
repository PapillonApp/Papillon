import { SetupScenario, simulateMagicSetup } from "./simulation";

export function startMagicSetup(simulate?: SetupScenario): () => void {
  return simulateMagicSetup(simulate ?? "model");
}

export function finishMagicSetup(_accountId: string | undefined, _simulate?: SetupScenario): void {}
