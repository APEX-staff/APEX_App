import { Project, TaskItem, TaskStatus, User } from '@/types';
import { SetupTeam } from './setupService';
import { taskService, TaskFileRow } from './taskService';
import { storageService, BUCKETS } from './storageService';
import { normalizeTaskStatus, TASK_STATUS } from '@/utils/statusConstants';

export function cleanNasSegment(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_').trim().replace(/\.+$/, '') || '_';
}

export function getProjectNasFolder(projectKey?: string, projectName?: string): string {
  const key = (projectKey || '').trim();
  const name = (projectName || '').trim();
  let folder = 'NoProject';
  if (key && name) {
    folder = name.toLowerCase().startsWith(`[${key.toLowerCase()}]`) ? name : `[${key}] ${name}`;
  } else if (key) {
    folder = `[${key}]`;
  } else if (name) {
    folder = name;
  }
  return cleanNasSegment(folder);
}

export function formatYYMMDD(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const yy = String(valid.getFullYear()).slice(-2);
  const mm = String(valid.getMonth() + 1).padStart(2, '0');
  const dd = String(valid.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function extractBackdraftRevision(task: TaskItem): string | null {
  const sources = [task.name, task.detail, task.folder].filter(Boolean) as string[];
  for (const src of sources) {
    const rMatch = src.match(/(?:^|[\s_\-\[(])(R\d{1,5})(?=$|[\s_\-\])])/i);
    if (rMatch) return rMatch[1].toUpperCase();
  }
  for (const src of sources) {
    const bdNumMatch = src.match(/backdraft(?:ing)?\s*#?\s*(\d{1,5})/i);
    if (bdNumMatch) return `R${bdNumMatch[1]}`;
    if (/backdraft(?:ing)?/i.test(src)) return 'R1';
  }
  return null;
}

export function buildTaskNasFolder(params: {
  task: TaskItem;
  isDrawing: boolean;
  projects: Project[];
  users: User[];
  teams: SetupTeam[];
  fallbackNasRoot?: string;
  currentUser?: User;
}): string {
  const { task, isDrawing, projects, users, teams, fallbackNasRoot, currentUser } = params;
  const proj = projects.find((p) => p.id === task.projectId);
  const assignee = users.find((u) => u.id === task.assignedToId);
  const teamName = (assignee?.team || currentUser?.team || '').trim();
  const teamId = assignee?.teamId || currentUser?.teamId || '';
  const team = teams.find(
    (t) =>
      (teamId && t.id === teamId) ||
      (teamName && t.name.toLowerCase() === teamName.toLowerCase())
  );
  const root = (team?.nasPath || fallbackNasRoot || '').trim();
  if (!root) return '';

  const projectFolder = getProjectNasFolder(proj?.key || task.projectKey, proj?.name || task.projectName);
  const stageFolder = isDrawing ? '01.WIP\\02.DRAWING' : '00.INPUT\\01.MARKUP';
  const day = formatYYMMDD(isDrawing ? (task.checkedAt || task.createdAt) : task.createdAt);
  const taskType = (task.folder || '').trim() || 'YYMMDD';
  const assigneeFolder = cleanNasSegment(assignee?.name || task.assignedToName || currentUser?.name || 'User');
  const rFolder = extractBackdraftRevision(task);
  const baseRoot = root.replace(/[\\/]+$/, '');

  const dateFolder =
    taskType.toUpperCase() === 'YYMMDD'
      ? `${baseRoot}\\${projectFolder}\\${stageFolder}\\${day}`
      : `${baseRoot}\\${projectFolder}\\${stageFolder}\\${cleanNasSegment(taskType)}\\${day}`;

  const baseWithRev = rFolder ? `${dateFolder}\\${rFolder}` : dateFolder;
  // Only Drawing creates a subfolder per user; Markup stays directly under dateFolder(/Rxxxx)
  return isDrawing ? `${baseWithRev}\\${assigneeFolder}` : baseWithRev;
}

function getLatestCheckVersion(existingFiles: TaskFileRow[]): number {
  let maxVer = 0;
  for (const f of existingFiles) {
    const g = (f.fileGroup || '').trim();
    if (/^check$/i.test(g)) {
      maxVer = Math.max(maxVer, 1);
    } else {
      const m = g.match(/^check_r(\d+)$/i);
      if (m) maxVer = Math.max(maxVer, parseInt(m[1], 10));
    }
  }
  return maxVer;
}

export function resolveUploadGroupAndNextStatus(
  task: TaskItem,
  currentUserId: string,
  existingFiles: TaskFileRow[]
): { group: string; isDrawing: boolean; nextStatus: TaskStatus | null } {
  const st = normalizeTaskStatus(task.status);
  const isWorker = task.assignedToId === currentUserId;
  const isSelf = isWorker && task.assignedById === currentUserId;

  // Assigner (A) uploading markup -> always goes to "New" (never New_R1/New_R2)
  if (!isWorker) {
    return { group: 'New', isDrawing: false, nextStatus: null };
  }

  // Worker (B)
  if (st === TASK_STATUS.NEW && isSelf) {
    return { group: 'New', isDrawing: false, nextStatus: null };
  }

  const latestVer = getLatestCheckVersion(existingFiles);

  // Start -> first drop goes to "Check" (or next version if already rechecked) and moves status to Check (3)
  if (st === TASK_STATUS.START) {
    const ver = latestVer;
    const group = ver <= 1 ? 'Check' : `Check_R${ver}`;
    return { group, isDrawing: true, nextStatus: TASK_STATUS.CHECKED as TaskStatus };
  }

  // Already in Check (3): subsequent drops stay in the SAME check version!
  if (st === TASK_STATUS.CHECKED) {
    const group = latestVer <= 1 ? 'Check' : `Check_R${latestVer}`;
    return { group, isDrawing: true, nextStatus: null };
  }

  // Recheck (4): dropping a file moves to the NEXT Check version and transitions status to Check (3)
  if (st === TASK_STATUS.RECHECKED) {
    const nextVer = Math.max(2, latestVer + 1);
    return {
      group: `Check_R${nextVer}`,
      isDrawing: true,
      nextStatus: TASK_STATUS.CHECKED as TaskStatus,
    };
  }

  return { group: 'New', isDrawing: false, nextStatus: null };
}

export type TaskUploadStage = 'uploading' | 'syncing_db' | 'syncing_nas' | 'done' | 'error';

export async function uploadTaskFilesWithWorkflow(params: {
  task: TaskItem;
  files: File[];
  currentUser: User;
  projects: Project[];
  users: User[];
  teams: SetupTeam[];
  fallbackNasRoot?: string;
  nasEnabled?: boolean;
  existingFiles?: TaskFileRow[];
  updateTaskStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  onFileProgress?: (file: File, index: number, stage: TaskUploadStage, pct: number, error?: string) => void;
}): Promise<{ group: string; count: number; errors: string[] }> {
  const {
    task,
    files,
    currentUser,
    projects,
    users,
    teams,
    fallbackNasRoot,
    nasEnabled,
    updateTaskStatus,
    onFileProgress,
  } = params;

  const existing = params.existingFiles ?? (await taskService.fetchTaskFiles(task.id));
  const { group, isDrawing, nextStatus } = resolveUploadGroupAndNextStatus(task, currentUser.id, existing);

  const nasFolder = nasEnabled !== false
    ? buildTaskNasFolder({
        task,
        isDrawing,
        projects,
        users,
        teams,
        fallbackNasRoot,
        currentUser,
      })
    : '';

  const errors: string[] = [];
  let succeeded = 0;

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    try {
      onFileProgress?.(f, i, 'uploading', 0);
      const storageKey = `${task.id}/${Date.now()}_${f.name}`;
      const publicUrl = await storageService.uploadFile(BUCKETS.TASK_FILE, storageKey, f, (pct) => {
        onFileProgress?.(f, i, 'uploading', pct);
      });
      onFileProgress?.(f, i, 'syncing_db', 100);
      await taskService.insertTaskFile(task.id, f.name, publicUrl || storageKey, group);

      if (nasFolder && window.electronAPI?.downloadUrlToNas) {
        onFileProgress?.(f, i, 'syncing_nas', 100);
        const nasErr = await window.electronAPI.downloadUrlToNas({
          url: publicUrl,
          folderPath: nasFolder,
          fileName: f.name,
          skipIfExists: false,
        });
        if (nasErr) {
          const msg = `${f.name} (NAS): ${nasErr}`;
          errors.push(msg);
          onFileProgress?.(f, i, 'error', 100, nasErr);
        } else {
          onFileProgress?.(f, i, 'done', 100);
        }
      } else if (nasFolder && window.electronAPI?.copyToNas) {
        onFileProgress?.(f, i, 'syncing_nas', 100);
        const buf = new Uint8Array(await f.arrayBuffer());
        const nasErr = await window.electronAPI.copyToNas({ folderPath: nasFolder, fileName: f.name, data: buf });
        if (nasErr) {
          const msg = `${f.name} (NAS): ${nasErr}`;
          errors.push(msg);
          onFileProgress?.(f, i, 'error', 100, nasErr);
        } else {
          onFileProgress?.(f, i, 'done', 100);
        }
      } else {
        onFileProgress?.(f, i, 'done', 100);
      }
      succeeded++;
    } catch (err: any) {
      const msg = err?.message || String(err || 'Upload failed');
      errors.push(`${f.name}: ${msg}`);
      onFileProgress?.(f, i, 'error', 0, msg);
    }
  }

  if (nextStatus !== null && succeeded > 0) {
    await updateTaskStatus(task.id, nextStatus);
  }

  return { group, count: succeeded, errors };
}

/**
 * Background relay helper: when a Web/Mobile user uploads a task file,
 * if either the sender (assignedById) or receiver (assignedToId) has APEX.exe / Quick Review open,
 * stream the file directly from Supabase Storage to the local NAS folder (skipping if already present).
 */
export async function syncTaskFileToNasIfRelevant(params: {
  row: { task_id?: string; file_name?: string; storage_key?: string; file_group?: string };
  currentUser: User;
  task: TaskItem;
  projects: Project[];
  users: User[];
  teams: SetupTeam[];
  fallbackNasRoot?: string;
  nasEnabled?: boolean;
}): Promise<string> {
  const { row, currentUser, task, projects, users, teams, fallbackNasRoot, nasEnabled } = params;
  if (nasEnabled === false) return '';
  if (!window.electronAPI?.downloadUrlToNas) return '';
  if (!row.storage_key || !row.file_name) return '';
  const isParticipant = task.assignedToId === currentUser.id || task.assignedById === currentUser.id;
  if (!isParticipant) return '';

  const isDrawing = /^check/i.test((row.file_group || '').trim());
  const nasFolder = buildTaskNasFolder({
    task,
    isDrawing,
    projects,
    users,
    teams,
    fallbackNasRoot,
    currentUser,
  });
  if (!nasFolder) return '';

  const url = /^https?:\/\//i.test(row.storage_key)
    ? row.storage_key
    : storageService.getPublicUrl(BUCKETS.TASK_FILE, row.storage_key);
  return window.electronAPI.downloadUrlToNas({
    url,
    folderPath: nasFolder,
    fileName: row.file_name,
    skipIfExists: true,
  });
}
