import { Papicons } from '@getpapillon/papicons';
import { type ParamListBase, useIsFocused } from "expo-router/react-navigation";
import { type NativeStackNavigationProp, useNavigation, useRouter } from 'expo-router';
import { t } from 'i18next';
import React from 'react';
import { AppState, FlatList, Platform, RefreshControl, StatusBar, View } from 'react-native';
import Reanimated, { LinearTransition } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccountStore } from '@/stores/account';
import { useSettingsStore } from '@/stores/settings';
import { checkConsent } from '@/utils/logger/consent';
import { useMagicIndexStore } from '@/stores/magicIndex';
import { useExperiment } from '@/utils/devmode/experiments';
import { ensureMagicIndex, scheduleMagicIndex, shouldShowMagicSetup } from '@/utils/magic/index/queue';
import { isMagicWorking } from '@/utils/magic/progress';
import { Animation } from '@/ui/utils/Animation';

import HomeHeader from './atoms/HomeHeader';
import HomeTopBar from './atoms/HomeTopBar';
import Wallpaper from './atoms/Wallpaper';
import HomeWidget, { HomeWidgetItem } from './components/HomeWidget';
import { useHomeData } from './hooks/useHomeData';
import { useTimetableWidgetData } from './hooks/useTimetableWidgetData';
import { useTimetableWidgetTitle } from './hooks/useTimetableWidgetTitle';
import HomeTimeTableWidget from './widgets/timetable';
import MagicStatusWidget from './widgets/MagicStatus';
import GradesWidget from './widgets/Grades';
import { usePeriodsData } from '../grades/hooks/usePeriodsData';
import { useGradesData } from '../grades/hooks/useGradesData';
import MaskedView from '@react-native-masked-view/masked-view';
import LinearGradient from 'react-native-linear-gradient';
import MainTabErrorBoundary from '@/ui/components/MainTabErrorBoundary';
import { Dynamic } from '@/ui/components/Dynamic';
import Stack from '@/ui/components/Stack';
import Typography from '@/ui/components/Typography';
import Icon from '@/ui/components/Icon';
import Button from '@/ui/new/Button';

