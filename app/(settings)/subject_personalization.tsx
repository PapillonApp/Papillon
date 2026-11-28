import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import { router } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { Alert, View } from "react-native";

import { useAccountStore } from "@/stores/account";
import AnimatedPressable from "@/ui/components/AnimatedPressable";
import Icon from "@/ui/components/Icon";
import {
  NativeHeaderPressable,
  NativeHeaderSide,
} from "@/ui/components/NativeHeader";
import Stack from "@/ui/components/Stack";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { Colors } from "@/utils/subjects/colors";
import { getSubjectFormat } from "@/utils/subjects/utils";

export default function SubjectPersonalization() {
  const { colors } = useTheme();

  const accounts = useAccountStore(state => state.accounts);
  const lastUsedAccount = useAccountStore(state => state.lastUsedAccount);
  const store = useAccountStore.getState();

  const account = accounts.find(a => a.id === lastUsedAccount);
  const subjects = Object.entries(account?.customisation?.subjects ?? {})
    .flatMap(([key, value], index) => {
      const name = typeof value?.name === "string" ? value.name.trim() : "";
      if (!key.trim() || !name) return [];

      const format = getSubjectFormat(key);
      return [{
        id: key,
        name,
        emoji: value.emoji || format?.emoji || "🤓",
        color: value.color || Colors[index % Colors.length],
      }];
    });

  const resetAllSubjects = () => {
    Alert.alert(
      t("Settings_Subjects_Reset_Title"),
      t("Settings_Subjects_Reset_Message"),
      [
        {
          text: t("CANCEL_BTN"),
          style: "cancel",
        },
        {
          text: t("Settings_Subjects_Reset_Button"),
          style: "destructive",
          onPress: () => {
            store.setSubjects({});
          },
        },
      ]
    );
  };

  function renderItem(emoji: string, name: string, id: string, color: string) {
    return (
      <List.Item key={id}
        onPress={() => {
          router.push({
            pathname: "/(settings)/edit_subject",
            params: {
              id,
              emoji,
              color,
              name,
            },
          });
        }}
      >
        <List.Leading>
          <Stack
            backgroundColor={color + "20"}
            style={{
              width: 40,
              height: 40,
              borderRadius: 40,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Typography
              style={{
                fontSize: 25,
                lineHeight: 32,
              }}
            >
              {emoji}
            </Typography>
          </Stack>
        </List.Leading>
        <Typography variant={"title"}>{name}</Typography>
        <List.Trailing>
          <Icon>
            <Papicons name="ChevronRight" opacity={0.7} />
          </Icon>
        </List.Trailing>
      </List.Item>
    );
  }

  const { t } = useTranslation();

  return (
    <>
      <NativeHeaderSide side="Right">
        <NativeHeaderPressable onPress={() => resetAllSubjects()}>
          <Icon>
            <Papicons name="Trash" />
          </Icon>
        </NativeHeaderPressable>
      </NativeHeaderSide>

      <List
        style={{ flex: 1, backgroundColor: colors.overground }}
        safeHorizontalPadding={16}
        contentContainerStyle={{ paddingVertical: 16 }}
        contentInsetAdjustmentBehavior="automatic"
      >
        {subjects.length > 0 ? (
          subjects.map(item =>
            renderItem(item.emoji, item.name, item.id, item.color)
          )
        ) : (
          <List.View>
            <Stack hAlign="center" vAlign="center" margin={16} gap={16}>
              <View
                style={{
                  alignItems: "center",
                }}
              >
                <Icon
                  papicon
                  opacity={0.5}
                  size={32}
                  style={{ marginBottom: 3 }}
                >
                  <Papicons name={"Alert"} />
                </Icon>
                <Typography variant="h4" color="textPrimary" align="center">
                  {t("Settings_Subjects_None_Title")}
                </Typography>
                <Typography
                  variant="body2"
                  color="textSecondary"
                  align="center"
                >
                  {t("Settings_Subjects_None_Description")}
                </Typography>
              </View>
            </Stack>
          </List.View>
        )}
      </List>
    </>
  );
}
