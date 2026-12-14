import { Link } from "expo-router";
import { t } from "i18next";
import React, { useMemo, useRef } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { getCourseRouteId } from '@/database/useTimetable';
import { Course as SharedCourse, CourseStatus } from "@/services/shared/timetable";
import { TransportStorage } from "@/stores/account/types";
import Course from "@/ui/components/Course";
import SafeHorizontalView from "@/ui/components/SafeHorizontalView";
import { Colors, getSubjectColor } from "@/utils/subjects/colors";
import { getSubjectName } from '@/utils/subjects/name';

import { EmptyCalendar } from './EmptyCalendar';

interface CalendarDayProps {
  dayDate: Date;
  /**
   * Width of one page of the pager. Handed down rather than read off the window:
   * on iPad the tab bar becomes a sidebar, so the screen is narrower than the
   * window it sits in.
   */
  width: number;
  courses: SharedCourse[];
  isRefreshing: boolean;
  onRefresh: () => void;
  colors: { primary: string, background: string };
  topInset?: number;
  tabBarHeight: number;
  transportInfo?: TransportStorage;
  /** The timetable could not be loaded: an empty day means "unknown", not "free". */
  hasError?: boolean;
}

function areCoursesEquivalent(a: SharedCourse[], b: SharedCourse[]) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i++) {
    const left = a[i];
    const right = b[i];
    if (
      left.id !== right.id ||
      left.from?.getTime?.() !== right.from?.getTime?.() ||
      left.to?.getTime?.() !== right.to?.getTime?.() ||
      left.status !== right.status ||
      left.customStatus !== right.customStatus ||
      left.room !== right.room ||
      left.teacher !== right.teacher ||
      left.subject !== right.subject ||
      left.backgroundColor !== right.backgroundColor
    ) {
      return false;
    }
  }

  return true;
}

export const CalendarDay = React.memo(({ dayDate, width, courses, isRefreshing, onRefresh, colors, topInset = 0, tabBarHeight, transportInfo, hasError = false }: CalendarDayProps) => {
  // Cache to preserve event object identity by id
  const eventCache = useRef<{ [id: string]: any }>({});

  // Shallow compare function
  function shallowEqual(objA: any, objB: any) {
    if (objA === objB) { return true; }
    if (!objA || !objB) { return false; }
    const keysA = Object.keys(objA);
    const keysB = Object.keys(objB);
    if (keysA.length !== keysB.length) { return false; }
    for (const key of keysA) {
      if (objA[key] !== objB[key]) { return false; }
    }
    return true;
  }

  const dayEvents = useMemo(() => {
    const cache = eventCache.current;
    const next: { [id: string]: any } = {};
    const result = (courses ?? []).map(ev => {
      if (cache[ev.id] && shallowEqual(ev, cache[ev.id])) {
        next[ev.id] = cache[ev.id];
        return cache[ev.id];
      }
      next[ev.id] = ev;
      return ev;
    });
    eventCache.current = next;
    return result;
  }, [courses]);

  const threshold = 30;

  const enrichedEvents = useMemo(() => {
    if (!dayEvents || dayEvents.length === 0) {return dayEvents;}
    const result: any[] = [];

    // Add separator between events
    for (let i = 0; i < dayEvents.length; i++) {
      result.push(dayEvents[i]);
      if (i < dayEvents.length - 1) {
        const current = dayEvents[i];
        const next = dayEvents[i + 1];
        if (current.to && next.from) {
          const diffMinutes =
            (next.from.getTime() - current.to.getTime()) / (1000 * 60);
          if (diffMinutes > threshold) {
            result.push({
              id: `separator-${current.id}-${next.id}`,
              type: "separator" as any,
              from: new Date(current.to),
              to: new Date(next.from),
            });
          }
        }
      }
    }

    return result;
  }, [dayEvents]);

  const isEmpty = enrichedEvents.length === 0;

  return (
    <View style={{ width, flex: 1 }}>
      <FlatList
        data={enrichedEvents}
        style={styles.container}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingTop: topInset + 12,
          paddingBottom: tabBarHeight + 12,
          gap: 4,
          ...(isEmpty ? { alignItems: "center" } : {}),
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            progressBackgroundColor={colors.background}
          />
        }
        keyExtractor={item => item.id || `${item.type}-${item.from || item.targetTime}`}
        ListEmptyComponent={
          <SafeHorizontalView base={12}>
            <EmptyCalendar hasError={hasError} />
          </SafeHorizontalView>
        }
        renderItem={({ item }: { item: SharedCourse }) => {
          if ((item as any).type === "separator") {
            return (
              <SafeHorizontalView base={12}>
                <Course
                  id={item.id}
                  name="Pause"
                  variant="separator"
                  start={Math.floor(item.from.getTime() / 1000)}
                  end={Math.floor(item.to.getTime() / 1000)}
                  showTimes={false}
                />
              </SafeHorizontalView>
            );
          }

          return (
            <SafeHorizontalView base={12}>
              <Link
                href={{
                  pathname: "/(modals)/course/[id]",
                  params: { id: getCourseRouteId(item) },
                }}
                asChild
              >
                <Link.Preview />
                <Link.Trigger>
                  <Course
                    id={item.id}
                    name={getSubjectName(item.subject)}
                    teacher={item.teacher}
                    room={item.room}
                    color={getSubjectColor(item.subject) || Colors[0]}
                    status={{
                      label: item.customStatus
                        ? item.customStatus
                        : getStatusText(item.status),
                      canceled: item.status === CourseStatus.CANCELED,
                    }}
                    variant="primary"
                    start={Math.floor(item.from.getTime() / 1000)}
                    end={Math.floor(item.to.getTime() / 1000)}
                    readonly={!!item.createdByAccount}
                  />
                </Link.Trigger>
              </Link>
            </SafeHorizontalView>
          );
        }}
      />
    </View>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.dayDate.getTime() === nextProps.dayDate.getTime() &&
    prevProps.width === nextProps.width &&
    prevProps.isRefreshing === nextProps.isRefreshing &&
    prevProps.hasError === nextProps.hasError &&
    prevProps.onRefresh === nextProps.onRefresh &&
    prevProps.tabBarHeight === nextProps.tabBarHeight &&
    prevProps.topInset === nextProps.topInset &&
    areCoursesEquivalent(prevProps.courses, nextProps.courses)
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export function getStatusText(status?: CourseStatus): string {
  switch (status) {
  case CourseStatus.ONLINE:
    return t("Online_Course")
  case CourseStatus.EDITED:
    return t("Edited_Course")
  case CourseStatus.CANCELED:
    return t("Canceled_Course")
  case CourseStatus.EVALUATED:
    return t("Evaluated_Course")
  default:
    return ""
  }
}
