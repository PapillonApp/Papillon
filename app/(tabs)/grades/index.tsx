import React, { useCallback, useMemo, useState } from 'react';
import { Link, Stack, useTheme } from 'expo-router';
import { t } from 'i18next';
import { ArrowUpDown } from 'lucide-react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import i18n from '@/utils/i18n';
import { useLoadErrorAlert } from '@/hooks/useLoadErrorAlert';
import { useAccountStore } from '@/stores/account';
import { useSettingsStore } from '@/stores/settings';
import { allowAllAuthRetries } from '@/services/auth/coordinator';
import { getGradeDisplayScale, formatScoreForDisplay, formatGradeScoreForDisplay } from '@/utils/grades/scale';
import { getPeriodName, getPeriodNumber, isPeriodWithNumber } from '@/utils/services/periods';
import { getSubjectName } from '@/utils/subjects/name';
import { getSubjectEmoji } from '@/utils/subjects/emoji';
import { Grade, Period, Subject } from '@/services/shared/grade';

import { usePeriodsData } from './hooks/usePeriodsData';
import { useGradesData } from './hooks/useGradesData';
import Typography from '@/ui/new/Typography';
import Averages from './atoms/Averages';
import GradesEmptyState from './atoms/GradesEmptyState';
import GradesLoading from './atoms/GradesLoading';
import List from '@/ui/new/List';
import useResizable from '@/ui/utils/Resizable';
import CompactGrade from '@/ui/new/CompactGrade';
import { AndroidHeaderMenu } from '@/components/AndroidHeaderItems';
import { SafeAreaView } from 'react-native-safe-area-context';
import SafeHorizontalView, { SAFE_HORIZONTAL_EDGES } from '@/ui/components/SafeHorizontalView';

const isAndroid = Platform.OS === 'android';

type SortMethod = 'date' | 'alphabetical' | 'averages';

const getSortings = (): { value: SortMethod; label: string; sf: SFSymbol; papicon: string }[] => [
  { value: 'date', label: t('Grades_Sorting_Date'), sf: 'calendar', papicon: 'Calendar' },
  { value: 'averages', label: t('Grades_Sorting_Averages'), sf: 'chart.xyaxis.line', papicon: 'Grades' },
  { value: 'alphabetical', label: t('Grades_Sorting_Alphabetical'), sf: 'character', papicon: 'List' },
];

const periodTitle = (period: Period) => {
  const name = getPeriodName(period.name || '');
  return isPeriodWithNumber(period.name || '') ? `${name} ${getPeriodNumber(period.name || '')}` : name;
};

const periodSubtitle = (period: Period) =>
  `${period.start.toLocaleDateString(i18n.language, { month: 'short', year: 'numeric' })} - ${period.end.toLocaleDateString(i18n.language, { month: 'short', year: 'numeric' })}`;

const sortSubjects = (subjects: Subject[], method: SortMethod): Subject[] => {
  const copy = [...subjects];

  switch (method) {
    case 'alphabetical':
      copy.sort((a, b) => getSubjectName(a.name).localeCompare(getSubjectName(b.name)));
      break;
    case 'averages':
      copy.sort((a, b) => (b.studentAverage?.value ?? -1) - (a.studentAverage?.value ?? -1));
      break;
    default:
      copy.sort((a, b) => {
        const aDate = a.grades?.[0]?.givenAt?.getTime() ?? 0;
        const bDate = b.grades?.[0]?.givenAt?.getTime() ?? 0;
        return bDate - aDate;
      });
  }

  return copy;
};

