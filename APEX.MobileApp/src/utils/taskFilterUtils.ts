import { TaskItem } from '@/types';
import { getIsoWeekInfo, getIsoWeekRange } from './dateUtils';
import { normalizeTaskStatus } from './statusConstants';

export interface TaskFilterCriteria {
  searchTerm: string;
  selectedProjectId: string;
  selectedStatus?: number | null;
  selectedStatuses?: number[];
  isAssignedToMe?: boolean;
  isPlan?: boolean;
  isShared?: boolean;
  sharedTaskIds?: Set<string>;
  canSeeAllTasks?: boolean;
  seeDeleted?: boolean;
  currentUserId?: string;
  filterToday: boolean;
  filterWeek: string;
  filterMonth: string;
  filterYear: string;
}

function toLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Shared filter logic matching APEXApp TaskViewModel.cs & F_TaskCalendar.cs.
 */
export function filterTasks(tasks: TaskItem[], criteria: TaskFilterCriteria): TaskItem[] {
  const {
    searchTerm,
    selectedProjectId,
    selectedStatus,
    selectedStatuses,
    isAssignedToMe,
    isPlan,
    isShared,
    sharedTaskIds,
    canSeeAllTasks,
    seeDeleted,
    currentUserId,
    filterToday,
    filterWeek,
    filterMonth,
    filterYear,
  } = criteria;

  const term = searchTerm.trim().toLowerCase();
  const yr = parseInt(filterYear.trim(), 10);
  const wk = parseInt(filterWeek.trim(), 10);
  const mo = parseInt(filterMonth.trim(), 10);
  const hasWeek = filterWeek.trim().length > 0;
  const hasCalendar = filterToday || hasWeek || !isNaN(yr) || !isNaN(mo);

  const now = new Date();
  const todayDay = toLocalDay(now);
  const effectiveWeekYear = !isNaN(yr) ? yr : getIsoWeekInfo(now).year;

  return tasks.filter((task) => {
    if (!seeDeleted && task.isDeleted) return false;

    if (term) {
      const mName = task.name.toLowerCase().includes(term);
      const mDetail = (task.detail || '').toLowerCase().includes(term);
      const mProj = (task.projectName || '').toLowerCase().includes(term);
      const mKey = (task.projectKey || '').toLowerCase().includes(term);
      const mTo = (task.assignedToName || '').toLowerCase().includes(term);
      const mBy = (task.assignedByName || '').toLowerCase().includes(term);
      const mFolder = (task.folder || '').toLowerCase().includes(term);
      const mStatus = (task.statusName || '').toLowerCase().includes(term);
      if (!mName && !mDetail && !mProj && !mKey && !mTo && !mBy && !mFolder && !mStatus) {
        return false;
      }
    }

    if (selectedProjectId !== 'all' && task.projectId !== selectedProjectId) {
      return false;
    }

    const normStatus = normalizeTaskStatus(task.status);
    if (selectedStatuses && selectedStatuses.length > 0) {
      if (!selectedStatuses.includes(normStatus)) return false;
    } else if (selectedStatus !== undefined && selectedStatus !== null) {
      if (normStatus !== selectedStatus) return false;
    }

    const isSelfAssigned =
      Boolean(currentUserId) &&
      task.assignedToId === currentUserId &&
      task.assignedById === currentUserId;

    if (isPlan) {
      if (isShared) {
        if (!sharedTaskIds || !sharedTaskIds.has(task.id)) return false;
      } else if (!canSeeAllTasks) {
        if (!isSelfAssigned) return false;
      }
    } else if (!canSeeAllTasks && currentUserId) {
      if (isSelfAssigned) return false;
      if (isAssignedToMe) {
        if (task.assignedToId !== currentUserId) return false;
      } else {
        if (task.assignedById !== currentUserId) return false;
      }
    }

    // Continuous span overlap matching F_TaskCalendar.cs
    const startRaw = task.plannedStart || task.createdAt;
    const endRaw = task.plannedEnd || task.plannedStart || task.createdAt;
    if (hasCalendar && (!startRaw || !endRaw)) return false;

    if (startRaw && endRaw) {
      const sDate = new Date(startRaw);
      const eDate = new Date(endRaw);
      if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
        const sDay = toLocalDay(sDate);
        const eDay = toLocalDay(eDate);
        const spanEnd = eDay < sDay ? sDay : eDay;

        if (filterToday) {
          if (todayDay < sDay || todayDay > spanEnd) return false;
        } else if (hasWeek) {
          if (isNaN(wk) || wk < 1 || wk > 53) return false;
          const { monday, sunday } = getIsoWeekRange(effectiveWeekYear, wk);
          const monLocal = new Date(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
          const sunLocal = new Date(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate());
          if (spanEnd < monLocal || sDay > sunLocal) return false;
        } else {
          if (!isNaN(yr)) {
            if (sDay.getFullYear() !== yr && spanEnd.getFullYear() !== yr) return false;
          }
          if (!isNaN(mo)) {
            if (sDay.getMonth() + 1 !== mo && spanEnd.getMonth() + 1 !== mo) return false;
          }
        }
      }
    }

    return true;
  });
}

/**
 * Sorting matching F_TaskSort.cs: CheckOnly DESC -> ProjectName ASC -> RootId ASC -> Depth ASC -> Name ASC.
 */
export function sortTasks(tasks: TaskItem[]): TaskItem[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const getDepth = (t: TaskItem): number => {
    if (typeof t.depth === 'number') return t.depth;
    let d = 0;
    let cur: TaskItem | undefined = t;
    const seen = new Set<string>();
    while (cur?.parentId && !seen.has(cur.id)) {
      seen.add(cur.id);
      d++;
      cur = byId.get(cur.parentId);
    }
    return d;
  };

  return [...tasks].sort((a, b) => {
    const aCheck = a.checkOnly ? 1 : 0;
    const bCheck = b.checkOnly ? 1 : 0;
    if (aCheck !== bCheck) return bCheck - aCheck;

    const projCmp = (a.projectName || '').toLowerCase().localeCompare((b.projectName || '').toLowerCase());
    if (projCmp !== 0) return projCmp;

    const aRoot = a.rootId || a.parentId || a.id;
    const bRoot = b.rootId || b.parentId || b.id;
    const rootCmp = aRoot.localeCompare(bRoot);
    if (rootCmp !== 0) return rootCmp;

    const depthDiff = getDepth(a) - getDepth(b);
    if (depthDiff !== 0) return depthDiff;

    return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
  });
}
