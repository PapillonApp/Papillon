import Stack from "@/ui/components/Stack";
import AnimatedPressable from "@/ui/components/AnimatedPressable";
import { Papicons } from "@getpapillon/papicons";
import { useTheme } from "expo-router/react-navigation";
import Typography from "@/ui/components/Typography";
import { CompactGrade } from "@/ui/components/CompactGrade";
import { Dimensions, Modal, Platform, ScrollView, TextInput, View } from "react-native";
import { Colors } from "@/utils/subjects/colors";
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useAccountStore } from "@/stores/account";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Button from "@/ui/new/Button";
import { trackAdvancedEvent } from "@/utils/logger/analytics";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import SafeHorizontalView from "@/ui/components/SafeHorizontalView";
import ColorPicker, { Panel1, HueSlider, Preview } from "reanimated-color-picker";
import { EmojiSheetModule } from "expo-native-sheet-emojis";
import { warn } from "@/utils/logger/logger";

export default function EditSubject() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const params = useLocalSearchParams();
  const { t, i18n } = useTranslation();

  const subjectId = typeof params.id === "string" ? params.id.trim() : "";
  const [selectedName, setSelectedName] = useState<string>(String(params.name ?? ""));
  const [selectedColor, setSelectedColor] = useState<string>(
    Colors.find(color => color === String(params.color)) || Colors[0]
  );
  const [selectedEmoji, setSelectedEmoji] = useState<string>(String(params.emoji ?? "😀"));
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [customColorDraft, setCustomColorDraft] = useState(selectedColor);
  const canSave = Boolean(subjectId && selectedName.trim());

  const openEmojiPicker = async () => {
    try {
      const result = await EmojiSheetModule.present({
        theme: {
          backgroundColor: colors.background,
          searchBarBackgroundColor: colors.overground,
          textColor: colors.text,
          textSecondaryColor: colors.text + "7F",
          accentColor: colors.primary,
          dividerColor: colors.border,
        },
        layoutDirection: i18n.dir() as "ltr" | "rtl",
        categoryBarPosition: "top",
        columns: 6,
        translations: {
          searchPlaceholder: t("Settings_Subjects_Emoji_Search"),
          noResultsText: t("Settings_Subjects_Emoji_NoResults"),
        },
      });

      if (!result.cancelled) setSelectedEmoji(result.emoji);
    } catch (error) {
      warn(String(error), "EditSubject.openEmojiPicker");
    }
  };

  const AvailableEmojis = [
    "📖",
    "🧮",
    "🌍",
    "🎨",
    "⚽",
    "🎵",
    "🧪",
    "custom",
  ];


  return (
    <View
      style={{
        flex: 1,
        paddingTop: Platform.OS === "android" ? insets.top : 0,
      }}
    >
      <SafeHorizontalView base={15}>
        <Stack
          padding={[0, 15]}
          style={{ justifyContent: "space-between", alignItems: "center" }}
          direction={"horizontal"}
        >
          <AnimatedPressable
            style={{
              padding: 10,
              backgroundColor: colors.text + "10",
              borderRadius: 100,
            }}
            onPress={() => {
              router.back();
            }}
          >
            <Papicons name={"Cross"} size={25} color={colors.text + "7F"} />
          </AnimatedPressable>
          <Typography variant={"title"}>Modifier la matière</Typography>
          <AnimatedPressable
            style={{
              padding: 10,
              backgroundColor: canSave ? colors.primary : colors.text + "30",
              borderRadius: 100,
            }}
            disabled={!canSave}
            onPress={() => {
              if (!canSave) return;

              const store = useAccountStore.getState();
              const originalName = String(params.name ?? "");
              const originalColor = String(params.color ?? "");
              const originalEmoji = String(params.emoji ?? "");

              const updatedName = selectedName.trim();
              store.setSubjectName(subjectId, updatedName);
              store.setSubjectEmoji(subjectId, selectedEmoji);
              store.setSubjectColor(subjectId, selectedColor);
              trackAdvancedEvent("subject_info_changed", {
                name_changed: updatedName !== originalName,
                emoji_changed: selectedEmoji !== originalEmoji,
                color_changed: selectedColor !== originalColor,
              });

              router.back();
            }}
          >
            <Papicons name={"Check"} size={25} color={"#FFF"} />
          </AnimatedPressable>
        </Stack>
      </SafeHorizontalView>
      <Stack hAlign={"center"} pointerEvents={"none"}>
        <CompactGrade
          date={new Date()}
          score={12.6}
          outOf={20}
          description={"Exemple d’une note avec la matière"}
          emoji={selectedEmoji}
          title={selectedName}
          color={selectedColor}
        />
      </Stack>

      <Stack gap={10}>
        <SafeHorizontalView base={16}>
          <Stack
            gap={5}
            direction={"horizontal"}
            hAlign={"center"}
            style={{ marginTop: 20 }}
          >
            <Papicons name={"Font"} color={colors.text + "7F"} size={18} />
            <Typography color="secondary">Nom de la matière</Typography>
          </Stack>
        </SafeHorizontalView>
        <SafeHorizontalView base={16}>
          <View
            style={{
              minHeight: 54,
              justifyContent: "center",
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.text + "08",
              paddingHorizontal: 16,
            }}
          >
            <TextInput
              accessibilityLabel="Nom de la matière"
              placeholder="Nom de la matière"
              placeholderTextColor={colors.text + "7F"}
              value={selectedName}
              onChangeText={setSelectedName}
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={32}
              returnKeyType="done"
              style={{
                minHeight: 52,
                color: colors.text,
                fontSize: 17,
                fontWeight: "600",
              }}
            />
          </View>
        </SafeHorizontalView>
        <SafeHorizontalView base={16}>
          <Stack
            gap={5}
            direction={"horizontal"}
            hAlign={"center"}
          >
            <Papicons name={"Palette"} color={colors.text + "7F"} size={18} />
            <Typography color="secondary">Couleur</Typography>
          </Stack>
        </SafeHorizontalView>
        <ScrollView
          horizontal
          contentContainerStyle={{
            height: 50,
            alignItems: "center",
          }}
          showsHorizontalScrollIndicator={false}
        >
          <SafeHorizontalView base={16} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {Colors.map(color => (
              <AnimatedPressable
                key={color}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 100,
                  backgroundColor: color,
                  borderWidth: 4,
                  borderColor: "#FFF",
                  shadowColor: "#000",
                  shadowOffset: {
                    width: 0,
                    height: 0,
                  },
                  shadowOpacity: 0.25,
                  justifyContent: "center",
                  alignItems: "center",
                }}
                onPress={() => setSelectedColor(color)}
              >
                {selectedColor === color && (
                  <Papicons name={"Check"} color={"#FFF"} />
                )}
              </AnimatedPressable>
            ))}
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Choisir une couleur personnalisée"
              style={{
                width: 40,
                height: 40,
                borderRadius: 100,
                backgroundColor: colors.background,
                borderWidth: 1.5,
                borderColor: colors.border,
                justifyContent: "center",
                alignItems: "center",
              }}
              onPress={() => {
                setCustomColorDraft(selectedColor);
                setShowColorPicker(true);
              }}
            >
              <Typography style={{ fontSize: 25, lineHeight: 30 }}>+</Typography>
            </AnimatedPressable>
          </SafeHorizontalView>
        </ScrollView>
        <SafeHorizontalView base={16}>
          <Stack
            gap={5}
            direction={"horizontal"}
            hAlign={"center"}
          >
            <Papicons name={"Emoji"} color={colors.text + "7F"} size={18} />
            <Typography color="secondary">Emoji</Typography>
          </Stack>
        </SafeHorizontalView>
        <ScrollView
          horizontal
          style={{ width: Dimensions.get("window").width }}
          contentContainerStyle={{
            height: 60,
            alignItems: "center",
          }}
          showsHorizontalScrollIndicator={false}
        >
          <SafeHorizontalView base={16} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {!AvailableEmojis.includes(selectedEmoji) && (
              <AnimatedPressable
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 100,
                  backgroundColor: selectedColor + "20",
                  borderWidth: 1,
                  borderColor: colors.border,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Typography
                  style={{
                    fontSize: 25,
                    lineHeight: 32,
                  }}
                >
                  {selectedEmoji}
                </Typography>
              </AnimatedPressable>
            )}
            {AvailableEmojis.map(emoji => (
              <AnimatedPressable
                key={emoji}
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 100,
                  backgroundColor:
                    selectedColor + (selectedEmoji === emoji ? "20" : "00"),
                  borderWidth: 1,
                  borderColor: colors.border,
                  justifyContent: "center",
                  alignItems: "center",
                }}
                onPress={() => {
                  if (emoji === "custom") {
                    void openEmojiPicker();
                  } else {
                    setSelectedEmoji(emoji);
                  }
                }}
              >
                {emoji === "custom" ? (
                  <Papicons name={"Emoji"} color={colors.text + "7F"} size={25} />
                ) : (
                  <Typography
                    style={{
                      fontSize: 25,
                      lineHeight: 32,
                    }}
                  >
                    {emoji}
                  </Typography>
                )}
              </AnimatedPressable>
            ))}
          </SafeHorizontalView>
        </ScrollView>
      </Stack>
      <Modal
        presentationStyle={"formSheet"}
        animationType={"slide"}
        visible={showColorPicker}
        onRequestClose={() => setShowColorPicker(false)}
      >
        <GestureHandlerRootView style={{ flex: 1 }}>
          <View
            style={{
              flex: 1,
              backgroundColor: colors.background,
              paddingHorizontal: 20,
              paddingTop: insets.top + 24,
              paddingBottom: insets.bottom + 24,
              justifyContent: "center",
              gap: 22,
            }}
          >
            <Typography variant={"title"}>Choisir une couleur</Typography>
            <ColorPicker
              value={customColorDraft}
              onChangeJS={({ hex }) => setCustomColorDraft(hex)}
              style={{ width: "100%", gap: 18 }}
            >
              <Preview style={{ height: 48, borderRadius: 12 }} />
              <Panel1 style={{ height: 220, borderRadius: 12 }} />
              <HueSlider />
            </ColorPicker>
            <Button
              label="Utiliser cette couleur"
              onPress={() => {
                setSelectedColor(customColorDraft);
                setShowColorPicker(false);
              }}
            />
            <AnimatedPressable
              style={{ alignSelf: "center", padding: 12 }}
              onPress={() => setShowColorPicker(false)}
            >
              <Typography color="secondary">Annuler</Typography>
            </AnimatedPressable>
          </View>
        </GestureHandlerRootView>
      </Modal>
    </View>
  );
};