const GradesView = () => {
  const displayScale = getGradeDisplayScale(useSettingsStore(state => state.personalization.gradesDisplayScale));
  const theme = useTheme();
  const resize = useResizable();
  const { width: screenWidth } = useWindowDimensions();

  const { periods, currentPeriod, setCurrentPeriod, refresh: refreshPeriods, loading: loadingPeriods, error: periodsError, failures: periodsFailures } = usePeriodsData();
  const { subjects, history, averages, isAverageServiceProvided, refresh: refreshGrades, loading: loadingGrades, error: gradesError, failures: gradesFailures } = useGradesData(currentPeriod);

  const loading = loadingPeriods || loadingGrades;
  const periodServiceId = useAccountStore(state =>
    state.accounts
      .find(account => account.id === state.lastUsedAccount)
      ?.services.find(service => service.id === currentPeriod?.createdByAccount)
      ?.serviceId
  );
  const relevantFailures = (gradesFailures.length > 0 ? gradesFailures : periodsFailures).filter(f =>
    periodServiceId === undefined || f.service === periodServiceId
  );
  const failure = relevantFailures[0];
  const hasError = Boolean(gradesError || periodsError || failure);

  useLoadErrorAlert({
    subject: "tes notes",
    error: gradesError ?? periodsError,
    failures: relevantFailures,
    hasData: subjects.length > 0,
  });

  const [sortMethod, setSortMethod] = useState<SortMethod>('date');
  const [searchText, setSearchText] = useState('');

  const handleRefresh = useCallback(async () => {
    allowAllAuthRetries();
    // Refresh periods first (a new one may have appeared), then the current period's grades.
    await refreshPeriods();
    await refreshGrades();
  }, [refreshPeriods, refreshGrades]);

  const sortedSubjects = useMemo(() => sortSubjects(subjects, sortMethod), [subjects, sortMethod]);

  const filteredSubjects = useMemo(() => {
    if (searchText.trim() === '') { return sortedSubjects; }

    const query = searchText.toLowerCase();
    return sortedSubjects.reduce<Subject[]>((acc, subject) => {
      const subjectMatches = getSubjectName(subject.name).toLowerCase().includes(query);

      if (subjectMatches) {
        acc.push(subject);
        return acc;
      }

      const matchingGrades = (subject.grades ?? []).filter(grade => grade.description?.toLowerCase().includes(query));
      if (matchingGrades.length > 0) {
        acc.push({ ...subject, grades: matchingGrades });
      }

      return acc;
    }, []);
  }, [sortedSubjects, searchText]);

  const sortings = useMemo(() => getSortings(), [i18n.language]);

  // 10 last grades (with subject in them (without grades))
  const recentGrades = useMemo(() => {
    const allGrades = subjects.flatMap(subject => (subject.grades ?? []).map(grade => ({ ...grade, subject })));
    allGrades.sort((a, b) => (b.givenAt?.getTime() ?? 0) - (a.givenAt?.getTime() ?? 0));
    return allGrades.slice(0, 10);
  }, [subjects]);

  const [isSearchbarFocused, setIsSearchbarFocused] = useState(false);

  return (
    <>
      <Stack.SearchBar
        onChangeText={(e) => setSearchText(e.nativeEvent.text)}
        placeholder={t('Grades_Search_Placeholder')}
        onFocus={() => setIsSearchbarFocused(true)}
        onBlur={() => setIsSearchbarFocused(false)}
        autoCapitalize="none"
        hideWhenScrolling={true}
      />

      {isAndroid ? (
        <Stack.Toolbar placement="left" asChild>
          <AndroidHeaderMenu
            icon="Calendar"
            accessibilityLabel={currentPeriod ? periodTitle(currentPeriod) : t('Grades_Periods_None')}
            actions={periods.map(period => ({
              id: period.id,
              title: periodTitle(period),
              subtitle: periodSubtitle(period),
              papicon: 'Calendar',
              state: currentPeriod?.id === period.id ? 'on' : 'off',
            }))}
            onPressAction={({ nativeEvent }) => {
              const period = periods.find(p => p.id === nativeEvent.event);
              if (period) {
                setCurrentPeriod(period);
              }
            }}
          />
        </Stack.Toolbar>
      ) : (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Menu>
            <Stack.Toolbar.Icon sf="calendar" />
            <Stack.Toolbar.Label>
              {currentPeriod ? periodTitle(currentPeriod) : t('Grades_Periods_None')}
            </Stack.Toolbar.Label>
            {periods.map(period => (
              <Stack.Toolbar.MenuAction
                key={period.id}
                isOn={currentPeriod?.id === period.id}
                icon={(isPeriodWithNumber(period.name || '') ? `${getPeriodNumber(period.name || '')}.calendar` : 'calendar') as SFSymbol}
                subtitle={periodSubtitle(period)}
                onPress={() => setCurrentPeriod(period)}
              >
                {periodTitle(period)}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      )}

      <Stack.Title asChild>
        <View style={[styles.titleContainer, { width: screenWidth - (isAndroid ? 72 : 140) }]}>
          <Typography variant="header" weight="semibold" numberOfLines={1}>
            {currentPeriod ? periodTitle(currentPeriod) : t('Tab_Grades')}
          </Typography>
        </View>
      </Stack.Title>

      {isAndroid ? (
        <Stack.Toolbar placement="right" asChild>
          <AndroidHeaderMenu
            icon={<ArrowUpDown size={22} color={String(theme.colors.text)} />}
            accessibilityLabel={t('Grades_Menu_SortBy')}
            actions={sortings.map(sorting => ({
              id: sorting.value,
              title: sorting.label,
              papicon: sorting.papicon,
              state: sortMethod === sorting.value ? 'on' : 'off',
            }))}
            onPressAction={({ nativeEvent }) => setSortMethod(nativeEvent.event as SortMethod)}
          />
        </Stack.Toolbar>
      ) : (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu>
            <Stack.Toolbar.Icon sf="arrow.up.arrow.down" />
            <Stack.Toolbar.Label>{t('Grades_Menu_SortBy')}</Stack.Toolbar.Label>
            {sortings.map(sorting => (
              <Stack.Toolbar.MenuAction
                key={sorting.value}
                isOn={sortMethod === sorting.value}
                icon={sorting.sf}
                onPress={() => setSortMethod(sorting.value)}
              >
                {sorting.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      )}

      <View style={{ flex: 1, backgroundColor: Platform.OS === 'ios' ? theme.colors.overground : theme.colors.background }}>
        <List
          style={{ flex: 1 }}
          safeHorizontalPadding={16}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={false} onRefresh={handleRefresh} />}
          numColumns={resize.isLarge ? 2 : 1}
          ListEmptyComponent={
            <SafeHorizontalView base={16}>
              {loading ? (
                <GradesLoading />
              ) : (
                <GradesEmptyState
                  hasError={hasError}
                  serviceName={failure?.displayName}
                  isSearching={searchText.trim() !== '' && subjects.length > 0}
                />
              )}
            </SafeHorizontalView>
          }
          ListHeaderComponent={(
            isSearchbarFocused ? <></> : (
              <View
                style={{
                  paddingVertical: 16,
                  gap: 12,
                }}>
                <SafeHorizontalView base={16}>
                  <Averages history={history} realAverage={isAverageServiceProvided ? averages.student?.value : undefined} color={theme.colors.primary} displayScale={displayScale} />
                </SafeHorizontalView>

                <FlatList
                  data={recentGrades}
                  renderItem={({ item: grade }) => (
                    <Link href={{ pathname: "/(tabs)/grades/[id]", params: { id: grade.id } }} asChild>
                      <Link.Preview />
                      <Link.Trigger>
                      <Link.AppleZoom>
                      <Pressable style={{ overflow: 'visible', margin: -24, padding: 24 }}>
                          <CompactGrade
                            grade={grade}
                            subject={grade.subject}
                          />
                      </Pressable>
                      </Link.AppleZoom>
                      </Link.Trigger>
                    </Link>
                  )}
                  showsHorizontalScrollIndicator={false}
                  ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
                  horizontal
                  // Edge spacers sized natively by the safe area, so the carousel stays full-bleed.
                  ListHeaderComponent={<SafeAreaView edges={{ left: SAFE_HORIZONTAL_EDGES.left }} style={{ paddingLeft: 16 }} />}
                  ListFooterComponent={<SafeAreaView edges={{ right: SAFE_HORIZONTAL_EDGES.right }} style={{ paddingRight: 16 }} />}
                  contentContainerStyle={{ paddingVertical: 24, overflow: 'visible' }}
                  style={{ overflow: 'visible', marginVertical: -24 }}
                />
              </View>
            )
          )}
        >
          {filteredSubjects.map(subject => {
            const subjectAverage = formatGradeScoreForDisplay(subject.studentAverage, subject.outOf, displayScale);

            return (
              <List.Section key={subject.id} id={subject.id}>
                <List.SectionTitle id={`${subject.id}-title`}>
                  <Link
                    href={{
                      pathname: "/(tabs)/grades/subject/[id]",
                      params: { id: subject.id, period: currentPeriod?.id },
                    }}
                    asChild
                  >
                    <Link.Preview />
                    <Link.Trigger>
                      <Pressable
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          paddingVertical: 2,
                        }}
                      >
                        <Typography variant="h4" style={{ marginTop: 0 }} inset>
                          {getSubjectEmoji(subject.name)}
                        </Typography>

                        <Typography
                          style={{ flex: 1 }}
                          variant="title"
                          numberOfLines={1}
                          weight="semibold"
                          color="textPrimary"
                        >
                          {getSubjectName(subject.name)}
                        </Typography>

                        <View
                          style={{
                            alignItems: "flex-end",
                            flexDirection: "row",
                            gap: 1,
                          }}
                        >
                          <Typography
                            variant="h5"
                            weight="semibold"
                            color="textSecondary"
                          >
                            {subjectAverage.value}
                          </Typography>
                          {subjectAverage.denominator !== "" && (
                            <Typography variant="caption" color="textSecondary">
                              {subjectAverage.denominator}
                            </Typography>
                          )}
                        </View>
                      </Pressable>
                    </Link.Trigger>
                  </Link>
                </List.SectionTitle>

                {(subject.grades ?? []).map((grade: Grade) => {
                  const score = grade.studentScore;
                  const isUsable =
                    score && !score.disabled && typeof score.value === "number";
                  const formattedScore = isUsable
                    ? formatScoreForDisplay(
                        score!.value,
                        grade.outOf?.value ?? 20,
                        displayScale
                      )
                    : undefined;

                  return (
                    <List.Item
                      key={grade.id}
                      id={grade.id}
                      href={{
                        pathname: "/(tabs)/grades/[id]",
                        params: { id: grade.id },
                      }}
                      preview
                    >
                      <View
                        style={{ flex: 1, flexDirection: "column", gap: 1 }}
                      >
                        <Typography
                          numberOfLines={1}
                          weight="semibold"
                          variant="title"
                        >
                          {grade.description ||
                            t("Grade_NoDescription", {
                              subject: getSubjectName(subject.name),
                            })}
                        </Typography>
                        {grade.givenAt && (
                          <Typography
                            numberOfLines={1}
                            variant="subtitle"
                            color="textSecondary"
                          >
                            {grade.givenAt.toLocaleDateString(i18n.language, {
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })}
                          </Typography>
                        )}
                      </View>

                      <List.Trailing>
                        <View
                          style={{
                            alignItems: "flex-end",
                            flexDirection: "row",
                            gap: 1,
                          }}
                        >
                          <Typography weight="semibold" variant="h4">
                            {formattedScore
                              ? formattedScore.value.toFixed(2)
                              : (score?.status ?? "N/A")}
                          </Typography>
                          {formattedScore && formattedScore.denominator && (
                            <Typography
                              variant="subtitle"
                              color="textSecondary"
                            >
                              {formattedScore.denominator}
                            </Typography>
                          )}
                        </View>
                      </List.Trailing>
                    </List.Item>
                  );
                })}
              </List.Section>
            );
          })}
        </List>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  titleContainer: {
    height: 44,
    // Android headers align their title to the leading edge; iOS centers it.
    alignItems: isAndroid ? 'flex-start' : 'center',
    paddingHorizontal: isAndroid ? 10 : 0,
    justifyContent: 'center',
  },
  titleSubtitle: {
    marginTop: -2,
  },
});

export default GradesView;
