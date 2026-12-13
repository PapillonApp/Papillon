import { Canvas, Circle, Group, matchFont, Path, Skia, Text as SkiaText } from "@shopify/react-native-skia";
import { router } from "expo-router";
import { useHeaderHeight, useTheme } from "expo-router/react-navigation";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutChangeEvent, Platform, Pressable, ScrollView, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KIND_LABELS } from "@/components/magic-dev/shared";
import { readEntities, readEntries, readLinks } from "@/database/useMagicIndex";
import { useMagicIndexStore } from "@/stores/magicIndex";
import ActivityIndicator from "@/ui/components/ActivityIndicator";
import Button from "@/ui/new/Button";
import Typography from "@/ui/new/Typography";
import { warn } from "@/utils/logger/logger";
import { bounds, fitTransform, ForceLayout, Point } from "@/utils/magic/index/layout";
import { EntityData, EntryData, LinkData } from "@/utils/magic/index/types";

const KIND_COLORS: Record<string, string> = {
  subject: "#7B5CFF",
  evaluation: "#E34BC1",
  teacher: "#8B5E3C",
  topic: "#8E959E",
  homework: "#2E7DF7",
  grade: "#29947A",
  news: "#F08A00",
  message: "#0FA3B1",
  absence: "#C50017",
  punishment: "#C50017",
  observation: "#E8862A",
  day: "#B0B5BB",
  plan: "#B0B5BB",
  student: "#B0B5BB",
};

const KIND_ORDER = [
  "subject",
  "evaluation",
  "teacher",
  "topic",
  "homework",
  "grade",
  "news",
  "message",
  "absence",
  "punishment",
  "observation",
];
const MAJOR_KINDS = new Set(["subject", "teacher", "evaluation"]);
const DEFAULT_HIDDEN = new Set(["day", "plan", "student"]);
const MIN_SCALE = 0.15;
const MAX_SCALE = 8;

type GraphNode = {
  key: string;
  kind: string;
  label: string;
  subtitle: string;
  color: string;
  radius: number;
  anchor?: string;
};

const STATUS_LABELS: Record<string, string> = {
  ok: "",
  watch: "à surveiller",
  upcoming: "à venir",
  graded: "notée",
  past: "passée",
  weak: "point faible",
  strong: "point fort",
  neutral: "",
  unknown: "",
  busy: "chargé",
  normal: "",
  light: "léger",
  planned: "",
  overload: "surchargé",
  free: "",
};

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

const entryLabel = (entry: EntryData) =>
  entry.payload.title || (entry.payload.facts as { summary?: string }).summary || entry.payload.text || entry.nodeKey;

function buildNodes(entries: EntryData[], entities: EntityData[], links: LinkData[]) {
  const subjects = new Map(
    entities.filter(entity => entity.kind === "subject").map(entity => [entity.subjectKey, entity.title])
  );
  const degree = new Map<string, number>();
  for (const link of links) {
    degree.set(link.fromKey, (degree.get(link.fromKey) ?? 0) + 1);
    degree.set(link.toKey, (degree.get(link.toKey) ?? 0) + 1);
  }
  const anchorOf = (subjectKey: string) => (subjects.has(subjectKey) ? `subject:${subjectKey}` : undefined);
  const size = (key: string, base: number) => base + Math.min(6, Math.sqrt(degree.get(key) ?? 0));

  const nodes: GraphNode[] = [
    ...entities.map(entity => {
      const subject = subjects.get(entity.subjectKey) ?? entity.subjectKey;
      const label =
        entity.kind === "evaluation"
          ? `${entity.title.toUpperCase()} ${subject}${entity.date ? ` ${new Date(entity.date).toLocaleDateString("fr-FR", { day: "numeric", month: "numeric" })}` : ""}`
          : entity.kind === "day" || entity.kind === "plan"
            ? new Date(entity.date ?? 0).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })
            : entity.title;
      return {
        key: entity.nodeKey,
        kind: entity.kind,
        label,
        subtitle: [KIND_LABELS[entity.kind], STATUS_LABELS[entity.status] ?? entity.status].filter(Boolean).join(" · "),
        color: KIND_COLORS[entity.kind] ?? "#8E959E",
        radius: size(entity.nodeKey, entity.kind === "subject" ? 12 : entity.kind === "topic" ? 3 : 6),
        anchor: entity.kind === "subject" ? undefined : anchorOf(entity.subjectKey),
      };
    }),
    ...entries.map(entry => ({
      key: entry.nodeKey,
      kind: entry.sourceType,
      label: entryLabel(entry),
      subtitle: [KIND_LABELS[entry.sourceType], entry.payload.subject, `priorité ${entry.priority}`]
        .filter(Boolean)
        .join(" · "),
      color: KIND_COLORS[entry.sourceType] ?? "#8E959E",
      radius: size(entry.nodeKey, 3 + entry.priority / 30),
      anchor: anchorOf(entry.subjectKey),
    })),
  ];
  return nodes;
}

