import { Papicons } from "@getpapillon/papicons";
import * as PapillonKit from "@getpapillon/papillonkit";
import { Href } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Share, Switch } from "react-native";

import Disclosure from "@/components/Devmode/Disclosure";
import { clearMagicIndex, exportMagicIndex, useMagicCounts } from "@/database/useMagicIndex";
import { useAccountStore } from "@/stores/account";
import { useMagicIndexStore } from "@/stores/magicIndex";
import Icon from "@/ui/components/Icon";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { confirmDestructive, useDevAction } from "@/utils/devmode/actions";
import { setExperimentEnabled, useExperiment } from "@/utils/devmode/experiments";
import { canEmbed, embeddingDimension } from "@/utils/magic/index/embeddings";
import { clearArbitrationCache, pauseMagicIndex, resetMagicIndexReady, runMagicIndex } from "@/utils/magic/index/queue";
import { getMagicFlags, getModelCalls, getRunReports, MagicFlags, setMagicFlag } from "@/utils/magic/index/telemetry";
import { SETUP_SCENARIOS, SetupScenario } from "@/utils/magic/simulation";

import { devRow, flat, formatMs, formatWhen, INTELLIGENCE_LABELS, OUTCOME_LABELS, PHASE_LABELS } from "./shared";

const FLAG_LABELS: Record<keyof MagicFlags, { title: string; description: string }> = {
  forceRules: { title: "Forcer le moteur simplifié", description: "Ignore Apple Intelligence, règles uniquement" },
  skipEmbeddings: { title: "Désactiver les vecteurs", description: "Liens « similaires » par mots uniquement" },
  skipArbitration: { title: "Désactiver l'arbitrage", description: "Le modèle ne tranche plus les liens ambigus" },
  recordPrompts: { title: "Enregistrer les prompts", description: "Garde le texte envoyé et la réponse du modèle" },
};

const SCENARIO_ICONS: Record<SetupScenario, string> = {
  model: "Sparkles",
  rules: "Gears",
  nothing: "Archive",
  error: "Cross",
};

const availability = () => {
  try {
    const value = PapillonKit.intelligence.getAvailability();
    const label = INTELLIGENCE_LABELS[value.status] ?? value.status;
    return value.supportsLocale ? label : `${label}, langue non supportée`;
  } catch {
    return "Non supportée";
  }
};

