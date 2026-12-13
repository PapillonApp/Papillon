import { Papicons } from "@getpapillon/papicons";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import React, { useLayoutEffect } from "react";
import { Alert } from "react-native";

import { DevPage, devRow, formatDay, formatWhen, properties, flat, KIND_LABELS } from "@/components/magic-dev/shared";
import { applyOverrideNow, useNodeContext } from "@/database/useMagicIndex";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { runMagicIndex } from "@/utils/magic/index/queue";
import { EntityData, EntryData, LinkData } from "@/utils/magic/index/types";

const isEntry = (node: EntityData | EntryData): node is EntryData => "sourceType" in node;

const titleOf = (node: EntityData | EntryData | undefined, key: string) => {
  if (!node) {
    return key;
  }
  if (isEntry(node)) {
    return node.payload.title || (node.payload.facts as { summary?: string }).summary || node.payload.text?.slice(0, 60) || key;
  }
  return node.kind === "day" || node.kind === "plan" ? formatDay(node.date) : node.title;
};

const CORRECTIONS: { property: string; label: string; values: number[] }[] = [
  { property: "difficulty", label: "Difficulté", values: [1, 2, 3, 4, 5] },
  { property: "importance", label: "Importance", values: [0, 1, 2, 3] },
  { property: "effortMinutes", label: "Temps estimé (min)", values: [10, 20, 30, 45, 60, 90, 120] },
];

export default function MagicNode() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const { key } = useLocalSearchParams<{ key: string }>();
  const context = useNodeContext(key);
  const node = context?.node;
  const navigation = useNavigation();

  useLayoutEffect(() => {
    if (node) {
      const title = titleOf(node, key);
      navigation.setOptions({ headerTitle: title.length > 28 ? `${title.slice(0, 27)}…` : title });
    }
  }, [navigation, node, key]);

  const neighbours = new Map<string, EntityData | EntryData>([
    ...(context?.entries ?? []).map(entry => [entry.nodeKey, entry] as const),
    ...(context?.entities ?? []).map(entity => [entity.nodeKey, entity] as const),
  ]);

  const outgoing = (context?.links ?? []).filter(link => link.fromKey === key);
  const incoming = (context?.links ?? []).filter(link => link.toKey === key);

  const correct = (property: string, label: string, values: number[]) =>
    Alert.alert(label, "La correction prime sur l'IA et sert d'exemple pour les prochaines analyses.", [
      ...values.map(value => ({
        text: String(value),
        onPress: async () => {
          await applyOverrideNow(key, property, value);
          runMagicIndex({ relinkOnly: true });
        },
      })),
      { text: "Annuler", style: "cancel" as const },
    ]);

  const linkItem = (link: LinkData, other: string, arrow: string) => (
    <List.Item key={`${link.fromKey}-${link.toKey}-${link.relation}`} onPress={() => router.push({ pathname: "/(dev)/magic-node", params: { key: other } })}>
      <Typography variant="action" numberOfLines={2}>{`${arrow} ${link.relation} · ${titleOf(neighbours.get(other), other)}`}</Typography>
      <Typography variant="body2" color="textSecondary">
        {[`${link.method} ${Math.round(link.confidence * 100)} %`, link.reason, link.quote ? `« ${link.quote} »` : undefined].filter(Boolean).join(" · ")}
      </Typography>
    </List.Item>
  );

  if (!node) {
    return (
      <DevPage>
        <List.View>
          <Typography variant="body2" color="textSecondary" align="center">
            {context ? `Nœud introuvable : ${key}` : "Chargement…"}
          </Typography>
        </List.View>
      </DevPage>
    );
  }

  return (
    <DevPage>
      <List.Section>
        <List.SectionTitle>
          <Papicons name="Sparkles" color={muted} />
          <List.Label>{KIND_LABELS[isEntry(node) ? node.sourceType : node.kind]}</List.Label>
        </List.SectionTitle>
        <List.Item>
          <Typography variant="title">{titleOf(node, key)}</Typography>
          <Typography variant="body2" color="textSecondary">{key}</Typography>
        </List.Item>
        {isEntry(node) ? flat(
          <>
            {devRow("Catégorie", node.category)}
            {devRow("Priorité", node.priority)}
            {devRow("Importance", node.importance)}
            {devRow("Moteur", `${node.engine} · tentatives ${node.attempts} · v${node.version}`)}
            {devRow("Échéance", node.dueAt ? formatDay(node.dueAt) : undefined)}
            {devRow("Matière", `${node.payload.subject ?? "aucune"} (${node.subjectKey})`)}
            {devRow("Analysé", formatWhen(node.indexedAt))}
          </>
        ) : flat(
          <>
            {devRow("Statut", node.status)}
            {devRow("Date", node.date ? formatDay(node.date) : undefined)}
            {devRow("Matière", node.subjectKey)}
          </>
        )}
      </List.Section>

      {isEntry(node) && node.payload.text ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="Paper" color={muted} />
            <List.Label>Texte source</List.Label>
          </List.SectionTitle>
          <List.Item>
            <Typography variant="body2">{node.payload.text}</Typography>
          </List.Item>
        </List.Section>
      ) : null}

      <List.Section>
        <List.SectionTitle>
          <Papicons name="Sparkles" color={muted} />
          <List.Label>{isEntry(node) ? "Propriétés estimées" : "Propriétés"}</List.Label>
        </List.SectionTitle>
        {properties((isEntry(node) ? node.payload.facts : node.payload) as Record<string, unknown>)}
      </List.Section>

      {isEntry(node) ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="Grid" color={muted} />
            <List.Label>Propriétés calculées</List.Label>
          </List.SectionTitle>
          {properties(node.payload.computed)}
        </List.Section>
      ) : null}

      {isEntry(node) && node.sourceType === "homework" ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="Pen" color={muted} />
            <List.Label>Corriger</List.Label>
          </List.SectionTitle>
          {CORRECTIONS.map(item => (
            <List.Item key={item.property} onPress={() => correct(item.property, item.label, item.values)}>
              <Typography variant="action">{item.label}</Typography>
            </List.Item>
          ))}
        </List.Section>
      ) : null}

      <List.Section>
        <List.SectionTitle>
          <Papicons name="ArrowRightUp" color={muted} />
          <List.Label>{`Liens sortants (${outgoing.length})`}</List.Label>
        </List.SectionTitle>
        {outgoing.map(link => linkItem(link, link.toKey, "→"))}
      </List.Section>

      <List.Section>
        <List.SectionTitle>
          <Papicons name="ArrowLeftDown" color={muted} />
          <List.Label>{`Liens entrants (${incoming.length})`}</List.Label>
        </List.SectionTitle>
        {incoming.map(link => linkItem(link, link.fromKey, "←"))}
      </List.Section>
    </DevPage>
  );
}
