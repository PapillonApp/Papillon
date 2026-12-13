import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import { t } from "i18next";
import React, { useMemo } from "react";
import { View } from "react-native";

import { Bar, devRow } from "@/components/magic-dev/shared";
import { collectCount, remainingText, statusTitle } from "@/components/magic/status";
import { useMagicStatus } from "@/components/magic/useMagicStatus";
import { useMagicIndexStore } from "@/stores/magicIndex";
import Icon from "@/ui/components/Icon";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { ORDER } from "@/utils/magic/index/diff";
import { runMagicIndex } from "@/utils/magic/index/queue";
import { getRunReports } from "@/utils/magic/index/telemetry";

const when = (date?: number) =>
  date === undefined
    ? ""
    : new Date(date).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const duration = (ms: number) => {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const paragraph = (key: string, text: string) => (
  <List.Item key={key} id={key}>
    <Typography variant="body2" color="textSecondary">
      {text}
    </Typography>
  </List.Item>
);

export default function MagicStatusScreen() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const { phase, working, progress, collect } = useMagicStatus();
  const store = useMagicIndexStore();
  const runs = useMemo(() => getRunReports().slice(0, 5), [store.revision]);
  const remaining = remainingText(phase, progress);
  const types = ORDER.filter(type => store.progress[type].total > 0);

  return (
    <View style={{ flex: 1, backgroundColor: (colors as typeof colors & { overground: string }).overground }}>
      <List
        safeHorizontalPadding={undefined}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
      >
        <List.Section id="now">
          <List.SectionTitle>
            <Papicons name="Sparkles" color={muted} />
            <List.Label>{t("Magic_Status_Now")}</List.Label>
          </List.SectionTitle>
          <List.Item id="step">
            <Typography variant="action">{statusTitle(phase, progress, collect)}</Typography>
            {phase === "collecting" && collect ? (
              <Typography variant="body2" color="textSecondary">
                {collectCount(collect)}
              </Typography>
            ) : null}
            {working ? <Bar value={progress.ratio} max={1} /> : null}
            {phase === "error" && store.error ? (
              <Typography variant="body2" color="textSecondary">
                {store.error}
              </Typography>
            ) : null}
          </List.Item>
          {working && progress.total > 0 ? devRow(t("Magic_Status_Progress"), t("Magic_Status_Count", { done: progress.done, total: progress.total })) : null}
          {remaining ? devRow(t("Magic_Status_Remaining"), remaining) : null}
          {store.startedAt ? devRow(t("Magic_Status_Started"), when(store.startedAt)) : null}
          {!working ? (
            <List.Item id="restart" onPress={() => runMagicIndex({ refresh: "light", reason: "manual" })}>
              <List.Leading>
                <Icon>
                  <Papicons name="Play" />
                </Icon>
              </List.Leading>
              <Typography variant="action">{t("Magic_Status_Restart")}</Typography>
            </List.Item>
          ) : null}
        </List.Section>

        {types.length > 0 ? (
          <List.Section id="types">
            <List.SectionTitle>
              <Papicons name="Grid" color={muted} />
              <List.Label>{t("Magic_Status_ByType")}</List.Label>
            </List.SectionTitle>
            {types.map(type => (
              <List.Item key={type} id={type}>
                <Typography variant="action">{capitalize(t(`Magic_Status_Type_${type}`))}</Typography>
                <Typography variant="body2" color="textSecondary">
                  {t("Magic_Status_Count", { done: store.progress[type].done, total: store.progress[type].total })}
                </Typography>
                <Bar value={store.progress[type].done} max={store.progress[type].total} />
              </List.Item>
            ))}
          </List.Section>
        ) : null}

        <List.Section id="why">
          <List.SectionTitle>
            <Papicons name="Search" color={muted} />
            <List.Label>{t("Magic_Status_Why")}</List.Label>
          </List.SectionTitle>
          {store.startedAt ? devRow(t("Magic_Status_Reason"), t(`Magic_Status_Reason_${store.reason}`)) : null}
          {paragraph("why-description", t("Magic_Status_Why_Description"))}
        </List.Section>

        <List.Section id="how">
          <List.SectionTitle>
            <Papicons name="Gears" color={muted} />
            <List.Label>{t("Magic_Status_How")}</List.Label>
          </List.SectionTitle>
          {devRow(t("Magic_Status_Engine"), t(`Magic_Status_Engine_${store.engine}`))}
          {store.engine === "rules" ? paragraph("rules", t("Magic_Status_Engine_Rules_Description")) : null}
          {paragraph("privacy", t("Magic_Status_Privacy"))}
          {paragraph("pause", t("Magic_Status_Pause_Description"))}
        </List.Section>

        <List.Section id="history">
          <List.SectionTitle>
            <Papicons name="Clock" color={muted} />
            <List.Label>{t("Magic_Status_History")}</List.Label>
          </List.SectionTitle>
          {runs.length === 0 ? paragraph("empty", t("Magic_Status_History_Empty")) : null}
          {runs.map(run => (
            <List.Item key={run.id} id={run.id}>
              <Typography variant="action">{capitalize(when(run.startedAt))}</Typography>
              <Typography variant="body2" color="textSecondary">
                {[
                  t(`Magic_Status_Outcome_${run.outcome}`),
                  run.reason ? t(`Magic_Status_Reason_${run.reason}`) : undefined,
                  run.durationMs !== undefined ? duration(run.durationMs) : undefined,
                  run.backfill?.length
                    ? t("Magic_Status_Fetched", { ok: run.backfill.filter(item => item.ok).length, total: run.backfill.length })
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
            </List.Item>
          ))}
        </List.Section>
      </List>
    </View>
  );
}