export function useMagicOverviewSections() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const counts = useMagicCounts();
  const phase = useMagicIndexStore(state => state.phase);
  const progress = useMagicIndexStore(state => state.progress);
  const revision = useMagicIndexStore(state => state.revision);
  const accountId = useAccountStore(state => state.lastUsedAccount);
  const [flags, setFlags] = useState(getMagicFlags);
  const { running, run } = useDevAction();
  const enabled = useExperiment("magic");

  const runs = useMemo(() => getRunReports(), [revision]);
  const calls = useMemo(() => getModelCalls(), [revision]);
  const last = runs[0];

  const progressLine = Object.entries(progress)
    .filter(([, value]) => value.total > 0)
    .map(([type, value]) => `${type} ${value.done}/${value.total}`)
    .join(" · ");

  const toggleMagic = (value: boolean) => {
    setExperimentEnabled("magic", value);
    if (!value) {
      pauseMagicIndex();
    }
  };

  const toggle = (flag: keyof MagicFlags) => {
    setFlags(setMagicFlag(flag, !flags[flag]));
    useMagicIndexStore.getState().committed();
  };

  const wipe = () =>
    confirmDestructive(
      "Tout effacer",
      "L'index, le graphe et les vecteurs sont supprimés, puis tout est réanalysé.",
      "Effacer",
      () =>
        run("wipe", async () => {
          await clearMagicIndex();
          await runMagicIndex({ refresh: "full" });
        })
    );

  const exportIndex = () =>
    run("export", async () => {
      await Share.share({ message: await exportMagicIndex(), title: "magic-index.json" });
    });

  const action = (key: string, icon: string, label: string, description: string, onPress: () => void) => (
    <List.Item onPress={running ? undefined : onPress}>
      <List.Leading>
        <Icon>
          <Papicons name={icon} />
        </Icon>
      </List.Leading>
      <Typography variant="action">{label}</Typography>
      <Typography variant="body2" color="textSecondary">
        {description}
      </Typography>
      {running === key ? (
        <List.Trailing>
          <ActivityIndicator />
        </List.Trailing>
      ) : null}
    </List.Item>
  );

  const screen = (icon: string, label: string, description: string, href: string, value?: string | number) => (
    <List.Item href={href as Href}>
      <List.Leading>
        <Icon>
          <Papicons name={icon} />
        </Icon>
      </List.Leading>
      <Typography variant="action">{label}</Typography>
      <Typography variant="body2" color="textSecondary">
        {description}
      </Typography>
      <List.Trailing>
        <Disclosure value={value} />
      </List.Trailing>
    </List.Item>
  );

  return flat(
    <>
      <List.Section id="brain-switch">
        <List.SectionTitle>
          <Papicons name="Butterfly" color={muted} />
          <List.Label>Fonction en test</List.Label>
        </List.SectionTitle>
        <List.Item id="magic-enabled">
          <Typography variant="action">Activer Magic sur cet appareil</Typography>
          <Typography variant="body2" color="textSecondary">
            Éteint par défaut. Allumé, Papillon indexe tout, ouvre l'écran de premier lancement et affiche son avancement sur l'accueil.
          </Typography>
          <List.Trailing>
            <Switch value={enabled} onValueChange={toggleMagic} />
          </List.Trailing>
        </List.Item>
      </List.Section>

      <List.Section id="brain-state">
        <List.SectionTitle>
          <Papicons name="Sparkles" color={muted} />
          <List.Label>Cerveau Magic</List.Label>
        </List.SectionTitle>
        {devRow("État", progressLine ? `${PHASE_LABELS[phase] ?? phase} · ${progressLine}` : PHASE_LABELS[phase] ?? phase)}
        {devRow("Apple Intelligence", availability())}
        {devRow("Vecteurs", canEmbed() ? `Disponibles, dimension ${embeddingDimension() ?? "?"}` : "PapillonKit sans embed()")}
        {devRow("Entrées", counts.entries)}
        {devRow("Liens", counts.links)}
        {devRow("Matières · évaluations", `${counts.subjects} · ${counts.evaluations}`)}
        {last ? devRow("Dernière analyse", `${formatWhen(last.startedAt)} · ${formatMs(last.durationMs)} · ${OUTCOME_LABELS[last.outcome] ?? last.outcome}`) : null}
        {last ? devRow("Modèle (dernière analyse)", `${last.model.calls} appels · ${last.model.failures} échecs · moy. ${formatMs(last.model.calls ? last.model.totalMs / last.model.calls : 0)}`) : null}
      </List.Section>

      <List.Section id="brain-screens">
        <List.SectionTitle>
          <Papicons name="Search" color={muted} />
          <List.Label>Explorer</List.Label>
        </List.SectionTitle>
        {screen("Sparkles", "Graphe interactif", "Tous les liens, zoomable et déplaçable", "/(dev)/magic-graph")}
        {screen("Grid", "Explorateur", "Entrées, matières, évaluations, profs, notions", "/(dev)/magic-explorer")}
        {screen("Search", "Recherche", "Mots-clés et sens dans tout l'index", "/(dev)/magic-search")}
        {screen("Calendar", "Plan de révision", "Charge et travail jour par jour", "/(dev)/magic-plan")}
        {screen("Clock", "Historique des analyses", "Durées, appels, liens créés", "/(dev)/magic-runs", runs.length || undefined)}
        {screen("TextBubble", "Appels au modèle", "Prompts, réponses et latences", "/(dev)/magic-calls", calls.length || undefined)}
        {screen("Code", "Bac à sable IA", "Analyser un texte à la main", "/(dev)/magic-playground")}
      </List.Section>

      <List.Section id="brain-setup">
        <List.SectionTitle>
          <Papicons name="Butterfly" color={muted} />
          <List.Label>Écran de premier lancement</List.Label>
        </List.SectionTitle>
        {screen("Play", "Avec mes données", "Lance la vraie indexation complète", "/(modals)/magic-setup")}
        {SETUP_SCENARIOS.map(scenario => (
          <List.Item key={scenario.id} id={`setup-${scenario.id}`} href={`/(modals)/magic-setup?simulate=${scenario.id}` as Href}>
            <List.Leading>
              <Icon>
                <Papicons name={SCENARIO_ICONS[scenario.id]} />
              </Icon>
            </List.Leading>
            <Typography variant="action">{scenario.label}</Typography>
            <Typography variant="body2" color="textSecondary">
              Simulation, ne touche pas à l'index
            </Typography>
            <List.Trailing>
              <Disclosure />
            </List.Trailing>
          </List.Item>
        ))}
      </List.Section>

      <List.Section id="brain-actions">
        <List.SectionTitle>
          <Papicons name="Play" color={muted} />
          <List.Label>Actions</List.Label>
        </List.SectionTitle>
        {action("light", "Play", "Analyse rapide", "Cache, devoirs des 2 prochaines semaines et actus", () =>
          run("light", () => runMagicIndex({ refresh: "light" }))
        )}
        {action("full", "ArrowDownBox", "Analyse complète", "Recharge tout depuis le réseau puis analyse", () =>
          run("full", () => runMagicIndex({ refresh: "full" }))
        )}
        {action("relink", "Link", "Relier seulement", "Reconstruit le graphe sans rappeler le modèle", () =>
          run("relink", () => runMagicIndex({ relinkOnly: true }))
        )}
        {action("export", "ExternalLink", "Exporter l'index", "JSON complet : entrées, entités, liens, analyses", exportIndex)}
        {action("arbitration", "Archive", "Vider le cache d'arbitrage", "Le modèle retranchera les liens ambigus", () =>
          Alert.alert("Cache vidé", `${clearArbitrationCache()} décision(s) supprimée(s).`)
        )}
        {accountId
          ? action("ready", "Unlock", "Refaire l'indexation initiale", "Relance la première analyse complète au prochain retour sur l'accueil", () => {
            resetMagicIndexReady(accountId);
            Alert.alert("C'est noté", "L'indexation complète repartira au prochain retour sur l'accueil.");
          })
          : null}
        {action("wipe", "Trash", "Tout effacer et réanalyser", "Supprime l'index et repart de zéro", wipe)}
      </List.Section>

      <List.Section id="brain-flags">
        <List.SectionTitle>
          <Papicons name="Gears" color={muted} />
          <List.Label>Options</List.Label>
        </List.SectionTitle>
        {(Object.keys(FLAG_LABELS) as (keyof MagicFlags)[]).map(flag => (
          <List.Item key={flag} id={flag}>
            <Typography variant="action">{FLAG_LABELS[flag].title}</Typography>
            <Typography variant="body2" color="textSecondary">
              {FLAG_LABELS[flag].description}
            </Typography>
            <List.Trailing>
              <Switch value={flags[flag]} onValueChange={() => toggle(flag)} />
            </List.Trailing>
          </List.Item>
        ))}
      </List.Section>
    </>
  );
}
