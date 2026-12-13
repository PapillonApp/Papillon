import { dayKeyOf, daysBetween, startOfDay } from "./dates";

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_CHUNK = 15;
const HORIZON_DAYS = 14;
const REVISION_SPREAD_DAYS = 3;

export type PlanTaskInput = {
  nodeKey: string;
  label: string;
  subjectKey: string;
  minutes: number;
  dueAt: number;
  kind: "homework" | "revision";
  priority: number;
};

export type PlannedTask = Omit<PlanTaskInput, "priority" | "minutes"> & { minutes: number; late: boolean };

export type PlanDay = {
  key: string;
  date: number;
  capacity: number;
  planned: number;
  overload: boolean;
  tasks: PlannedTask[];
};

export function dayCapacity(date: number, load: number, now: Date): number {
  const day = new Date(date);
  const weekend = day.getDay() === 0 || day.getDay() === 6;
  const base = Math.max(20, (weekend ? 120 : 75) - load * 0.4);
  if (startOfDay(date) !== startOfDay(now)) {
    return Math.round(base);
  }
  const hour = now.getHours() + now.getMinutes() / 60;
  if (hour >= 21.5) {
    return 0;
  }
  return Math.round(hour < 16 ? base : (base * (21.5 - hour)) / 5.5);
}

export function planStudy(tasks: PlanTaskInput[], loads: Map<string, number>, now: Date): PlanDay[] {
  const today = startOfDay(now);
  const days: PlanDay[] = Array.from({ length: HORIZON_DAYS }, (_, offset) => {
    const date = today + offset * DAY_MS;
    const key = dayKeyOf(date);
    return { key, date, capacity: dayCapacity(date, loads.get(key) ?? 0, now), planned: 0, overload: false, tasks: [] };
  });

  const place = (day: PlanDay, task: PlanTaskInput, minutes: number, late: boolean) => {
    const existing = day.tasks.find(item => item.nodeKey === task.nodeKey);
    if (existing) {
      existing.minutes += minutes;
    } else {
      day.tasks.push({
        nodeKey: task.nodeKey,
        label: task.label,
        subjectKey: task.subjectKey,
        dueAt: task.dueAt,
        kind: task.kind,
        minutes,
        late,
      });
    }
    day.planned += minutes;
    if (day.planned > day.capacity) {
      day.overload = true;
    }
  };

  const ordered = [...tasks]
    .filter(task => task.minutes > 0 && daysBetween(today, task.dueAt) <= HORIZON_DAYS)
    .sort((a, b) => a.dueAt - b.dueAt || b.priority - a.priority);

  for (const task of ordered) {
    const lastIndex = daysBetween(today, task.dueAt) - 1;
    if (lastIndex < 0) {
      place(days[0], task, task.minutes, true);
      continue;
    }
    const firstIndex = task.kind === "revision" ? Math.max(0, lastIndex - REVISION_SPREAD_DAYS + 1) : 0;
    const window = days.slice(firstIndex, Math.min(lastIndex, days.length - 1) + 1);
    let remaining = task.minutes;

    if (task.kind === "revision") {
      const share = Math.max(MIN_CHUNK, Math.ceil(remaining / window.length / 5) * 5);
      for (const day of window) {
        const minutes = Math.min(remaining, share);
        if (minutes > 0) {
          place(day, task, minutes, false);
          remaining -= minutes;
        }
      }
    } else {
      for (const day of window) {
        const free = day.capacity - day.planned;
        if (free < MIN_CHUNK && free < remaining) {
          continue;
        }
        const minutes = Math.min(remaining, Math.max(free, MIN_CHUNK));
        place(day, task, minutes, false);
        remaining -= minutes;
        if (remaining <= 0) {
          break;
        }
      }
    }

    if (remaining > 0) {
      place(window[window.length - 1] ?? days[0], task, remaining, false);
    }
  }

  return days.filter(day => day.tasks.length > 0 || day.capacity > 0);
}
