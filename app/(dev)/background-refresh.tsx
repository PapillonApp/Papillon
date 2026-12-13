import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Switch, View } from "react-native";

import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { clearRefreshHistory, getRefreshHistory, RefreshOutcome, RefreshRecord, subscribeRefreshHistory } from "@/utils/background/history";
import {
  backgroundRefreshSupported,
  NativeRefreshStatus,
  nativeSwitchAvailable,
  performBackgroundRefresh,
  readNativeRefreshStatus,
} from "@/utils/background/useBackgroundRefresh";
import { confirmDestructive, formatDate, useDevAction } from "@/utils/devmode/actions";
import { setExperimentEnabled, useExperiment } from "@/utils/devmode/experiments";
import { generateId } from "@/utils/generateId";

const MANUAL_BUDGET_MS = 30_000;

const OUTCOMES: Record<RefreshOutcome, string> = {
  done: "Terminé",
  stopped: "Arrêté faute de temps",
  failed: "Échoué",
  skipped: "Ignoré",
  disabled: "Ignoré, fonction éteinte",
  expired: "Interrompu par iOS",
  running: "En cours",
};

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`;

const when = (value?: string | number | null) => (value ? formatDate(new Date(value).getTime()) : "jamais");

const stepsText = (record: RefreshRecord) =>
  record.steps.map(step => `${step.name} : ${step.ok ? "ok" : "échec"} en ${seconds(step.ms)}${step.error ? ` (${step.error})` : ""}`).join("\n");

export default function BackgroundRefreshScreen() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const enabled = useExperiment("backgroundRefresh");
  const history = useSyncExternalStore(subscribeRefreshHistory, getRefreshHistory);
  const [status, setStatus] = useState<NativeRefreshStatus | undefined>();
  const { running, run } = useDevAction();

  const loadStatus = useCallback(() => {
    readNativeRefreshStatus()
      .then(setStatus)
      .catch(() => setStatus(undefined));
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadStatus, 600);
    return () => clearTimeout(timer);
  }, [enabled, loadStatus]);

  const runNow = () =>
    run("now", async () => {
      const deadline = Date.now() + MANUAL_BUDGET_MS;
      await performBackgroundRefresh(generateId(String(Date.now())), "manual", deadline, () => Date.now() >= deadline);
      loadStatus();
    });

  const clear = () => confirmDestructive("Vider l'historique", "Les rafraîchissements enregistrés sont supprimés.", "Vider", clearRefreshHistory);

  return (
    <View style={{ flex: 1, backgroundColor: (colors as typeof colors & { overground: string }).overground }}>
      <List safeHorizontalPadding={undefined} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="always" contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
        <List.Section id="switch">
          <List.SectionTitle>
            <Papicons name="Butterfly" color={muted} />
            <List.Label>Fonction en test</List.Label>
          </List.SectionTitle>
          <List.Item id="enabled">
            <Typography variant="action">Activer sur cet appareil</Typography>
            <Typography variant="body2" color="textSecondary">
              Éteint par défaut. Allumé, iOS réveille Papillon avant le premier cours pour mettre à jour l'emploi du temps, les notes et les actualités.
            </Typography>
            <List.Trailing>
              <Switch value={enabled} disabled={!backgroundRefreshSupported} onValueChange={value => setExperimentEnabled("backgroundRefresh", value)} />
            </List.Trailing>
          </List.Item>
          {!backgroundRefreshSupported ? (
            <List.Item id="unsupported">
              <Typography variant="body2" color="textSecondary">
                La version de PapillonKit installée ne gère pas la tâche de fond : il faut PapillonKit 1.3.0.
              </Typography>
            </List.Item>
          ) : null}
          {backgroundRefreshSupported && !nativeSwitchAvailable() ? (
            <List.Item id="no-native-switch">
              <Typography variant="body2" color="textSecondary">
                Cette version de PapillonKit n'a pas d'interrupteur natif : iOS peut encore réveiller Papillon, qui répond alors tout de suite sans rien télécharger.
              </Typography>
            </List.Item>
          ) : null}
        </List.Section>

        <List.Section id="how">
          <List.SectionTitle>
            <Papicons name="Clock" color={muted} />
            <List.Label>Comment ça marche</List.Label>
          </List.SectionTitle>
          <List.Item id="explain">
            <Typography variant="body2" color="textSecondary">
              PapillonKit demande à iOS un réveil après la fin des cours et avant le premier cours du lendemain. iOS choisit le moment exact selon la batterie, le réseau et l'usage. Papillon dispose alors d'environ 30 secondes : connexion, emploi du temps d'aujourd'hui et de demain, notes de la période, actualités. Il s'arrête 10 secondes avant la limite pour ne jamais laisser une connexion Pronote à moitié ouverte.
            </Typography>
          </List.Item>
          {status ? (
            <>
              <List.Item id="next">
                <Typography variant="action">Prochain réveil demandé</Typography>
                <List.Trailing>
                  <Typography variant="body2" color="textSecondary">
                    {status.nextDate ? when(status.nextDate) : "aucun"}
                  </Typography>
                </List.Trailing>
              </List.Item>
              <List.Item id="last">
                <Typography variant="action">Dernier réveil par iOS</Typography>
                <Typography variant="body2" color="textSecondary">
                  {status.lastStartedAt
                    ? `${when(status.lastStartedAt)}${status.lastEndReason ? ` · ${status.lastEndReason}` : ""}`
                    : "jamais"}
                </Typography>
              </List.Item>
            </>
          ) : null}
        </List.Section>

        <List.Section id="actions">
          <List.SectionTitle>
            <Papicons name="Play" color={muted} />
            <List.Label>Actions</List.Label>
          </List.SectionTitle>
          <List.Item id="now" onPress={runNow}>
            <Typography variant="action">Rafraîchir maintenant</Typography>
            <Typography variant="body2" color="textSecondary">
              Fait exactement ce que fait le réveil iOS, avec la même limite de 30 secondes.
            </Typography>
            {running === "now" ? (
              <List.Trailing>
                <ActivityIndicator />
              </List.Trailing>
            ) : null}
          </List.Item>
          {history.length > 0 ? (
            <List.Item id="clear" onPress={clear}>
              <Typography variant="action">Vider l'historique</Typography>
            </List.Item>
          ) : null}
        </List.Section>

        <List.Section id="history">
          <List.SectionTitle>
            <Papicons name="Archive" color={muted} />
            <List.Label>Historique</List.Label>
          </List.SectionTitle>
          {history.length === 0 ? (
            <List.Item id="empty">
              <Typography variant="body2" color="textSecondary">
                Aucun rafraîchissement enregistré.
              </Typography>
            </List.Item>
          ) : null}
          {history.map(record => (
            <List.Item key={record.id} id={record.id}>
              <Typography variant="action">
                {`${OUTCOMES[record.outcome]} · ${record.trigger === "ios" ? "réveil iOS" : "à la main"}`}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {[
                  formatDate(record.startedAt),
                  record.finishedAt ? `en ${seconds(record.finishedAt - record.startedAt)}` : undefined,
                  `limite à ${seconds(Math.max(0, record.deadline - record.startedAt))}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
              {record.detail ? (
                <Typography variant="body2" color="textSecondary">
                  {record.detail}
                </Typography>
              ) : null}
              {record.steps.length > 0 ? (
                <Typography variant="caption" color="textSecondary">
                  {stepsText(record)}
                </Typography>
              ) : null}
            </List.Item>
          ))}
        </List.Section>
      </List>
    </View>
  );
}
