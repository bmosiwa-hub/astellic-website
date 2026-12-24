/**
 * The two tasks scheduled in the owner's Claude app, as shown on the Scheduled
 * page. The times are kept in that app, so change them here too if they change.
 * Hours are Central Africa time (UTC+2 all year).
 */
export const SCHEDULE = {
  drafts: { hours: [8, 11, 14, 17, 20], weekday: null, when: "Every day at 08:00, 11:00, 14:00, 17:00 and 20:00", quietHours: 26 },
  search: { hours: [8], weekday: 1, when: "Every Monday at 08:00", quietHours: 8 * 24 },
} as const;

export type ScheduledTask = keyof typeof SCHEDULE;

const HOUR = 3_600_000;

/** The next time the task is set to run after `now`. */
export function nextRun(task: ScheduledTask, now: Date): Date {
  const { hours, weekday } = SCHEDULE[task];
  // Shifted so that the UTC fields read as Central Africa time.
  const local = new Date(now.getTime() + 2 * HOUR);
  for (let day = 0; day <= 7; day++) {
    for (const h of hours) {
      const t = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + day, h));
      if (t > local && (weekday === null || t.getUTCDay() === weekday)) return new Date(t.getTime() - 2 * HOUR);
    }
  }
  throw new Error("No scheduled time found");
}

/** Whether the task has been silent for longer than its schedule allows. */
export const isQuiet = (task: ScheduledTask, seenAt: Date, now: Date): boolean => now.getTime() - seenAt.getTime() > SCHEDULE[task].quietHours * HOUR;