export default function MagicGraph() {
  const { colors, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const revision = useMagicIndexStore(state => state.revision);
  const [data, setData] = useState<{ entries: EntryData[]; entities: EntityData[]; links: LinkData[] }>();
  const [hidden, setHidden] = useState<Set<string>>(DEFAULT_HIDDEN);
  const [positions, setPositions] = useState<Map<string, Point>>();
  const [progress, setProgress] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [selected, setSelected] = useState<string>();

  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([readEntries(), readEntities(), readLinks()])
      .then(([entries, entities, links]) => !cancelled && setData({ entries, entities, links }))
      .catch(e => warn(String(e)));
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const allNodes = useMemo(() => (data ? buildNodes(data.entries, data.entities, data.links) : []), [data]);
  const nodes = useMemo(() => allNodes.filter(node => !hidden.has(node.kind)), [allNodes, hidden]);
  const nodeKeys = useMemo(() => new Set(nodes.map(node => node.key)), [nodes]);
  const nodeByKey = useMemo(() => new Map(nodes.map(node => [node.key, node])), [nodes]);
  const edges = useMemo(
    () => (data?.links ?? []).filter(link => nodeKeys.has(link.fromKey) && nodeKeys.has(link.toKey)),
    [data, nodeKeys]
  );

  const kinds = useMemo(() => {
    const present = new Set(allNodes.map(node => node.kind));
    return [...KIND_ORDER, ...DEFAULT_HIDDEN].filter(kind => present.has(kind));
  }, [allNodes]);

  useEffect(() => {
    if (nodes.length === 0) {
      setPositions(new Map());
      return;
    }
    setPositions(undefined);
    setProgress(0);
    const layout = new ForceLayout(
      nodes.map(node => ({
        id: node.key,
        anchor: node.anchor && nodeKeys.has(node.anchor) ? node.anchor : undefined,
        mass: node.kind === "subject" ? 3 : MAJOR_KINDS.has(node.kind) ? 1.6 : 1,
      })),
      edges.map(edge => ({ from: edge.fromKey, to: edge.toKey, weight: edge.relation === "about_subject" ? 0.6 : 1 })),
      nodes.length > 250 ? 160 : 240
    );
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      layout.step(nodes.length > 250 ? 4 : 12);
      setProgress(layout.progress);
      if (layout.done) {
        setPositions(layout.result());
      } else {
        timer = setTimeout(tick, 0);
      }
    };
    timer = setTimeout(tick, 16);
    return () => clearTimeout(timer);
  }, [nodes, edges, nodeKeys]);

  const fit = useCallback(
    (animated: boolean) => {
      if (!positions || positions.size === 0 || size.width === 0) {
        return;
      }
      const target = fitTransform(bounds(positions.values()), size.width, size.height - headerHeight - 100, 32);
      const set = (value: { value: number }, next: number) => {
        value.value = animated ? withTiming(next, { duration: 350 }) : next;
      };
      set(scale, target.scale);
      set(tx, target.x);
      set(ty, target.y + headerHeight + 80);
    },
    [positions, size, scale, tx, ty, headerHeight]
  );

  useEffect(() => fit(false), [fit]);

  const neighbours = useMemo(() => {
    if (!selected) {
      return undefined;
    }
    const set = new Set([selected]);
    for (const edge of edges) {
      if (edge.fromKey === selected) {
        set.add(edge.toKey);
      }
      if (edge.toKey === selected) {
        set.add(edge.fromKey);
      }
    }
    return set;
  }, [selected, edges]);

  const paths = useMemo(() => {
    const base = Skia.Path.Make();
    const highlight = Skia.Path.Make();
    if (positions) {
      for (const edge of edges) {
        const a = positions.get(edge.fromKey);
        const b = positions.get(edge.toKey);
        if (!a || !b) {
          continue;
        }
        const target = selected && (edge.fromKey === selected || edge.toKey === selected) ? highlight : base;
        target.moveTo(a.x, a.y);
        target.lineTo(b.x, b.y);
      }
    }
    return { base, highlight };
  }, [positions, edges, selected]);

  const font = useMemo(
    () =>
      matchFont({
        fontFamily: Platform.select({ ios: "Helvetica", default: "sans-serif" }),
        fontSize: 11,
        fontWeight: "600",
      }),
    []
  );
  const smallFont = useMemo(
    () => matchFont({ fontFamily: Platform.select({ ios: "Helvetica", default: "sans-serif" }), fontSize: 7 }),
    []
  );

  const labels = useMemo(
    () =>
      nodes.map(node => {
        const major = MAJOR_KINDS.has(node.kind);
        const text = shorten(node.label, major ? 28 : 34);
        const width = (major ? font : smallFont).measureText(text).width;
        return { key: node.key, text, width, major };
      }),
    [nodes, font, smallFont]
  );

  const transform = useDerivedValue(() => [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }]);
  const strokeWidth = useDerivedValue(() => 1 / scale.value);
  const highlightWidth = useDerivedValue(() => 2.5 / scale.value);
  const minorOpacity = useDerivedValue(() => Math.min(1, Math.max(0, (scale.value - 1.4) / 0.8)));

  const pick = useCallback(
    (x: number, y: number, currentScale: number) => {
      if (!positions) {
        return;
      }
      let best: string | undefined;
      let bestDistance = Infinity;
      for (const node of nodes) {
        const p = positions.get(node.key);
        if (!p) {
          continue;
        }
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < node.radius + 14 / currentScale && d < bestDistance) {
          best = node.key;
          bestDistance = d;
        }
      }
      setSelected(best);
    },
    [positions, nodes]
  );

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch().onChange(e => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale.value * e.scaleChange));
      const ratio = next / scale.value;
      tx.value = e.focalX - (e.focalX - tx.value) * ratio;
      ty.value = e.focalY - (e.focalY - ty.value) * ratio;
      scale.value = next;
    });
    const pan = Gesture.Pan()
      .averageTouches(true)
      .onChange(e => {
        tx.value += e.changeX;
        ty.value += e.changeY;
      });
    const tap = Gesture.Tap()
      .maxDistance(8)
      .onEnd(e => {
        runOnJS(pick)((e.x - tx.value) / scale.value, (e.y - ty.value) / scale.value, scale.value);
      });
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        runOnJS(fit)(true);
      });
    return Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, tap));
  }, [scale, tx, ty, pick, fit]);

  const toggle = (kind: string) =>
    setHidden(previous => {
      const next = new Set(previous);
      if (next.has(kind)) {
        next.delete(kind);
      } else {
        next.add(kind);
      }
      return next;
    });

  const selectedNode = selected ? nodeByKey.get(selected) : undefined;
  const selectedLinks = selected
    ? edges.filter(edge => edge.fromKey === selected || edge.toKey === selected).length
    : 0;
  const background = (colors as typeof colors & { overground: string }).overground;
  const edgeColor = dark ? "#FFFFFF33" : "#00000026";

  return (
    <View
      style={{ flex: 1, backgroundColor: background }}
      onLayout={(e: LayoutChangeEvent) => setSize(e.nativeEvent.layout)}
    >
      <GestureDetector gesture={gesture}>
        <Canvas style={{ flex: 1 }}>
          {positions ? (
            <Group transform={transform}>
              <Path path={paths.base} style="stroke" strokeWidth={strokeWidth} color={edgeColor} />
              <Path path={paths.highlight} style="stroke" strokeWidth={highlightWidth} color={String(colors.primary)} />
              {nodes.map(node => {
                const p = positions.get(node.key);
                return p ? (
                  <Circle
                    key={node.key}
                    cx={p.x}
                    cy={p.y}
                    r={node.radius}
                    color={node.color}
                    opacity={neighbours && !neighbours.has(node.key) ? 0.15 : 1}
                  />
                ) : null;
              })}
              <Group>
                {labels.map(label => {
                  const p = positions.get(label.key);
                  const node = nodeByKey.get(label.key);
                  return p && label.major && node ? (
                    <SkiaText
                      key={label.key}
                      x={p.x - label.width / 2}
                      y={p.y + node.radius + 12}
                      text={label.text}
                      font={font}
                      color={String(colors.text)}
                      opacity={neighbours && !neighbours.has(label.key) ? 0.2 : 1}
                    />
                  ) : null;
                })}
              </Group>
              <Group opacity={minorOpacity}>
                {labels.map(label => {
                  const p = positions.get(label.key);
                  const node = nodeByKey.get(label.key);
                  return p && !label.major && node ? (
                    <SkiaText
                      key={label.key}
                      x={p.x - label.width / 2}
                      y={p.y + node.radius + 8}
                      text={label.text}
                      font={smallFont}
                      color={String(colors.text)}
                      opacity={neighbours && !neighbours.has(label.key) ? 0.2 : 0.85}
                    />
                  ) : null;
                })}
              </Group>
            </Group>
          ) : null}
        </Canvas>
      </GestureDetector>

      <View
        style={{ position: "absolute", top: headerHeight, left: 0, right: 0, paddingTop: 12, gap: 8 }}
        pointerEvents="box-none"
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}
        >
          {kinds.map(kind => {
            const active = !hidden.has(kind);
            return (
              <Pressable
                key={kind}
                onPress={() => toggle(kind)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 12,
                  backgroundColor: active ? String(colors.card) : "transparent",
                  borderWidth: 1,
                  borderColor: active ? "transparent" : String(colors.text) + "22",
                }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: KIND_COLORS[kind],
                    opacity: active ? 1 : 0.3,
                  }}
                />
                <Typography variant="body2" color={active ? "textPrimary" : "textSecondary"}>
                  {KIND_LABELS[kind] ?? kind}
                </Typography>
              </Pressable>
            );
          })}
        </ScrollView>
        <Typography variant="caption" color="textSecondary" style={{ paddingHorizontal: 20 }}>
          {`${nodes.length} nœuds · ${edges.length} liens · pince pour zoomer, double tap pour recentrer`}
        </Typography>
      </View>

      {!positions && nodes.length > 0 ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
          pointerEvents="none"
        >
          <ActivityIndicator size={28} />
          <Typography
            variant="body2"
            color="textSecondary"
          >{`Placement des nœuds… ${Math.round(progress * 100)} %`}</Typography>
        </View>
      ) : null}

      {data && allNodes.length === 0 ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            alignItems: "center",
            justifyContent: "center",
            padding: 32,
          }}
          pointerEvents="none"
        >
          <Typography variant="body1" color="textSecondary" align="center">
            L'index est vide : lance une analyse depuis Papillon Magic+.
          </Typography>
        </View>
      ) : null}

      {selectedNode ? (
        <View
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: insets.bottom + 16,
            padding: 16,
            gap: 12,
            borderRadius: 24,
            borderCurve: "continuous",
            backgroundColor: String(colors.card),
            shadowColor: "#000000",
            shadowOpacity: 0.12,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: selectedNode.color }} />
            <View style={{ flex: 1 }}>
              <Typography variant="title" numberOfLines={2}>
                {selectedNode.label}
              </Typography>
              <Typography variant="body2" color="textSecondary" numberOfLines={1}>
                {`${selectedNode.subtitle} · ${selectedLinks} lien${selectedLinks > 1 ? "s" : ""}`}
              </Typography>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button label="Fermer" variant="secondary" height={44} onPress={() => setSelected(undefined)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Ouvrir la fiche"
                height={44}
                onPress={() => router.push({ pathname: "/(dev)/magic-node", params: { key: selectedNode.key } })}
              />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
