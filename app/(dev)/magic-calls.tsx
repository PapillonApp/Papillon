import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import React, { useMemo, useState } from "react";

import { devIntro, DevPage, formatMs, formatWhen } from "@/components/magic-dev/shared";
import { useMagicIndexStore } from "@/stores/magicIndex";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { clearModelCalls, getMagicFlags, getModelCalls } from "@/utils/magic/index/telemetry";

export default function MagicCalls() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const revision = useMagicIndexStore(state => state.revision);
  const [cleared, setCleared] = useState(0);
  const calls = useMemo(() => getModelCalls(), [revision, cleared]);
  const [open, setOpen] = useState<number | undefined>();
  const recording = getMagicFlags().recordPrompts;

  const total = calls.reduce((sum, call) => sum + call.durationMs, 0);

  return (
    <DevPage>
      {devIntro("Chaque appel à Foundation Models pendant les analyses : nombre d'éléments, taille du prompt, durée et réponse.")}
      <List.Section>
        <List.SectionTitle>
          <Papicons name="TextBubble" color={muted} />
          <List.Label>{`${calls.length} appels · ${formatMs(total)} au total`}</List.Label>
        </List.SectionTitle>
        {!recording ? (
          <List.Item>
            <Typography variant="body2" color="textSecondary">
              Active « Enregistrer les prompts » dans les options pour voir le texte envoyé et la réponse.
            </Typography>
          </List.Item>
        ) : null}
        {calls.map((call, index) => (
          <List.Item key={`${call.at}-${index}`} id={`${call.at}-${index}`} onPress={() => setOpen(open === index ? undefined : index)}>
            <Typography variant="action" style={call.ok ? undefined : { color: "#C50017" }}>
              {`${call.kind} · ${call.items} élément(s) · ${formatMs(call.durationMs)}`}
            </Typography>
            <Typography variant="body2" color="textSecondary" numberOfLines={open === index ? undefined : 2}>
              {[
                formatWhen(call.at),
                `${call.promptChars} car.`,
                call.ok ? `${call.returned ?? 0} réponse(s)` : call.error,
                open === index && call.prompt ? `\nPrompt :\n${call.prompt}` : undefined,
                open === index && call.response ? `\nRéponse :\n${call.response}` : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
          </List.Item>
        ))}
        {calls.length > 0 ? (
          <List.Item
            onPress={() => {
              clearModelCalls();
              setCleared(value => value + 1);
            }}
          >
            <Typography variant="action">Vider le journal</Typography>
          </List.Item>
        ) : null}
      </List.Section>
    </DevPage>
  );
}
