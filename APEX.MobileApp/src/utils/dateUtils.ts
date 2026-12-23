/**
 * Workday date & hour calculation utilities matching APEXApp/Functions/F_Date.cs.
 * Workday schedule: Morning 08:30–12:30 (4.0h) + Afternoon 13:30–17:30 (4.0h) = 8.0h/day.
 */

const MORNING_START_MIN = 8 * 60 + 30;   // 08:30
const MORNING_END_MIN = 12 * 60 + 30;    // 12:30
const AFTERNOON_START_MIN = 13 * 60 + 30; // 13:30
const AFTERNOON_END_MIN = 17 * 60 + 30;   // 17:30

export function isWeekendDate(d: Date): boolean {
  const day = d.getDay();
  return day === 0 || day === 6;
}

function overlapMinutes(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const s = Math.max(aStart, bStart);
  const e = Math.min(aEnd, bEnd);
  return e > s ? e - s : 0;
}

/**
 * Computes working hours between start and end timestamps (matching F_Date.WorkHours).
 */
export function workHours(startIso: string | Date, endIso: string | Date, includeWeekend = false): number {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;

  let totalMinutes = 0;
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const lastDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  while (cur <= lastDay) {
    if (includeWeekend || !isWeekendDate(cur)) {
      const dayStartMs = cur.getTime();
      const sMin = Math.max(0, (start.getTime() - dayStartMs) / 60000);
      const eMin = Math.min(24 * 60, (end.getTime() - dayStartMs) / 60000);
      if (eMin > sMin) {
        totalMinutes += overlapMinutes(sMin, eMin, MORNING_START_MIN, MORNING_END_MIN);
        totalMinutes += overlapMinutes(sMin, eMin, AFTERNOON_START_MIN, AFTERNOON_END_MIN);
      }
    }
    cur.setDate(cur.getDate() + 1);
  }

  return Math.round((totalMinutes / 60) * 100) / 100;
}

/**
 * Computes net working hours between start and end timestamps after subtracting
 * any overlapping excluded intervals (e.g. checkOnly child tasks).
 */
export function calcNetWorkHours(
  startIso: string | Date,
  endIso: string | Date,
  excludeSpans: Array<{ start: string | Date; end: string | Date }>,
  includeWeekend = false
): number {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;

  let intervals: Array<{ start: Date; end: Date }> = [{ start, end }];
  for (const ex of excludeSpans) {
    const cFrom = new Date(ex.start);
    const cTo = new Date(ex.end);
    if (isNaN(cFrom.getTime()) || isNaN(cTo.getTime()) || cTo <= cFrom) continue;
    const next: Array<{ start: Date; end: Date }> = [];
    for (const iv of intervals) {
      if (cTo <= iv.start || cFrom >= iv.end) {
        next.push(iv);
      } else {
        if (cFrom > iv.start) next.push({ start: iv.start, end: cFrom });
        if (cTo < iv.end) next.push({ start: cTo, end: iv.end });
      }
    }
    intervals = next;
  }

  const sum = intervals.reduce((acc, iv) => acc + workHours(iv.start, iv.end, includeWeekend), 0);
  return Math.round(sum * 100) / 100;
}

/**
 * Adds working hours to a timestamp, skipping lunch breaks and weekends (matching F_Date.AddWorkHours).
 */
export function addWorkHours(startIso: string | Date, hoursToAdd: number, includeWeekend = false): Date {
  let remMin = Math.round(hoursToAdd * 60);
  const result = new Date(startIso);
  if (isNaN(result.getTime()) || remMin <= 0) return result;

  const cur = new Date(result.getFullYear(), result.getMonth(), result.getDate());
  let cursorMin = (result.getTime() - cur.getTime()) / 60000;

  let safety = 0;
  while (remMin > 0 && safety < 1000) {
    safety++;
    if (includeWeekend || !isWeekendDate(cur)) {
      const windows: [number, number][] = [
        [MORNING_START_MIN, MORNING_END_MIN],
        [AFTERNOON_START_MIN, AFTERNOON_END_MIN],
      ];
      for (const [wStart, wEnd] of windows) {
        if (cursorMin < wEnd) {
          const effStart = Math.max(cursorMin, wStart);
          const avail = wEnd - effStart;
          if (avail > 0) {
            if (remMin <= avail) {
              return new Date(cur.getTime() + (effStart + remMin) * 60000);
            }
            remMin -= avail;
          }
        }
      }
    }
    cur.setDate(cur.getDate() + 1);
    cursorMin = 0;
  }

  return result;
}

/**
 * Subtracts working hours from an end timestamp, skipping lunch breaks and weekends.
 */
