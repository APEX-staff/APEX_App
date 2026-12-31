import { TaskItem } from '@/types';
import { normalizeTaskStatus } from './statusConstants';

export interface TaskRowCapabilities {
  isTo: boolean;
  isBy: boolean;
  isSelf: boolean;
  isComplete: boolean;
  isHold: boolean;
  showStart: boolean;
  showCheck: boolean;
  showRecheck: boolean;
  showComplete: boolean;
  showHold: boolean;
  showLike: boolean;
  showChat: boolean;
  showFiles: boolean;
  enableProgress: boolean;
  enablePerformance: boolean;
  canEdit: boolean;
  canShare: boolean;
  canDuplicate: boolean;
  canDelete: boolean;
  showMenu: boolean;
}

export function getTaskCapabilities(
  task: TaskItem,
  currentUserId: string,
  canInteract: boolean,
  canAssign: boolean,
  isAdminApp: boolean,
  canPurge = false,
  canEditWithin20m = false
): TaskRowCapabilities {
  const st = normalizeTaskStatus(task.status);
  const isTo = task.assignedToId === currentUserId;
  const isBy = task.assignedById === currentUserId;
  const isCreate = task.createById === currentUserId;
  const isSelf = isTo && isBy;
  const isComplete = st === 0;
  const isHold = st === 5;
  const isDeleted = Boolean(task.isDeleted);
  const readOnly = Boolean(task.shareReadOnly);
  const canAct = canInteract && !isDeleted && !readOnly;

  const hasEmptyTime = !task.plannedStart && !task.plannedEnd;
  const createdMs = task.createdAt ? new Date(task.createdAt).getTime() : 0;
  const isWithin20m = createdMs > 0 && Date.now() - createdMs <= 20 * 60 * 1000;
  const canEdit = canAct && !isComplete && isBy && (hasEmptyTime || (canEditWithin20m && isWithin20m));
  const canShare = canAct && !isComplete && (isBy || isCreate);
  const canDuplicate = canAct && canAssign && (isTo || isBy);
  const canDelete =
    canInteract &&
    !readOnly &&
    (isDeleted ? canPurge || isAdminApp : !isComplete && (isBy || isCreate || isSelf || isAdminApp));

  return {
    isTo,
    isBy,
    isSelf,
    isComplete,
    isHold,
    showStart: canAct && !isSelf && isTo && st === 1,
    showCheck: canAct && !isSelf && isTo && (st === 2 || st === 4),
    showRecheck: canAct && !isSelf && isBy && st === 3,
    showComplete: canAct && !isComplete && (isSelf || isBy),
    showHold: canAct && !isSelf && (isBy || isCreate) && !isTo && !isComplete,
    showLike: canInteract && !isDeleted && !readOnly && !isComplete && !isHold,
    showChat: canInteract && !isDeleted || (readOnly && !isDeleted),
    showFiles: canInteract && !isDeleted && !readOnly,
    enableProgress: canAct && isTo && !isComplete && !isHold,
    enablePerformance: canAct && isBy && !isHold,
    canEdit,
    canShare,
    canDuplicate,
    canDelete,
    showMenu: canEdit || canShare || canDuplicate || canDelete,
  };
}

export function formatTaskHours(val?: number | null): string {
  if (val === undefined || val === null) return '-';
  const rounded = Math.round(val * 100) / 100;
  return String(rounded);
}

export function buildTaskTooltip(task: TaskItem): string {
  const lines: string[] = [task.name];
  if (task.detail) lines.push(`Note: ${task.detail}`);
  if (task.area) lines.push(`Area: ${task.area} m2`);
  if (task.plannedStart) lines.push(`Start: ${task.plannedStart.slice(0, 16).replace('T', ' ')}`);
  if (task.plannedEnd) lines.push(`End: ${task.plannedEnd.slice(0, 16).replace('T', ' ')}`);
  if (task.completedAt) lines.push(`Complete: ${task.completedAt.slice(0, 16).replace('T', ' ')}`);
  if (task.hoursPlanned) lines.push(`Hours plan: ${formatTaskHours(task.hoursPlanned)}h`);
  if (task.hoursComplete) lines.push(`Hours complete: ${formatTaskHours(task.hoursComplete)}h`);
  if (task.hoursReport !== undefined && task.hoursReport !== null) {
    lines.push(`Hours converted: ${formatTaskHours(task.hoursReport)}h`);
  }
  if (task.holdHoursTotal) lines.push(`Hold hours: ${formatTaskHours(task.holdHoursTotal)}h`);
  if (task.borrowInfo) lines.push(`Borrow: ${task.borrowInfo}`);
  return lines.join('\n');
}
