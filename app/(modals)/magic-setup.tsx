import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ThemeProvider, useTheme } from "expo-router/react-navigation";
import { t } from "i18next";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MetalShaderLabel, metalShadersAreSupported,MetalShaderView } from "@/modules/papillon-shader";
import { useAccountStore } from "@/stores/account";
import { MagicIndexPhase, useMagicIndexStore } from "@/stores/magicIndex";
import { DEFAULT_MATERIAL_YOU_ENABLED, useSettingsStore } from "@/stores/settings";
import Typography from "@/ui/components/Typography";
import Button from "@/ui/new/Button";
import { MAGIC_AURORA_SHADER } from "@/ui/shaders/magicAurora";
import { MAGIC_SCANNER_SHADER } from "@/ui/shaders/magicScanner";
import { warn } from "@/utils/logger/logger";
import { collectCount } from "@/components/magic/status";
import { isMagicIndexReady } from "@/utils/magic/index/queue";
import { isMagicWorking } from "@/utils/magic/progress";
import { finishMagicSetup, readSetupSections, SetupSection, startMagicSetup } from "@/utils/magic/setup";
import { SetupScenario, SIMULATED_SECTIONS } from "@/utils/magic/simulation";
import { useFont } from "@/utils/theme/fonts";
import { createDarkTheme } from "@/utils/theme/Theme";

// The last 150 points of the header are the aurora breaking up into the page.
// The text stops before they start; the list begins right under the text, over them.
const HEADER_HEIGHT = 477;
const HEADER_TEXT_BOTTOM = 125;
const SCANNER_OVERLAP = HEADER_TEXT_BOTTOM - 4;

// Height the two lines of title and of description take up, until it is measured
const HEADER_TEXT_HEIGHT = 110;

// The scanner shader lays its rows out with the same three numbers
const ROW_HEIGHT = 44;
const SCANNER_PAD = 22;
const SCANNER_MARGIN = 28;

// What the aurora is told about each phase: [energy, done, error]
const AURORA_PARAMS: Record<MagicIndexPhase, number[]> = {
  idle: [0.45, 0, 0],
  collecting: [0.6, 0, 0],
  analyzing: [1, 0, 0],
  linking: [1.25, 0, 0],
  done: [0.55, 1, 0],
  error: [0.2, 0, 1],
};

const Header = ({ phase }: { phase: MagicIndexPhase }) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const background = String(theme.colors.background);

  // The curtains hang just above the text, wherever its length puts it
  const [textTop, setTextTop] = useState(HEADER_HEIGHT + insets.top - HEADER_TEXT_BOTTOM - HEADER_TEXT_HEIGHT);
  const auroraParams = useMemo(() => [...AURORA_PARAMS[phase], textTop], [phase, textTop]);

  const fallback = useMemo(
    () => ["#02040F", "#082A8A", "#030A24", background],
    [background]
  );

  return (
    <View style={{ height: HEADER_HEIGHT + insets.top, justifyContent: "flex-end", paddingHorizontal: 24, paddingBottom: HEADER_TEXT_BOTTOM }}>
      {metalShadersAreSupported ? (
        <MetalShaderView
          source={MAGIC_AURORA_SHADER}
          params={auroraParams}
          maxPixelRatio={2}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <LinearGradient colors={fallback} locations={[0, 0.38, 0.77, 1]} style={StyleSheet.absoluteFill} />
      )}
      <View style={{ gap: 10 }} onLayout={event => setTextTop(event.nativeEvent.layout.y)}>
        <Typography variant="h3" align="center" color="#FFFFFF">
          {phase === "done" ? t("Magic_Setup_Done_Title") : t("Magic_Setup_Title")}
        </Typography>
        <Typography variant="body1" align="center" color="#CFE0FF">
          {t("Magic_Setup_Description")}
        </Typography>
      </View>
    </View>
  );
};

type ScannerRow = { key: string; title: string; value?: string };

