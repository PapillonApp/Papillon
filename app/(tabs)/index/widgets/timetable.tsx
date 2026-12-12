import { Link } from "expo-router";
import React from 'react';
import { FlatList } from "react-native";

import { Course as SharedCourse, CourseStatus } from "@/services/shared/timetable";
import Course from "@/ui/components/Course";
import { getSubjectColor } from "@/utils/subjects/colors";
import { getSubjectName } from "@/utils/subjects/name";
import { getStatusText } from '../../calendar/components/CalendarDay';
import { getCourseRouteId } from '@/database/useTimetable';

const HomeTimeTableWidget = React.memo(({ courses }: { courses: SharedCourse[] }) => {

  if (courses.length === 0) {
    return null;
  }

  return (
    <FlatList
      scrollEnabled={false}
      data={courses.slice(0, 3)}
      style={{ width: "100%", paddingHorizontal: 10, paddingBottom: 4 }}
      renderItem={({ item }) => (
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
              key={item.id}
              id={item.id}
              name={getSubjectName(item.subject)}
              teacher={item.teacher}
              room={item.room}
              color={getSubjectColor(item.subject)}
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
              compact={true}
            />
          </Link.Trigger>
        </Link>
      )}
    />
  );
});

export default HomeTimeTableWidget;
