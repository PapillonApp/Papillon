import { Papicons } from "@getpapillon/papicons";
import React from "react";
import { useTranslation } from "react-i18next";

import { useSettingsStore } from "@/stores/settings";
import { useAccountStore } from "@/stores/account";
import Icon from "@/ui/components/Icon";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import NativeSwitch from "@/ui/native/NativeSwitch";
import { useTheme } from "expo-router/react-navigation";

const SettingsTabs = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const settingsStore = useSettingsStore(state => state.personalization);
  const mutateProperty = useSettingsStore(state => state.mutateProperty);
  const lastUsedAccount = useAccountStore(state => state.lastUsedAccount);

  const disabledTabsByAccount = settingsStore?.disabledTabsByAccount || {};
  const disabledTabs = (lastUsedAccount
    ? disabledTabsByAccount[lastUsedAccount]
    : settingsStore?.disabledTabs) || [];

  const startTabByAccount = settingsStore?.startTabByAccount || {};
  const startTab = (lastUsedAccount && startTabByAccount[lastUsedAccount]) || "home";

  const tabs = [
    {
      id: "calendar",
      name: t("Tab_Calendar"),
      icon: "calendar",
      enabled: !disabledTabs.includes("calendar"),
    },
    {
      id: "tasks",
      name: t("Tab_Tasks"),
      icon: "tasks",
      enabled: !disabledTabs.includes("tasks"),
    },
    {
      id: "grades",
      name: t("Tab_Grades"),
      icon: "grades",
      enabled: !disabledTabs.includes("grades"),
    },
  ];

  const setStartTab = (tabId: string) => {
    if (!lastUsedAccount) {
      return;
    }
    mutateProperty("personalization", {
      startTabByAccount: { ...startTabByAccount, [lastUsedAccount]: tabId },
    });
  };

  const toggleTab = (tabId: string) => {
    const nextDisabledTabs = disabledTabs.includes(tabId)
      ? disabledTabs.filter(id => id !== tabId)
      : [...disabledTabs, tabId];
    const nextDisabledTabsByAccount = lastUsedAccount
      ? {
          ...disabledTabsByAccount,
          [lastUsedAccount]: nextDisabledTabs,
        }
      : disabledTabsByAccount;

    if (disabledTabs.includes(tabId)) {
      mutateProperty("personalization", {
        ...settingsStore,
        disabledTabs: nextDisabledTabs,
        disabledTabsByAccount: nextDisabledTabsByAccount,
      });
    } else {
      mutateProperty("personalization", {
        ...settingsStore,
        disabledTabs: nextDisabledTabs,
        disabledTabsByAccount: nextDisabledTabsByAccount,
      });
    }

    // A hidden tab cannot stay the one the app opens on.
    if (tabId === startTab && nextDisabledTabs.includes(tabId)) {
      setStartTab("home");
    }
  };

  // Home cannot be hidden, a hidden tab cannot be opened on.
  const startTabs = [
    { id: "home", name: t("Tab_Home"), icon: "home" },
    ...tabs.filter(tab => tab.enabled),
  ];

  return (
    <List
      contentInsetAdjustmentBehavior="automatic"
      safeHorizontalPadding={16}
      contentContainerStyle={{ paddingVertical: 16 }}
      style={{ flex: 1, backgroundColor: colors.overground }}
    >
      {tabs.map(tab => (
        <List.Item key={tab.id}>
          <List.Leading>
            <Icon>
              <Papicons name={tab.icon} />
            </Icon>
          </List.Leading>
          <Typography variant="title">{tab.name}</Typography>
          <List.Trailing>
            <NativeSwitch
              value={tab.enabled}
              onValueChange={() => toggleTab(tab.id)}
            />
          </List.Trailing>
        </List.Item>
      ))}

      <List.SectionTitle>
        <List.Label>{t("Settings_Tabs_Start_Title")}</List.Label>
      </List.SectionTitle>
      {startTabs.map(tab => (
        <List.Item key={`start-${tab.id}`} onPress={() => setStartTab(tab.id)}>
          <List.Leading>
            <Icon>
              <Papicons name={tab.icon} />
            </Icon>
          </List.Leading>
          <Typography variant="title">{tab.name}</Typography>
          {tab.id === startTab && (
            <List.Trailing>
              <Icon size={22} papicon>
                <Papicons name={"Check"} color={colors.primary} />
              </Icon>
            </List.Trailing>
          )}
        </List.Item>
      ))}
    </List>
  );
};

export default SettingsTabs;