export function subtractWorkHours(endIso: string | Date, hoursToSubtract: number, includeWeekend = false): Date {
  let remMin = Math.round(hoursToSubtract * 60);
  const result = new Date(endIso);
  if (isNaN(result.getTime()) || remMin <= 0) return result;

  const cur = new Date(result.getFullYear(), result.getMonth(), result.getDate());
  let cursorMin = (result.getTime() - cur.getTime()) / 60000;

  let safety = 0;
  while (remMin > 0 && safety < 1000) {
    safety++;
    if (includeWeekend || !isWeekendDate(cur)) {
      const windows: [number, number][] = [
        [AFTERNOON_START_MIN, AFTERNOON_END_MIN],
        [MORNING_START_MIN, MORNING_END_MIN],
      ];
      for (const [wStart, wEnd] of windows) {
        if (cursorMin > wStart) {
          const effEnd = Math.min(cursorMin, wEnd);
          const avail = effEnd - wStart;
          if (avail > 0) {
            if (remMin <= avail) {
              return new Date(cur.getTime() + (effEnd - remMin) * 60000);
            }
            remMin -= avail;
          }
        }
      }
    }
    cur.setDate(cur.getDate() - 1);
    cursorMin = 24 * 60;
  }

  return result;
}

/**
 * Computes end date from startDate + dayCount skipping weekends when !includeWeekend (matching F_Date.EndDay).
 */
export function endDay(startDate: Date, dayCount: number, includeWeekend = false): Date {
  const days = Math.max(1, Math.floor(dayCount));
  let cur = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  if (!includeWeekend) {
    while (isWeekendDate(cur)) cur.setDate(cur.getDate() + 1);
  }
  let remaining = days - 1;
  while (remaining > 0) {
    cur.setDate(cur.getDate() + 1);
    if (includeWeekend || !isWeekendDate(cur)) {
      remaining--;
    }
  }
  cur.setHours(17, 30, 0, 0);
  return cur;
}

/**
 * Computes start date from endDate - dayCount skipping weekends when !includeWeekend.
 */
export function startDay(endDate: Date, dayCount: number, includeWeekend = false): Date {
  const days = Math.max(1, Math.floor(dayCount));
  let cur = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  if (!includeWeekend) {
    while (isWeekendDate(cur)) cur.setDate(cur.getDate() - 1);
  }
  let remaining = days - 1;
  while (remaining > 0) {
    cur.setDate(cur.getDate() - 1);
    if (includeWeekend || !isWeekendDate(cur)) {
      remaining--;
    }
  }
  cur.setHours(8, 30, 0, 0);
  return cur;
}

/**
 * Computes overtime hours after 17:30 on completion date (matching F_Date.OvertimeHours).
 */
export function overtimeHours(startIso: string | Date, completedIso: string | Date): number {
  const start = new Date(startIso);
  const completed = new Date(completedIso);
  if (isNaN(start.getTime()) || isNaN(completed.getTime()) || completed <= start) return 0;

  const cutoff = new Date(completed.getFullYear(), completed.getMonth(), completed.getDate(), 17, 30, 0, 0);
  if (completed <= cutoff) return 0;
  return Math.round(((completed.getTime() - cutoff.getTime()) / 3600000) * 100) / 100;
}

/**
 * Computes task performance % (0..200) matching F_Date / TaskViewModel.
 */
export function calcTaskPerformance(
  plannedStart?: string,
  plannedEnd?: string,
  startedAt?: string,
  completedAt?: string,
  holdHours = 0
): number {
  if (!plannedStart || !plannedEnd || !completedAt) return 0;
  const planned = workHours(plannedStart, plannedEnd);
  if (planned <= 0) return 0;

  const comp = new Date(completedAt);
  const start = new Date(startedAt || plannedStart);
  if (isNaN(comp.getTime()) || isNaN(start.getTime())) return 0;

  const ot = overtimeHours(start, comp);
  let regularEnd = comp;
  if (ot > 0) {
    regularEnd = new Date(comp.getFullYear(), comp.getMonth(), comp.getDate(), 17, 30, 0, 0);
  }
  const actual = Math.max(0.1, workHours(start, regularEnd) - holdHours);
  const raw = Math.round((planned / actual) * 100);
  return Math.max(0, Math.min(200, raw));
}

/**
 * Proper ISO-8601 week year and week number.
 */
export function getIsoWeekInfo(date: Date = new Date()): { year: number; week: number; monday: Date; sunday: Date } {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const year = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const { monday, sunday } = getIsoWeekRange(year, week);
  return { year, week, monday, sunday };
}

export function getIsoWeekRange(year: number, week: number): { monday: Date; sunday: Date } {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - jan4Day + 1);

  const monday = new Date(week1Monday);
  monday.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { monday, sunday };
}
