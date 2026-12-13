import { Papicons } from "@getpapillon/papicons";
import { router } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import React, { useMemo, useState } from "react";
import { View } from "react-native";

import HomeWidget from "@/app/(tabs)/index/components/HomeWidget";
import MagicWidget from "@/app/(tabs)/index/widgets/Magic";
import { Services } from "@/stores/account/types";
import Icon from "@/ui/components/Icon";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { MagicInsight } from "@/utils/magic/insights/rules";
import { MAGIC_SCENARIOS } from "@/utils/magic/mocks";
import { SETUP_SCENARIOS } from "@/utils/magic/simulation";

const DEMO_QR = { id: "mock-turboself", serviceId: Services.TURBOSELF };

export default function MagicViews() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const [scenarioId, setScenarioId] = useState(MAGIC_SCENARIOS[0].id);
  const scenario = MAGIC_SCENARIOS.find(item => item.id === scenarioId) ?? MAGIC_SCENARIOS[0];
  const [dismissed, setDismissed] = useState<MagicInsight["kind"][]>([]);
  const [checked, setChecked] = useState<Record<string, string[]>>({});

  const currentChecked = checked[scenario.id] ?? scenario.checked;
  const insights = useMemo(
    () => scenario.insights.filter(insight => !dismissed.includes(insight.kind)),
    [scenario, dismissed]
  );

  const select = (id: string) => {
    setScenarioId(id);
    setDismissed([]);
  };

  const toggle = (id: string) =>
    setChecked(previous => {
      const current = previous[scenario.id] ?? scenario.checked;
      return {
        ...previous,
        [scenario.id]: current.includes(id) ? current.filter(item => item !== id) : [...current, id],
      };
    });

  const openQR = () =>
    router.push({
      pathname: "/(features)/(cards)/qrcode",
      params: { qrcode: "PAPILLON-DEMO-0042", type: "QR", service: Services.TURBOSELF },
    });

  const renderMagic = () => (
    <MagicWidget
      insights={insights}
      bagItems={scenario.bagItems}
      checked={currentChecked}
      qrService={DEMO_QR}
      onDismiss={kind => setDismissed(previous => [...previous, kind])}
      onToggleBagItem={toggle}
      onOpenQR={openQR}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <List
        safeHorizontalPadding={16}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="always"
        contentContainerStyle={{ paddingVertical: 16, paddingBottom: 60 }}
      >
        <List.View style={{ marginBottom: 16 }}>
          {insights.length > 0 ? (
            <HomeWidget
              item={{
                icon: <Papicons name="Sparkles" />,
                title: "Magic",
                render: renderMagic,
              }}
            />
          ) : (
            <Typography variant="body2" color="textSecondary" align="center">
              Toutes les cartes ont été masquées. Choisis un scénario pour les revoir.
            </Typography>
          )}
        </List.View>

        <List.Section id="scenarios">
          <List.SectionTitle>
            <Papicons name="Sparkles" color={muted} />
            <List.Label>Carte Magic de l'accueil</List.Label>
          </List.SectionTitle>
          {MAGIC_SCENARIOS.map(item => (
            <List.Item key={item.id} id={item.id} onPress={() => select(item.id)}>
              <Typography variant="action">{item.label}</Typography>
              <Typography variant="body2" color="textSecondary">
                {item.description}
              </Typography>
              {item.id === scenario.id ? (
                <List.Trailing>
                  <Icon>
                    <Papicons name="Check" />
                  </Icon>
                </List.Trailing>
              ) : null}
            </List.Item>
          ))}
        </List.Section>

        <List.Section id="setup">
          <List.SectionTitle>
            <Papicons name="Butterfly" color={muted} />
            <List.Label>Écran de premier lancement</List.Label>
          </List.SectionTitle>
          {SETUP_SCENARIOS.map(item => (
            <List.Item
              key={item.id}
              id={item.id}
              onPress={() => router.navigate({ pathname: "/(modals)/magic-setup", params: { simulate: item.id } })}
            >
              <List.Leading>
                <Icon>
                  <Papicons name="Play" />
                </Icon>
              </List.Leading>
              <Typography variant="action">{item.label}</Typography>
            </List.Item>
          ))}
        </List.Section>

        <List.View>
          <Typography variant="caption" color="textSecondary">
            Données fictives : rien n'est lu ni écrit dans ton compte. Les cartes et l'écran de lancement utilisent les
            mêmes composants que l'app.
          </Typography>
        </List.View>
      </List>
    </View>
  );
}