const HomeScreen = () => {
  const insets = useSafeAreaInsets();
  const bottomTabBarHeight = insets.bottom + 16;
  const topBarHeight = insets.top + 56 + (insets.right > 10 ? 10 : 0);
  const focused = useIsFocused();

  // Account
  const accounts = useAccountStore((state) => state.accounts);
  const lastUsedAccount = useAccountStore((state) => state.lastUsedAccount);
  const initializeTransport = useAccountStore((state) => state.initializeTransport);
  const account = accounts.find(a => a.id === lastUsedAccount);
  const router = useRouter();
  const welcomeModalSeen = useSettingsStore(state => state.personalization.welcomeModalSeen);
  const mutateSettings = useSettingsStore(state => state.mutateProperty);
  const { syncing, synced: homeSynced, refresh } = useHomeData();

  const needsTransport = account !== undefined && account.transport === undefined;
  const schoolName = account?.schoolName;

  React.useEffect(() => {
    if (accounts.length === 0) {
      router.replace("/(onboarding)/welcome");
    }
  }, [accounts.length, router]);

  React.useEffect(() => {
    if (needsTransport) {
      initializeTransport(schoolName);
    }
  }, [needsTransport, schoolName, initializeTransport]);

  // iOS refuses a modal during a transition: wait for the tabs to be on screen.
  const navigation = useNavigation();
  const [tabsAppeared, setTabsAppeared] = React.useState(false);

  React.useLayoutEffect(() => {
    let rootNavigation = navigation;
    while (!rootNavigation.getState()?.routes.some(route => route.name === "(tabs)")) {
      const parent = rootNavigation.getParent();
      if (!parent) return;
      rootNavigation = parent;
    }

    return (rootNavigation as NativeStackNavigationProp<ParamListBase>).addListener("transitionEnd", event => {
      if (!event.data.closing) setTabsAppeared(true);
    });
  }, [navigation]);

  const consentChecked = React.useRef(false);

  React.useEffect(() => {
    if (Platform.OS !== "ios") {
      return;
    }
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") {
        scheduleMagicIndex(3000, { respectDebounce: true, reason: "foreground" });
      }
    });
    return () => subscription.remove();
  }, []);

  React.useEffect(() => {
    if (!focused || !tabsAppeared || !account) {
      return;
    }

    let cancelled = false;
    (async () => {
      if (!consentChecked.current) {
        const consent = await checkConsent();
        if (cancelled) return;
        consentChecked.current = true;
        if (!consent.given) {
          router.push("../consent");
          return;
        }
      }

      if (!welcomeModalSeen) {
        mutateSettings("personalization", { welcomeModalSeen: true });
        router.navigate("/(modals)/welcome");
        return;
      }

      if (!homeSynced) {
        return;
      }
      if (shouldShowMagicSetup(account.id)) {
        router.navigate("/(modals)/magic-setup");
      } else {
        ensureMagicIndex(account.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [focused, tabsAppeared, account, welcomeModalSeen, homeSynced, mutateSettings, router]);

  const { courses } = useTimetableWidgetData();
  const timetableTitle = useTimetableWidgetTitle(courses);

  const { currentPeriod } = usePeriodsData();
  const { grades, history, averages, refresh: refreshGrades } = useGradesData(currentPeriod);

  const [refreshing, setRefreshing] = React.useState(false);
  const handleRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
      // The grades widget keeps its own cache, the timetable reads the database.
      await refreshGrades();
    } finally {
      setRefreshing(false);
    }
  }, [refresh, refreshGrades]);
  const gradesWidgetHidden = grades.length === 0;

  const magicEnabled = useExperiment("magic");
  const magicPhase = useMagicIndexStore(state => state.phase);
  const magicWorking = isMagicWorking(magicPhase);
  const magicVisible = Platform.OS === "ios" && magicEnabled && (magicWorking || magicPhase === "error");
  const renderMagic = React.useCallback(() => <MagicStatusWidget />, []);

  const renderTimeTable = React.useCallback(() => <HomeTimeTableWidget courses={courses} />, [courses]);
  const renderGrades = React.useCallback(
    () => <GradesWidget history={history} averages={averages} />,
    [history, averages]
  );
  const data: HomeWidgetItem[] = React.useMemo(() => [
    {
      icon: <Papicons name={"Sparkles"} />,
      title: t("Magic_Status_Title"),
      redirect: magicWorking ? "(modals)/magic-setup" : "(modals)/magic-status",
      hidden: !magicVisible,
      render: renderMagic
    },
    {
      icon: <Papicons name={"Calendar"} />,
      title: timetableTitle,
      redirect: "(tabs)/calendar",
      hidden: courses.length === 0,
      render: renderTimeTable
    },
    {
      icon: <Papicons name={"Grades"} />,
      title: t("Home_Widget_Grades_Average"),
      redirect: "(tabs)/grades",
      hidden: gradesWidgetHidden,
      render: renderGrades
    }
  ], [courses.length, gradesWidgetHidden, magicVisible, magicWorking, renderGrades, renderMagic, renderTimeTable, timetableTitle]);

  const visibleWidgets = React.useMemo(
    () => data.filter(item => !item.hidden && (!item.dev || __DEV__)),
    [data]
  );
  const allWidgetsHidden = visibleWidgets.length === 0;

  return (
    <>
      <Wallpaper />
      <HomeTopBar loading={syncing} />
      {focused && <StatusBar animated barStyle={'light-content'} />}
      <HomeViewContainer key={"home"}>
        <FlatList
          renderItem={({ item }) => (
            <Reanimated.View layout={Animation(LinearTransition, "list")}>
              <HomeWidget item={item} />
            </Reanimated.View>
          )}
          keyExtractor={(item) => item.title}
          ListHeaderComponent={<HomeHeader />}
          style={{ flex: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#fff" progressViewOffset={topBarHeight} />}
          contentContainerStyle={{
            paddingBottom: Platform.OS === 'ios' ? bottomTabBarHeight : 16,
            flexGrow: 1,
            gap: 12,
            marginTop: 6,
            width: '100%',
            maxWidth: 700,
            marginHorizontal: 'auto',
            paddingHorizontal: 16,
          }}
          data={visibleWidgets}
          ListFooterComponent={
            <View style={{ gap: 12 }}>
              {allWidgetsHidden && <HomeEmptyState />}
            </View>
          }
        />
      </HomeViewContainer>
    </>
  );
};

const HomeEmptyState = React.memo(() => (
  <Dynamic animated key="home-widgets:empty" style={{ width: "100%" }}>
    <Stack hAlign="center" vAlign="center" flex padding={[22, 16]} gap={2} style={{ width: "100%" }}>
      <Icon papicon opacity={0.5} size={32} style={{ marginBottom: 3 }}>
        <Papicons name={"Ghost"} />
      </Icon>
      <Typography variant="h4" color="text" align="center">
        {t("Home_Widgets_Empty_Title")}
      </Typography>
      <Typography variant="body2" color="secondary" align="center">
        {t("Home_Widgets_Empty_Description")}
      </Typography>
    </Stack>
  </Dynamic>
));
HomeEmptyState.displayName = "HomeEmptyState";

const HomeViewContainer = ({ children }) => {
  const insets = useSafeAreaInsets();

  return (
    <MaskedView
      maskElement={
        <View style={{ flex: 1, backgroundColor: 'transparent' }}>
          <LinearGradient
            colors={['#ff000022', 'white']}
            locations={[0.5, 1]}
            style={{ height: insets.top + 68 }}
          />
          <View style={{ flex: 1, backgroundColor: 'white' }} />
        </View>
      }
      style={{ flex: 1 }}
    >
      <SafeAreaView style={{ flex: 1 }} edges={["left", "right"]}>
      {children}
      </SafeAreaView>
    </MaskedView>
  )
}

const HomeScreenWithBoundary = () => (
  <MainTabErrorBoundary>
    <HomeScreen />
  </MainTabErrorBoundary>
);

export default HomeScreenWithBoundary;
