import { Colors } from "@/utils/colors";
import { AppFontFamily } from "@/utils/theme/fonts";

export interface SettingsStorage {
  personalization: Personalization;
  reset: () => void;
  mutateProperty: <T extends keyof SettingsState>(
    section: T,
    updates: Partial<SettingsState[T]>
  ) => void;
}

export interface SettingsState {
  personalization: Personalization;
}

export interface Path {
  directory: string;
  name: string;
}

export interface Wallpaper {
  id: string;
  url?: string;
  path?: Path;
  thumbnail?: string;
  credit?: string;
}

export type CalendarViewMode = "list" | "week";

export interface AccountWallpaper {
  wallpaper?: Wallpaper | null;
  // Restored when switching the wallpaper modal back from gradient to image
  lastImageWallpaper?: Wallpaper;
  wallpaperGradient?: { colors: string[]; seed: number };
}

export interface Personalization {
  fontFamily?: AppFontFamily;
  gradesDisplayScale?: "20" | "10" | "5" | "percentage";
  calendarViewMode?: CalendarViewMode;
  /** Height of one hour in the weekly calendar grid, set by pinching it. */
  calendarHourHeight?: number;
  colorSelected?: Colors;
  theme?: "light" | "dark" | "auto";
  useMaterialYou?: boolean;
  iOSBottomAccessoryEnabled?: boolean;
  showTabBarLabels?: boolean;
  magicEnabled?: boolean;
  hideNameOnHomeScreen?: boolean;
  showAlertAtLogin?: boolean;
  showDevMode?: boolean;
  mockDataEnabled?: boolean;
  liveActivityTestMode?: boolean;
  liveActivitiesEnabled?: boolean;
  magicModelURL?: string;
  language?: string | null;
  // Legacy global wallpaper, read as the fallback for accounts without their own entry
  wallpaper?: Wallpaper | null;
  lastImageWallpaper?: Wallpaper;
  wallpaperGradient?: { colors: string[]; seed: number };
  wallpapersByAccount?: Record<string, AccountWallpaper>;
  disabledTabs?: string[];
  disabledTabsByAccount?: Record<string, string[]>;
  /** Tab the app opens on, by account. Home when unset. */
  startTabByAccount?: Record<string, string>;
  gradesSortMethod?: string;
  gradesPeriodName?: string;
  installedVersion?: string;
  releaseNotesSeenForVersion?: string;
  welcomeModalSeen?: boolean;
}
