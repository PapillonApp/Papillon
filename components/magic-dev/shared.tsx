import { useTheme } from "expo-router/react-navigation";
import React from "react";
import { View } from "react-native";

import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";

export const KIND_LABELS: Record<string, string> = {
  homework: "Devoirs",
  grade: "Notes",
  news: "Actus",
  message: "Messages",
  absence: "Absences",
  punishment: "Sanctions",
  observation: "Observations",
  subject: "Matières",
  evaluation: "Évaluations",
  topic: "Notions",
  teacher: "Profs",
  day: "Jours",
  plan: "Plan",
  student: "Élève",
};

export const PHASE_LABELS: Record<string, string> = {
  idle: "Au repos",
  collecting: "Collecte des données",
  analyzing: "Analyse",
  linking: "Création des liens",
  done: "Terminé",
  error: "Erreur",
};

export const OUTCOME_LABELS: Record<string, string> = {
  done: "Terminée",
  cancelled: "Interrompue",
  error: "En erreur",
};

export const INTELLIGENCE_LABELS: Record<string, string> = {
  available: "Disponible",
  deviceNotEligible: "Appareil non compatible",
  appleIntelligenceNotEnabled: "Désactivée dans Réglages",
  modelNotReady: "Modèle en téléchargement",
  unknown: "État inconnu",
  unsupported: "Non supportée",
};

export const formatMs = (ms?: number) =>
  ms === undefined ? "aucune" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

export const formatWhen = (date?: number) =>
  date === undefined
    ? "jamais"
    : new Date(date).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const formatDay = (date?: number) =>
  date === undefined ? "aucune" : new Date(date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export const shortValue = (value: unknown): string => {
  if (value === undefined || value === null) {
    return "vide";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
  if (typeof value === "boolean") {
    return value ? "oui" : "non";
  }
  if (typeof value === "string") {
    return value || "vide";
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "[]";
    }
    if (value.every(item => typeof item !== "object")) {
      return value.join(", ");
    }
    return `${value.length} × ${JSON.stringify(value[0]).slice(0, 80)}…`;
  }
  return JSON.stringify(value).replace(/"/g, "").slice(0, 160);
};

export const devRow = (label: string, value?: unknown, onPress?: () => void, key: string = label) => {
  const text = shortValue(value);
  const long = text.length > 22;
  return (
    <List.Item key={key} id={key} onPress={onPress}>
      <Typography variant="action">{label}</Typography>
      {long ? (
        <Typography variant="body2" color="textSecondary">
          {text}
        </Typography>
      ) : null}
      {!long ? (
        <List.Trailing>
          <Typography variant="body1" color="textSecondary">
            {text}
          </Typography>
        </List.Trailing>
      ) : null}
    </List.Item>
  );
};

export const properties = (data: Record<string, unknown>, prefix = "") =>
  Object.entries(data).map(([key, value]) =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? (
      <List.Item key={`${prefix}${key}`} id={`${prefix}${key}`}>
        <Typography variant="action">{key}</Typography>
        <Typography variant="body2" color="textSecondary">
          {Object.entries(value as Record<string, unknown>)
            .map(([inner, innerValue]) => `${inner} : ${shortValue(innerValue)}`)
            .join("\n")}
        </Typography>
      </List.Item>
    ) : (
      devRow(key, value, undefined, `${prefix}${key}`)
    )
  );

export const Bar = ({ value, max, color }: { value: number; max: number; color?: string }) => {
  const { colors } = useTheme();
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: String(colors.text) + "14", overflow: "hidden", marginTop: 6 }}>
      <View style={{ width: `${ratio * 100}%`, height: 6, borderRadius: 3, backgroundColor: color ?? String(colors.primary) }} />
    </View>
  );
};

export const Chips = <T extends string>({
  values,
  selected,
  onSelect,
  labels,
}: {
  values: T[];
  selected: T;
  onSelect: (value: T) => void;
  labels?: Partial<Record<T, string>>;
}) => {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {values.map(value => (
        <Typography
          key={value}
          variant="body2"
          onPress={() => onSelect(value)}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 10,
            overflow: "hidden",
            backgroundColor: value === selected ? String(colors.primary) : String(colors.text) + "12",
            color: value === selected ? "#FFFFFF" : String(colors.text),
          }}
        >
          {labels?.[value] ?? value}
        </Typography>
      ))}
    </View>
  );
};

export const DevPage = ({ children }: { children: React.ReactNode }) => {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: (colors as typeof colors & { overground: string }).overground }}>
      <List
        safeHorizontalPadding={undefined}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="always"
        contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
      >
        {children}
      </List>
    </View>
  );
};

export const flat = (node: React.ReactElement<{ children?: React.ReactNode }>) => React.Children.toArray(node.props.children);

export const devIntro = (text: string) => (
  <List.View key="intro" id="intro" style={{ paddingHorizontal: 4, paddingBottom: 12 }}>
    <Typography variant="body2" color="textSecondary">
      {text}
    </Typography>
  </List.View>
);
