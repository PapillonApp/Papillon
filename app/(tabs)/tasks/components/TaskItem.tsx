import React, { memo, useMemo } from 'react';
import { Platform } from 'react-native';
import Reanimated from 'react-native-reanimated';

import { Homework } from "@/services/shared/homework";
import Task from "@/ui/components/Task";
import { PapillonAppearIn, PapillonAppearOut } from '@/ui/utils/Transition';
import { getSubjectName } from "@/utils/subjects/name";
import { getSubjectEmoji } from "@/utils/subjects/emoji";
import { getSubjectColor } from "@/utils/subjects/colors";
import { useMagicPrediction } from '../hooks/useMagicPrediction';
import { Link } from 'expo-router';
import { getHomeworkRouteId } from '@/database/useHomework';

interface TaskItemProps {
  item: Homework;
  index: number;
  fromCache?: boolean;
  /** Off for rows the week pager mounts off-screen — nobody sees them appear. */
  animated?: boolean;
  setAsDone: (item: Homework, done: boolean) => void;
}

const TaskItem = memo(
  ({
    item,
    animated = true,
    setAsDone
  }: TaskItemProps) => {
    const cleanContent = useMemo(() => item.content.replace(/<[^>]*>/g, ""), [item.content]);
    const magic = useMagicPrediction(cleanContent);

    return (
      <Reanimated.View
        style={{ marginBottom: 10 }}
        entering={animated && Platform.OS === "ios" ? PapillonAppearIn : undefined}
        exiting={animated && Platform.OS === "ios" ? PapillonAppearOut : undefined}
      >
        <Link
          href={{
            pathname: "/(tabs)/tasks/[id]",
            params: { id: getHomeworkRouteId(item) },
          }}
          asChild
        >
          <Link.Preview />
          <Link.Trigger>
            <Task
              subject={getSubjectName(item.subject)}
              emoji={getSubjectEmoji(item.subject)}
              title={""}
              color={getSubjectColor(item.subject)}
              description={item.content}
              date={new Date(item.dueDate)}
              completed={item.isDone}
              hasAttachments={item.attachments.length > 0}
              isCustom={item.custom}
              magic={magic}
              onToggle={() => setAsDone(item, !item.isDone)}
            />
          </Link.Trigger>
        </Link>
      </Reanimated.View>
    );
  }
);

TaskItem.displayName = "TaskItem";
export default TaskItem;
