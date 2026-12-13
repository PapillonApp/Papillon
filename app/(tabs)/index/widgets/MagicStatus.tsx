import { useTheme } from "expo-router/react-navigation";
import { t } from "i18next";
import React from "react";
import { View } from "react-native";

import { collectCount, remainingText, statusTitle } from "@/components/magic/status";
import { useMagicStatus } from "@/components/magic/useMagicStatus";
import Stack from "@/ui/components/Stack";
import Typography from "@/ui/components/Typography";

const MagicStatusWidget = () => {
  const { colors } = useTheme();
  const { phase, progress, collect } = useMagicStatus();
  const remaining = remainingText(phase, progress);
  const count =
    phase === "collecting"
      ? collectCount(collect)
      : progress.total > 0 && phase === "analyzing"
        ? t("Magic_Status_Count", { done: progress.done, total: progress.total })
        : undefined;
  const failed = phase === "error";

  return (
    <Stack padding={16} gap={8} style={{ width: "100%", paddingTop: 4 }}>
      <Typography variant="title" color="text">
        {statusTitle(phase, progress, collect)}
      </Typography>
      {failed ? null : (
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.ratio * 100) }}
          style={{ alignSelf: "stretch", height: 6, borderRadius: 3, backgroundColor: String(colors.text) + "14", overflow: "hidden" }}
        >
          <View style={{ width: `${Math.max(progress.ratio, 0.03) * 100}%`, height: 6, borderRadius: 3, backgroundColor: String(colors.primary) }} />
        </View>
      )}
      <Typography variant="caption" color="secondary">
        {failed ? t("Magic_Setup_Error") : [count, remaining].filter(Boolean).join(" · ")}
      </Typography>
    </Stack>
  );
};

export default MagicStatusWidget;
