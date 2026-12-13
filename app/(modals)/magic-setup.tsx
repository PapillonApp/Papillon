import { Papicons } from "@getpapillon/papicons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import { t } from "i18next";
import React, { useEffect, useMemo } from "react";
import { View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import Reanimated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAccountStore } from "@/stores/account";
import { MagicIndexProgress, useMagicIndexStore } from "@/stores/magicIndex";
import ActivityIndicator from "@/ui/components/ActivityIndicator";
import Icon from "@/ui/components/Icon";
import Stack from "@/ui/components/Stack";
import Typography from "@/ui/components/Typography";
import Button from "@/ui/new/Button";
import { SourceType } from "@/utils/magic/index/types";
import { finishMagicSetup, startMagicSetup } from "@/utils/magic/setup";
import { SetupScenario } from "@/utils/magic/simulation";

const GRADIENT = ["#7B5CFF", "#E34BC1", "#FFB547"];

type Step = { id: string; emoji: string; label: string; types: SourceType[] };

const STEPS: Step[] = [
  { id: "homework", emoji: "📚", label: "Magic_Setup_Step_Homework", types: ["homework"] },
  { id: "grade", emoji: "📈", label: "Magic_Setup_Step_Grades", types: ["grade"] },
  { id: "news", emoji: "📰", label: "Magic_Setup_Step_News", types: ["news"] },
  { id: "message", emoji: "✉️", label: "Magic_Setup_Step_Messages", types: ["message"] },
  { id: "life", emoji: "🏫", label: "Magic_Setup_Step_Life", types: ["absence", "punishment", "observation"] },
];

type StepState = "pending" | "active" | "done";

const counts = (progress: MagicIndexProgress, types: SourceType[]) =>
  types.reduce(
    (sum, type) => ({ done: sum.done + progress[type].done, total: sum.total + progress[type].total }),
    { done: 0, total: 0 }
  );

const Orb = () => {
  const rotation = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    rotation.value = withRepeat(withTiming(360, { duration: 6000, easing: Easing.linear }), -1);
    scale.value = withRepeat(
      withSequence(withTiming(1.06, { duration: 1400 }), withTiming(1, { duration: 1400 })),
      -1
    );
  }, [rotation, scale]);

  const ring = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }, { scale: scale.value }] }));

  return (
    <View style={{ width: 112, height: 112, alignItems: "center", justifyContent: "center" }}>
      <Reanimated.View style={[{ position: "absolute", width: 112, height: 112, borderRadius: 56, overflow: "hidden" }, ring]}>
        <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
      </Reanimated.View>
      <Icon papicon size={44} fill="#FFFFFF">
        <Papicons name="Sparkles" />
      </Icon>
    </View>
  );
};

const StepRow = ({ emoji, label, state, detail }: { emoji: string; label: string; state: StepState; detail?: string }) => {
  const theme = useTheme();
  return (
    <Stack direction="horizontal" vAlign="center" gap={14} style={{ opacity: state === "pending" ? 0.4 : 1 }}>
      <Stack
        hAlign="center"
        vAlign="center"
        radius={12}
        backgroundColor={String(theme.colors.text) + "0D"}
        style={{ width: 40, height: 40 }}
      >
        <Typography style={{ fontSize: 20, lineHeight: 26 }}>{emoji}</Typography>
      </Stack>
      <Stack flex gap={0}>
        <Typography variant="title" color="text">
          {label}
        </Typography>
        {detail ? (
          <Typography variant="caption" color="secondary">
            {detail}
          </Typography>
        ) : null}
      </Stack>
      {state === "active" && <ActivityIndicator size={22} />}
      {state === "done" && (
        <Icon papicon size={24} fill="#29947A">
          <Papicons name="Check" />
        </Icon>
      )}
    </Stack>
  );
};

export default function MagicSetup() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const accountId = useAccountStore(state => state.lastUsedAccount);
  const phase = useMagicIndexStore(state => state.phase);
  const progress = useMagicIndexStore(state => state.progress);
  const engine = useMagicIndexStore(state => state.engine);
  const links = useMagicIndexStore(state => state.links);

  const params = useLocalSearchParams<{ simulate?: SetupScenario }>();
  const simulate = params.simulate;

  useEffect(() => startMagicSetup(simulate), [simulate]);

  useEffect(() => {
    if (phase === "done") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [phase]);

  const states = useMemo(() => {
    let activeFound = false;
    return STEPS.map(step => {
      const { done, total } = counts(progress, step.types);
      if (phase === "linking" || phase === "done") {
        return { state: "done" as StepState, done, total };
      }
      if (phase !== "analyzing" || activeFound) {
        return { state: "pending" as StepState, done, total };
      }
      if (done >= total) {
        return { state: "done" as StepState, done, total };
      }
      activeFound = true;
      return { state: "active" as StepState, done, total };
    });
  }, [phase, progress]);

  const finished = phase === "done" || phase === "error" || phase === "idle";

  const close = () => {
    finishMagicSetup(accountId, simulate);
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}>
      <Stack hAlign="center" gap={18}>
        <Orb />
        <Stack hAlign="center" gap={6}>
          <Typography variant="h3" align="center" color="text">
            {phase === "done" ? t("Magic_Setup_Done_Title") : t("Magic_Setup_Title")}
          </Typography>
          <Typography variant="body1" align="center" color="secondary">
            {t("Magic_Setup_Description")}
          </Typography>
        </Stack>
      </Stack>

      <Stack gap={16} style={{ marginTop: 36, flex: 1 }}>
        {phase === "collecting" && (
          <Reanimated.View entering={FadeIn}>
            <StepRow emoji="📡" label={t("Magic_Setup_Step_Collect")} state="active" />
          </Reanimated.View>
        )}
        {STEPS.map((step, index) => {
          const { state, done, total } = states[index];
          const detail =
            state === "pending"
              ? undefined
              : total === 0
                ? t("Magic_Setup_Nothing_New")
                : t("Magic_Setup_Count", { done, total });
          return <StepRow key={step.id} emoji={step.emoji} label={t(step.label)} state={state} detail={detail} />;
        })}
        <StepRow
          emoji="🕸️"
          label={t("Magic_Setup_Step_Link")}
          state={phase === "done" ? "done" : phase === "linking" ? "active" : "pending"}
          detail={phase === "done" ? t("Magic_Setup_Links", { count: links }) : undefined}
        />
      </Stack>

      <Stack gap={12} hAlign="center">
        {engine === "rules" && (
          <Typography variant="caption" align="center" color="secondary">
            {t("Magic_Setup_Rules_Notice")}
          </Typography>
        )}
        {phase === "error" && (
          <Typography variant="caption" align="center" color="danger">
            {t("Magic_Setup_Error")}
          </Typography>
        )}
        <Typography variant="caption" align="center" color="secondary">
          {t("Magic_Setup_Privacy")}
        </Typography>
        <Button
          label={finished ? t("Magic_Setup_Start") : t("Magic_Setup_Background")}
          variant={finished ? "primary" : "secondary"}
          onPress={close}
          fullWidth
        />
      </Stack>
    </View>
  );
}
