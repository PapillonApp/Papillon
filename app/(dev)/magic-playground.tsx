import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import React, { useState } from "react";

import { Chips, devIntro, DevPage, devRow, formatMs, properties } from "@/components/magic-dev/shared";
import List from "@/ui/new/List";
import TextInput from "@/ui/new/TextInput";
import Typography from "@/ui/new/Typography";
import { earliestDate, SPECS } from "@/utils/magic/index/analyzers";
import { AnalyzerSpec, CallRecord, isModelReady, runBatch } from "@/utils/magic/index/analyzers/shared";
import { subjectKeyOf } from "@/utils/magic/index/subjects";
import { SourceItem, SourceType } from "@/utils/magic/index/types";

const TYPES: SourceType[] = ["homework", "news", "message", "grade", "absence", "punishment", "observation"];

const SAMPLES: Record<SourceType, { subject: string; text: string }> = {
  homework: { subject: "MATHEMATIQUES", text: "Pour le DS de jeudi sur les fonctions affines : refaire les exercices 12 à 15 page 87 et apporter le compas." },
  news: { subject: "", text: "Sortie au musée le 18/12. Merci de signer l'autorisation et de régler 8 € avant le 12 décembre." },
  message: { subject: "", text: "Bonjour, votre enfant n'a pas rendu son DM de physique. Merci de le faire signer et de le rapporter lundi. M. Martin" },
  grade: { subject: "PHYSIQUE-CHIMIE", text: "DS n°3 - Loi d'Ohm et circuits" },
  absence: { subject: "", text: "Rendez-vous chez l'orthodontiste" },
  punishment: { subject: "", text: "Retenue - Travail non fait à plusieurs reprises. À faire signer par les parents." },
  observation: { subject: "ANGLAIS", text: "Oubli de matériel : cahier" },
};

export default function MagicPlayground() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const [type, setType] = useState<SourceType>("homework");
  const [subject, setSubject] = useState(SAMPLES.homework.subject);
  const [text, setText] = useState(SAMPLES.homework.text);
  const [running, setRunning] = useState(false);
  const [modelFacts, setModelFacts] = useState<Record<string, unknown> | undefined>();
  const [ruleFacts, setRuleFacts] = useState<Record<string, unknown> | undefined>();
  const [call, setCall] = useState<CallRecord | undefined>();
  const [failure, setFailure] = useState<string | undefined>();

  const select = (next: SourceType) => {
    setType(next);
    setSubject(SAMPLES[next].subject);
    setText(SAMPLES[next].text);
    setModelFacts(undefined);
    setRuleFacts(undefined);
    setCall(undefined);
    setFailure(undefined);
  };

  const analyze = async () => {
    const item: SourceItem = {
      sourceType: type,
      sourceId: "playground",
      nodeKey: `${type}:playground`,
      subject: subject || undefined,
      subjectKey: subjectKeyOf(subject),
      text,
      date: new Date(),
      contentHash: "playground",
      computed: {},
    };
    const spec = SPECS[type] as AnalyzerSpec<SourceType>;
    setRuleFacts(spec.fallback(item) as Record<string, unknown>);
    setModelFacts(undefined);
    setFailure(undefined);
    if (!isModelReady()) {
      setFailure("Apple Intelligence n'est pas disponible sur cet appareil.");
      return;
    }
    setRunning(true);
    try {
      const result = await runBatch(spec, [item], { examples: [], keepTranscript: true, record: setCall });
      setModelFacts(result.get(item.nodeKey) as Record<string, unknown> | undefined);
    } catch (e) {
      setFailure(String(e));
    } finally {
      setRunning(false);
    }
  };

  const deadline = modelFacts
    ? earliestDate(
      [
        ...((modelFacts.actions as { deadline?: string }[] | undefined) ?? []).map(action => action.deadline),
        ...((modelFacts.events as { date?: string }[] | undefined) ?? []).map(event => event.date),
        modelFacts.deadline as string | undefined,
      ],
      new Date()
    )
    : undefined;

  return (
    <DevPage>
      {devIntro("Colle un texte et compare l'analyse de Foundation Models (citations vérifiées) avec le moteur à règles.")}
      <List.View style={{ gap: 10, marginBottom: 12 }}>
        <Chips values={TYPES} selected={type} onSelect={select} />
        <TextInput color={undefined} placeholder="Matière (optionnel)" value={subject} onChangeText={setSubject} height={44} />
        <TextInput color={undefined} placeholder="Texte à analyser" value={text} onChangeText={setText} multiline height={140} style={{ paddingTop: 12, paddingHorizontal: 16 }} />
      </List.View>

      <List.Section>
        <List.Item onPress={running ? undefined : analyze}>
          <Typography variant="action">{running ? "Analyse en cours…" : "Analyser avec le modèle"}</Typography>
          <Typography variant="body2" color="textSecondary">
            Compare la réponse de Foundation Models (vérifiée) avec le moteur à règles.
          </Typography>
        </List.Item>
        {call ? devRow("Appel", `${formatMs(call.durationMs)} · ${call.promptChars} car. · ${call.ok ? "ok" : call.error}`) : null}
        {deadline ? devRow("Échéance comprise", new Date(deadline).toLocaleDateString("fr-FR")) : null}
        {failure ? devRow("Erreur", failure) : null}
      </List.Section>

      {modelFacts ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="Sparkles" color={muted} />
            <List.Label>Modèle (après vérification des citations)</List.Label>
          </List.SectionTitle>
          {properties(modelFacts)}
        </List.Section>
      ) : null}

      {ruleFacts ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="Gears" color={muted} />
            <List.Label>Moteur à règles</List.Label>
          </List.SectionTitle>
          {properties(ruleFacts)}
        </List.Section>
      ) : null}

      {call?.response ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="Code" color={muted} />
            <List.Label>Réponse brute</List.Label>
          </List.SectionTitle>
          <List.Item>
            <Typography variant="body2" color="textSecondary">{call.response}</Typography>
          </List.Item>
        </List.Section>
      ) : null}
    </DevPage>
  );
}
