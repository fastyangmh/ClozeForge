export type BackupSchedule = {
  enabled: boolean;
  startedAt: number | null;
  lastExport: number | null;
};
export type ScheduleChange = { enabled: boolean } | { lastExport: number };

export function newSchedule(
  documents: readonly { createdAt: number }[] = [],
): BackupSchedule {
  const startedAt = documents.reduce<number | null>(
    (first, doc) => Math.min(first ?? doc.createdAt, doc.createdAt),
    null,
  );
  return { enabled: true, startedAt, lastExport: null };
}

export const reminderInterval = 30 * 24 * 60 * 60 * 1000;
export function backupDue(schedule: BackupSchedule, now: number) {
  const from = schedule.lastExport ?? schedule.startedAt;
  return schedule.enabled && from !== null && now - from >= reminderInterval;
}

export function startSchedule(schedule: BackupSchedule, now: number) {
  return schedule.startedAt === null
    ? { ...schedule, startedAt: now }
    : schedule;
}

export function changeSchedule(
  schedule: BackupSchedule,
  change: ScheduleChange,
): BackupSchedule {
  if ("enabled" in change) return { ...schedule, enabled: change.enabled };
  // A late confirmation in another tab cannot rewind the date.
  return {
    ...schedule,
    lastExport: Math.max(schedule.lastExport ?? 0, change.lastExport),
  };
}

export function restoredSchedule(
  documents: readonly { createdAt: number }[],
  previous: BackupSchedule | undefined,
  enabled = true,
): BackupSchedule {
  return {
    ...newSchedule(documents),
    enabled,
    lastExport: previous?.lastExport ?? null,
  };
}
