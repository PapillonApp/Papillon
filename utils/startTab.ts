import { useAccountStore } from "@/stores/account";
import { useSettingsStore } from "@/stores/settings";

// The bottom bar tabs, under the ids the settings use for them, with the path each one opens.
const START_TABS = [
  { id: "home", path: "/" },
  { id: "calendar", path: "/calendar" },
  { id: "tasks", path: "/tasks" },
  { id: "grades", path: "/grades" },
] as const;

/**
 * The path the app opens on: the tab chosen for the current account.
 *
 * Home when no tab is chosen, when the chosen tab is hidden, when there is no
 * account, and until the welcome modal has been seen: Home is the screen that
 * sends to onboarding and shows the consent and welcome modals.
 */
export function getStartPath(): string {
  const { lastUsedAccount } = useAccountStore.getState();
  const { startTabByAccount, disabledTabsByAccount, welcomeModalSeen } =
    useSettingsStore.getState().personalization;

  if (!lastUsedAccount || !welcomeModalSeen) {
    return "/";
  }

  const chosen = startTabByAccount?.[lastUsedAccount];
  const hidden = disabledTabsByAccount?.[lastUsedAccount] ?? [];
  const tab = START_TABS.find(item => item.id === chosen && !hidden.includes(item.id));

  return tab?.path ?? "/";
}
