/**
 * Canonical APEX Task Status codes matching APEXApp/Models/APEX_M_TaskStatus.cs & F_Color.cs.
 * 0 = Complete, 1 = New, 2 = Start, 3 = Checked, 4 = ReChecked, 5 = Hold
 */
export const TASK_STATUS = {
  COMPLETE: 0,
  NEW: 1,
  START: 2,
  CHECKED: 3,
  RECHECKED: 4,
  HOLD: 5,
} as const;

export const TASK_STATUS_META: Record<number, { name: string; color: string }> = {
  0: { name: 'Complete', color: '#15803D' },
  1: { name: 'New', color: '#22C55E' },
  2: { name: 'Start', color: '#7E22CE' },
  3: { name: 'Checked', color: '#C2410C' },
  4: { name: 'ReChecked', color: '#1D4ED8' },
  5: { name: 'Hold', color: '#DC2626' },
};

export function normalizeTaskStatus(rawStatus: number | null | undefined): number {
  if (rawStatus === null || rawStatus === undefined) return TASK_STATUS.NEW;
  // Safe fallback if any test record was written with legacy 6
  if (rawStatus === 6) return TASK_STATUS.HOLD;
  if (rawStatus >= 0 && rawStatus <= 5) return rawStatus;
  return TASK_STATUS.NEW;
}

export function getTaskStatusName(status: number): string {
  return TASK_STATUS_META[normalizeTaskStatus(status)]?.name ?? 'New';
}

export function getTaskStatusColor(
  status: number,
  customColors?: { category?: string; code?: string; status?: string; hex: string }[]
): string {
  const norm = normalizeTaskStatus(status);
  if (customColors && customColors.length > 0) {
    const match = customColors.find(
      (c) =>
        (c.category === 'task' && c.code === String(norm)) ||
        (c.status && c.status.toLowerCase() === getTaskStatusName(norm).toLowerCase())
    );
    if (match?.hex) return match.hex;
  }
  return TASK_STATUS_META[norm]?.color ?? '#6B7280';
}

export const TASK_STATUS_LIST = Object.entries(TASK_STATUS_META).map(([code, meta]) => ({
  code: Number(code),
  ...meta,
}));

export const USER_STATUS_COLORS: Record<string, string> = {
  Free: '#2E7D32',
  Busy: '#C62828',
  Leave: '#FB8C00',
  Offline: '#607D8B',
  Delete: '#616161',
  online: '#2E7D32',
  busy: '#C62828',
  away: '#FB8C00',
  dnd: '#7E22CE',
  offline: '#607D8B',
};
