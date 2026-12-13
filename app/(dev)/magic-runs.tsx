import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import React, { useMemo, useState } from "react";

import { devIntro, DevPage, devRow, formatMs, formatWhen, flat, OUTCOME_LABELS } from "@/components/magic-dev/shared";
import { useMagicIndexStore } from "@/stores/magicIndex";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { clearRunReports, getRunReports, RunReport } from "@/utils/magic/index/telemetry";

const summary = (run: RunReport) =>
  [
    formatMs(run.durationMs),
    `${run.items.stale}/${run.items.collected} analysés`,
    `${run.model.calls} appels`,
    `${run.graph.links} liens`,
  ].join(" · ");

export default function MagicRuns() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const revision = useMagicIndexStore(state => state.revision);
  const [cleared, setCleared] = useState(0);
  const runs = useMemo(() => getRunReports(), [revision, cleared]);
  const [open, setOpen] = useState<string | undefined>(runs[0]?.id);

  return (
    <DevPage>
      {devIntro("Les 25 dernières analyses du cerveau : durée de chaque phase, appels au modèle, vecteurs et liens créés. Touche une analyse pour voir le détail.")}
      {runs.length === 0 ? (
        <List.View>
          <Typography variant="body2" color="textSecondary" align="center">
            Aucune analyse enregistrée.
          </Typography>
        </List.View>
      ) : null}
      {runs.map(run => (
        <List.Section key={run.id} id={run.id}>
          <List.SectionTitle>
            <Papicons name={run.outcome === "done" ? "Check" : run.outcome === "error" ? "AlertTriangle" : "Pause"} color={muted} />
            <List.Label>{`${formatWhen(run.startedAt)} · ${run.refresh === "full" ? "complète" : run.refresh === "light" ? "rapide" : "cache"} · ${run.engine === "model" ? "Apple Intelligence" : "règles"}`}</List.Label>
          </List.SectionTitle>
          <List.Item onPress={() => setOpen(open === run.id ? undefined : run.id)}>
            <Typography variant="action">{OUTCOME_LABELS[run.outcome] ?? run.outcome}</Typography>
            <Typography variant="body2" color="textSecondary">
              {summary(run)}
            </Typography>
          </List.Item>
          {open === run.id ? flat(
            <>
              {run.error ? devRow("Erreur", run.error) : null}
              {Object.entries(run.phases).map(([phase, ms]) => devRow(`⏱ ${phase}`, formatMs(ms), undefined, phase))}
              {(run.backfill ?? []).map((item, index) =>
                devRow(
                  `${item.ok ? "Récupéré" : "Échec"} · ${item.label}`,
                  item.ok ? formatMs(item.ms) : `${formatMs(item.ms)} · ${item.error ?? "erreur"}`,
                  undefined,
                  `backfill-${index}`
                )
              )}
              {devRow("Éléments collectés", run.items.collected)}
              {devRow("À analyser · supprimés", `${run.items.stale} · ${run.items.removed}`)}
              {Object.entries(run.items.byType).map(([type, stats]) => devRow(`↳ ${type}`, `${stats?.model ?? 0} modèle · ${stats?.rules ?? 0} règles`, undefined, type))}
              {devRow("Modèle", `${run.model.calls} appels · ${run.model.failures} échecs · max ${formatMs(run.model.maxMs)} · ${run.model.promptChars} car.`)}
              {devRow("Arbitrage", `${run.arbitrations.ambiguous} ambigus · ${run.arbitrations.asked} demandés · ${run.arbitrations.cached} en cache`)}
              {devRow("Vecteurs", 
                  run.vectors.available
                    ? `${run.vectors.computed} calculés · ${run.vectors.stored} stockés · dim ${run.vectors.dimension} · ${formatMs(run.vectors.durationMs)}`
                    : "indisponibles"
                )}
              {devRow("Entités", Object.entries(run.graph.byKind).map(([kind, count]) => `${kind} ${count}`).join(", "))}
              {devRow("Liens", Object.entries(run.graph.byRelation).map(([relation, count]) => `${relation} ${count}`).join(", "))}
              {devRow("Options", Object.entries(run.flags).filter(([, on]) => on).map(([flag]) => flag).join(", ") || "aucune")}
            </>
          ) : null}
        </List.Section>
      ))}
      {runs.length > 0 ? (
        <List.Section>
          <List.Item
            onPress={() => {
              clearRunReports();
              setCleared(value => value + 1);
            }}
          >
            <Typography variant="action">Effacer l'historique</Typography>
          </List.Item>
        </List.Section>
      ) : null}
    </DevPage>
  );
}