/**
 * Everything Magic goes through, read from top to bottom by a bar of light.
 * The bar follows the analysis section by section, and the list scrolls under
 * it when it is longer than the screen.
 */
const Scanner = ({ phase, sections }: { phase: MagicIndexPhase; sections: SetupSection[] }) => {
  const font = useFont();
  const progress = useMagicIndexStore(state => state.progress);
  const [width, setWidth] = useState(0);

  // Each section is its name, then its items. A row without a value is a section name.
  const rows = useMemo(
    () =>
      sections.flatMap((section): ScannerRow[] => [
        { key: section.id, title: t(section.label) },
        ...section.items.map((item, index) => ({ key: `${section.id}-${index}`, ...item })),
      ]),
    [sections]
  );

  // The shader is handed the text, one colour channel per kind, and prints it its own way
  const labels = useMemo(
    () =>
      rows.flatMap((row, index): MetalShaderLabel[] => {
        const y = SCANNER_PAD + ROW_HEIGHT * (index + 0.5);
        if (row.value === undefined) {
          return [{ text: row.title.toUpperCase(), x: SCANNER_MARGIN, y: y + 7, size: 12, font: font("bold"), color: [0, 0, 1] }];
        }
        return [
          { text: row.title, x: SCANNER_MARGIN, y, size: 16, font: font("semibold"), color: [1, 0, 0], maxWidth: width - 2 * SCANNER_MARGIN - 84 },
          { text: row.value, x: width - SCANNER_MARGIN, y, size: 16, font: font("bold"), color: [0, 1, 0], align: "right" },
        ];
      }),
    [rows, width, font]
  );

  // How far through the list the bar is: 0 above the first row, 1 below the last,
  // further once it has left. Inside a section it is as far as that section's analysis.
  const position = useMemo(() => {
    if (phase === "linking" || phase === "done") {
      return 1.15;
    }
    if (phase !== "analyzing" && phase !== "error") {
      return 0;
    }
    let read = 0;
    for (const section of sections) {
      const total = section.types.reduce((sum, type) => sum + progress[type].total, 0);
      const done = section.types.reduce((sum, type) => sum + progress[type].done, 0);
      const count = section.items.length + 1;
      if (done < total) {
        return (read + count * (done / total)) / rows.length;
      }
      read += count;
    }
    return 1;
  }, [phase, progress, rows.length, sections]);

  const params = useMemo(() => [position, phase === "error" ? 1 : 0], [position, phase]);

  // A tick for each row the bar reaches, a firmer one when it enters a section
  const reached = useRef(-1);
  useEffect(() => {
    if (phase !== "analyzing") {
      reached.current = -1;
      return;
    }
    const row = Math.min(Math.floor(position * rows.length), rows.length - 1);
    if (row <= reached.current) {
      return;
    }
    const entersSection = rows.slice(reached.current + 1, row + 1).some(passed => passed.value === undefined);
    reached.current = row;
    if (entersSection) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      Haptics.selectionAsync();
    }
  }, [position, phase, rows]);

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={rows.map(row => (row.value === undefined ? row.title : `${row.title} ${row.value}`)).join(", ")}
      style={{ flex: 1, marginTop: -SCANNER_OVERLAP, marginBottom: 8, overflow: "hidden" }}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      {metalShadersAreSupported ? (
        <MetalShaderView
          source={MAGIC_SCANNER_SHADER}
          params={params}
          easing={0.5}
          labels={labels}
          labelsHeight={2 * SCANNER_PAD + ROW_HEIGHT * rows.length}
          hdr
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={{ paddingTop: SCANNER_PAD, paddingHorizontal: SCANNER_MARGIN }}>
          {rows.map(row => (
            <View key={row.key} style={{ height: ROW_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <Typography variant={row.value === undefined ? "caption" : "title"} color={row.value === undefined ? "secondary" : "text"} nowrap style={{ flex: 1 }}>
                {row.title}
              </Typography>
              {row.value !== undefined && (
                <Typography variant="title" color="primary">
                  {row.value}
                </Typography>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const EMPTY_SECTIONS: SetupSection[] = SIMULATED_SECTIONS.map(section => ({ ...section, items: [] }));

const Footnote = ({ phase }: { phase: MagicIndexPhase }) => {
  const engine = useMagicIndexStore(state => state.engine);
  const links = useMagicIndexStore(state => state.links);
  const collect = useMagicIndexStore(state => state.collect);

  const text =
    phase === "collecting" && collect
      ? `${t(`Magic_Status_Collect_${collect.step}`)} · ${collectCount(collect)}`
      : phase === "error"
      ? t("Magic_Setup_Error")
      : phase === "done" && links > 0
        ? t("Magic_Setup_Links", { count: links })
        : engine === "rules" && phase !== "idle"
          ? t("Magic_Setup_Rules_Notice")
          : t("Magic_Setup_Privacy");

  return (
    <Typography variant="caption" align="center" color="secondary" style={{ paddingHorizontal: 32, marginBottom: 16 }}>
      {text}
    </Typography>
  );
};

const Setup = () => {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const accountId = useAccountStore(state => state.lastUsedAccount);
  const params = useLocalSearchParams<{ simulate?: SetupScenario }>();
  const simulate = params.simulate;
  const storePhase = useMagicIndexStore(state => state.phase);
  const [completed, setCompleted] = useState(
    () => !simulate && accountId !== undefined && isMagicIndexReady(accountId) && !isMagicWorking(storePhase)
  );
  const phase: MagicIndexPhase = completed ? "done" : storePhase;

  useEffect(() => {
    if (storePhase === "done") {
      setCompleted(true);
    }
  }, [storePhase]);

  const [sections, setSections] = useState<SetupSection[]>(simulate ? SIMULATED_SECTIONS : []);
  const collected = phase !== "idle" && phase !== "collecting";

  useEffect(() => startMagicSetup(accountId, simulate), [accountId, simulate]);

  useEffect(() => {
    if (simulate) {
      return;
    }
    let cancelled = false;
    readSetupSections()
      .then(next => !cancelled && next.length > 0 && setSections(next))
      .catch(e => warn(String(e)));
    return () => {
      cancelled = true;
    };
  }, [simulate, collected]);

  const previous = useRef<MagicIndexPhase | undefined>(undefined);
  useEffect(() => {
    const working = previous.current !== undefined && previous.current !== "done" && previous.current !== "error";
    previous.current = phase;
    if (!working) {
      return;
    }
    if (phase === "done") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (phase === "error") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [phase]);

  const finished = phase === "done" || phase === "error" || phase === "idle";

  const close = () => {
    finishMagicSetup(accountId, simulate);
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background, paddingBottom: insets.bottom + 20 }}>
      <Header phase={phase} />
      <Scanner phase={phase} sections={sections.length > 0 ? sections : EMPTY_SECTIONS} />
      <Footnote phase={phase} />

      {/* Swipe-to-dismiss is disabled for this modal, so this is the only way out */}
      <View style={{ paddingHorizontal: 24 }}>
        <Button
          label={finished ? t("Magic_Setup_Start") : t("Magic_Setup_Background")}
          variant={finished ? "primary" : "secondary"}
          onPress={close}
          fullWidth
        />
      </View>
    </View>
  );
};

export default function MagicSetup() {
  const theme = useTheme();
  const useMaterialYou = useSettingsStore(state => state.personalization.useMaterialYou) ?? DEFAULT_MATERIAL_YOU_ENABLED;

  // The setup is a night scene: it is dark whatever the app's theme
  const night = useMemo(
    () => createDarkTheme(useMaterialYou, String(theme.colors.primary)),
    [useMaterialYou, theme.colors.primary]
  );

  return (
    <ThemeProvider value={night}>
      <Setup />
    </ThemeProvider>
  );
}
