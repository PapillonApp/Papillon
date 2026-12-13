import { Papicons } from "@getpapillon/papicons";
import { router } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import React, { useMemo } from "react";

import { Bar, devIntro, DevPage, devRow, formatDay } from "@/components/magic-dev/shared";
import { useMagicEntities } from "@/database/useMagicIndex";
import List from "@/ui/new/List";
import Typography from "@/ui/new/Typography";
import { dayKeyOf } from "@/utils/magic/index/dates";
import { PlannedTask } from "@/utils/magic/index/planner";

const OVERLOAD = "#C50017";

export default function MagicPlan() {
  const { colors } = useTheme();
  const muted = String(colors.text) + "88";
  const plans = useMagicEntities("plan");
  const days = useMagicEntities("day");
  const student = useMagicEntities("student")[0];

  const dayByKey = useMemo(() => new Map(days.map(day => [day.title, day])), [days]);
  const ordered = useMemo(() => [...plans].sort((a, b) => (a.date ?? 0) - (b.date ?? 0)), [plans]);
  const studentPayload = (student?.payload ?? {}) as Record<string, unknown>;

  return (
    <DevPage>
      {devIntro("Le travail réparti jour par jour avant chaque échéance, avec la capacité estimée selon la charge de la journée.")}
      {student ? (
        <List.Section>
          <List.SectionTitle>
            <Papicons name="User" color={muted} />
            <List.Label>Vue d'ensemble</List.Label>
          </List.SectionTitle>
          {devRow("Travail sur 7 jours", `${studentPayload.workloadMinutesNextWeek ?? 0} min`)}
          {devRow("Jours chargés", (studentPayload.busyDays as string[] | undefined)?.join(", ") || "aucun")}
          {devRow("Matières fragiles", studentPayload.fragileSubjects)}
          {devRow("Matières fortes", studentPayload.strongSubjects)}
          {devRow("Devoirs faits à temps", studentPayload.homeworkDoneRate !== undefined ? `${Math.round(Number(studentPayload.homeworkDoneRate) * 100)} %` : undefined)}
          {devRow("Doublons détectés", studentPayload.duplicates)}
        </List.Section>
      ) : null}

      {ordered.length === 0 ? (
        <List.View>
          <Typography variant="body2" color="textSecondary" align="center">
            Pas encore de plan : lance une analyse.
          </Typography>
        </List.View>
      ) : null}

      {ordered.map(plan => {
        const payload = plan.payload as { capacity: number; planned: number; tasks: PlannedTask[] };
        const day = dayByKey.get(dayKeyOf(plan.date ?? 0));
        const dayPayload = (day?.payload ?? {}) as { load?: number; courseMinutes?: number; evaluations?: string[]; endsEarly?: boolean };
        return (
          <List.Section key={plan.nodeKey} id={plan.nodeKey}>
            <List.SectionTitle>
              <Papicons name="Calendar" color={plan.status === "overload" ? OVERLOAD : muted} />
              <List.Label>{formatDay(plan.date)}</List.Label>
            </List.SectionTitle>
            <List.Item>
              <Typography variant="action" style={plan.status === "overload" ? { color: OVERLOAD } : undefined}>
                {`${payload.planned} / ${payload.capacity} min de travail`}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {[
                  dayPayload.load !== undefined ? `charge ${dayPayload.load}/100` : undefined,
                  dayPayload.courseMinutes ? `${Math.round(dayPayload.courseMinutes / 60)} h de cours` : undefined,
                  dayPayload.evaluations?.length ? `${dayPayload.evaluations.length} éval.` : undefined,
                  dayPayload.endsEarly ? "finit plus tôt" : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ") || "pas de cours"}
              </Typography>
              <Bar value={payload.planned} max={Math.max(payload.capacity, payload.planned)} color={plan.status === "overload" ? OVERLOAD : undefined} />
            </List.Item>
            {payload.tasks.map(task => (
              <List.Item key={`${plan.nodeKey}-${task.nodeKey}`} onPress={() => router.push({ pathname: "/(dev)/magic-node", params: { key: task.nodeKey } })}>
                <Typography variant="action" numberOfLines={2}>{`${task.kind === "revision" ? "📖" : "✏️"} ${task.label}`}</Typography>
                <Typography variant="body2" color="textSecondary">
                  {[`${task.minutes} min`, task.subjectKey, `pour ${formatDay(task.dueAt)}`, task.late ? "en retard" : undefined].filter(Boolean).join(" · ")}
                </Typography>
              </List.Item>
            ))}
          </List.Section>
        );
      })}
    </DevPage>
  );
}
