import { create } from 'zustand';
import { NavTab, ViewMode, TaskItem, NotificationItem, User, Project, TaskStatus } from '@/types';
import {
  taskService,
  userService,
  projectService,
  notifyService,
  setupService,
  AppSettingsMap,
  StatusColorSetting,
  getSupabase,
} from '@/services';
import { sendDesktopAlert } from '@/services/desktopAlert';
import { syncTaskFileToNasIfRelevant } from '@/services/taskFileWorkflow';
import type { SetupTeam } from '@/services/setupService';
import type { NotifyNavPayload } from '@/types/electron';
import { RoleGrant, PermissionFlag, hasPermission, isAdminAppRole } from '@/utils/permissionUtils';
import { TASK_STATUS, getTaskStatusName, normalizeTaskStatus } from '@/utils/statusConstants';
import { calcNetWorkHours, calcTaskPerformance, getIsoWeekInfo, getIsoWeekRange, overtimeHours } from '@/utils/dateUtils';
import { leaveService } from '@/services/leaveService';
import { invalidateLeaveViewCache } from '@/components/leave/LeaveView';
import { invalidateTimeSheetViewCache } from '@/components/timesheet/TimeSheetView';
import { invalidateMessageViewCache } from '@/components/messages/MessageView';

export interface ToastMessage {
  id: string;
  title?: string;
  body?: string;
  message: string;
  type?: 'success' | 'error' | 'info';
  createdAt: number;
}

interface AppState {
  // Navigation & Window
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  projectViewMode: ViewMode;
  setProjectViewMode: (mode: ViewMode) => void;
  userViewMode: ViewMode;
  setUserViewMode: (mode: ViewMode) => void;
  leaveIsGridView: boolean;
  setLeaveIsGridView: (isGrid: boolean) => void;
  themeName: string;
  setThemeName: (themeName: string) => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  borrowReviewNotify: NotificationItem | null;
  setBorrowReviewNotify: (item: NotificationItem | null) => void;
  language: 'en' | 'vi' | 'ja';
  setLanguage: (lang: 'en' | 'vi' | 'ja') => void;
  isRealtimeConnected: boolean;
  setIsRealtimeConnected: (connected: boolean) => void;
  isLoadingData: boolean;
  isTabLoading: boolean;
  setTabLoading: (loading: boolean) => void;

  // Settings, Roles & Permissions
  roles: RoleGrant[];
  userRoles: { user_id: string; role_id: string }[];
  appSettings: AppSettingsMap;
  statusColors: StatusColorSetting[];
  operatorIsAdminApp: boolean;
  selectedRoleOverride: string | null;
  setSelectedRoleOverride: (roleName: string | null) => void;
  can: (flag: PermissionFlag) => boolean;
  isAdminApp: () => boolean;

  // Global Toast & Banner & Borrow Review
  toasts: ToastMessage[];
  pushToast: (messageOrTitle: string, body?: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;
  banners: NotificationItem[];
  dismissBanner: (id: string) => void;

  // Initialization & Realtime
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  authEmail: string | null;
  authError: string | null;
  signInWithMicrosoft: () => Promise<void>;
  signOutWeb: () => Promise<void>;
  initData: () => Promise<void>;
  subscribeRealtime: () => () => void;

  // Current User & List
  currentUser: User;
  users: User[];
  setCurrentUser: (user: User) => void;
  updateUser: (id: string, updates: Partial<User>, roleIds?: string[]) => Promise<void>;
  addUser: (user: Omit<User, 'id'>, roleIds?: string[]) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  purgeUser: (id: string) => Promise<void>;

  // Tasks & Filtering
  tasks: TaskItem[];
  loadedTaskRanges: Array<{ start: number; end: number }>;
  ensureTaskRangeLoaded: (week?: string, month?: string, year?: string) => Promise<void>;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  cycleViewMode: () => void;
  activeChatTaskId: string | null;
  setActiveChatTaskId: (taskId: string | null) => void;
  activeTaskAction: 'chat' | 'files' | 'edit' | 'duplicate' | null;
  setActiveTaskAction: (action: 'chat' | 'files' | 'edit' | 'duplicate' | null) => void;
  activeMessageRoomId: string | null;
  setActiveMessageRoomId: (roomId: string | null) => void;
  activeRdRoomId: string | null;
  setActiveRdRoomId: (roomId: string | null) => void;
  activeMeetingId: string | null;
  setActiveMeetingId: (meetingId: string | null) => void;
  activeMeetingRoomId: string | null;
  setActiveMeetingRoomId: (roomId: string | null) => void;
  activeLeaveFocus: { userId?: string; date?: string } | null;
  setActiveLeaveFocus: (focus: { userId?: string; date?: string } | null) => void;
  activeTimeSheetDate: string | null;
  setActiveTimeSheetDate: (date: string | null) => void;

  // Filter bar states matching WPF TaskFilterBar
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  selectedProjectId: string;
  setSelectedProjectId: (projectId: string) => void;
  selectedStatus: number | null;
  setSelectedStatus: (status: number | null) => void;
  selectedStatuses: number[];
  setSelectedStatuses: (statuses: number[]) => void;
  isAssignedToMe: boolean;
  setIsAssignedToMe: (toMe: boolean) => void;
  filterToday: boolean;
  setFilterToday: (today: boolean) => void;
  filterWeek: string;
  setFilterWeek: (week: string) => void;
  filterMonth: string;
  setFilterMonth: (month: string) => void;
  filterYear: string;
  setFilterYear: (year: string) => void;

  // Task actions
  addTask: (task: Partial<TaskItem>) => Promise<string | null>;
  updateTaskStatus: (taskId: string, status: TaskStatus, comment?: string) => Promise<void>;
  toggleTaskLike: (taskId: string, kind?: string) => Promise<void>;
  toggleTaskHold: (taskId: string) => Promise<void>;
  markTaskRead: (taskId: string, kind: 'chat' | 'file') => void;
  deleteTask: (taskId: string) => Promise<void>;

  // Notifications & Leave / Meeting / R&D Badge
  notifications: NotificationItem[];
  unreadNotifyCount: number;
  pendingLeaveReviewCount: number;
  myUpcomingMeetings: Array<{
    id: string;
    title: string;
    startAt: string;
    endAt: string;
    locationLabel: string;
    meetingLink?: string;
    organizerId: string;
    attendeeIds: string[];
    status: string;
    layout?: string;
  }>;
  myOpenRdItems: Array<{
    id: string;
    status: string;
    assigneeIds: string[];
    assignedToId?: string;
    layout?: string;
  }>;
  myOpenRdCount: number;
  refreshPendingLeaveCount: () => Promise<void>;
  refreshMyBadgesAndUpcoming: () => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  markNotificationAsRead: (id: string) => Promise<void>;
  markNotificationsReadByContext: (
    opts: { roomId?: string; taskId?: string; borrowId?: string; kind?: string; kinds?: string[] },
    forceDb?: boolean
  ) => Promise<void>;
  refreshNotifications: () => Promise<void>;
  openNotification: (item: NotificationItem) => Promise<void>;
  openDeepLink: (payload: NotifyNavPayload) => Promise<void>;
  ensureTaskLoadedById: (taskId: string) => Promise<TaskItem | null>;

  // Projects
  projects: Project[];
  addProject: (project: Partial<Project>, memberIds?: string[]) => Promise<void>;
  updateProject: (id: string, updates: Partial<Project>, memberIds?: string[]) => Promise<void>;
  updateProjectOption: (
    projectId: string,
    optionId: string,
    updates: { status?: 'active' | 'deactivate'; budgetHours?: number }
  ) => Promise<void>;
  archiveProject: (id: string) => Promise<void>;
  restoreProject: (id: string) => Promise<void>;
  recalcOptionBudget: (optionId: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  purgeProject: (id: string) => Promise<void>;
}

const DEFAULT_USER: User = {
  id: '',
  name: 'Loading...',
  email: '',
  role: 'User',
  team: '-',
  position: '-',
  initials: 'AP',
  color: '#16A34A',
  projectCount: 0,
  projectIds: [],
  isOnline: true,
};

function formatProjectGroupTitle(p: Project): string {
  const revit = (p.revitVersion || p.year || '').trim();
  const key = (p.key || '').trim();
  const name = (p.name || '').trim();
  const base = key && !name.toUpperCase().startsWith(key.toUpperCase()) ? `${key} - ${name}` : name || key;
  if (revit && revit !== '-' && !base.startsWith(`R${revit}`)) {
    return `R${revit} - ${base}`;
  }
  return base || 'General Project';
}

function findRootTask(task: TaskItem, byId: Map<string, TaskItem>): TaskItem {
  let cur = task;
  const seen = new Set<string>([cur.id]);
  while (cur.parentId) {
    if (seen.has(cur.parentId)) break;
    const parent = byId.get(cur.parentId);
    if (!parent) break;
    seen.add(parent.id);
    cur = parent;
  }
  return cur;
}

function computeNetTaskHoursComplete(
  task: TaskItem,
  allTasks: TaskItem[],
  fallbackEndIso: string
): number {
  const startRef = task.startedAt || task.plannedStart || task.createdAt || fallbackEndIso;
  const endRef = task.completedAt || fallbackEndIso;
  const weekend = Boolean(task.otNote && task.otNote.trim().length > 0);
  const checkSpans = allTasks
    .filter((c) => !c.isDeleted && c.parentId === task.id && c.checkOnly)
    .map((c) => ({
      start: c.startedAt || c.plannedStart || c.createdAt || '',
      end: c.completedAt || c.checkedAt || c.plannedEnd || fallbackEndIso,
    }))
    .filter((s) => Boolean(s.start) && Boolean(s.end));
  return calcNetWorkHours(startRef, endRef, checkSpans, weekend);
}

function computeTaskHoursReport(task: TaskItem, root: TaskItem, holdHrs: number): number {
  const normStatus = normalizeTaskStatus(task.status);
  if (normStatus === TASK_STATUS.COMPLETE) {
    return Math.max(0, (task.hoursComplete ?? 0) - holdHrs);
  }
  return task.checkOnly ? (root.hoursPlanned ?? task.hoursPlanned ?? 0) : (task.hoursPlanned ?? 0);
}

function hydrateTasks(
  rawTasks: TaskItem[],
  projects: Project[],
  users: User[],
  holdsMap?: Record<string, number>
): TaskItem[] {
  const pMap = new Map(projects.map((p) => [p.id, p]));
  const uMap = new Map(users.map((u) => [u.id, u]));
  const byId = new Map(rawTasks.map((t) => [t.id, t]));

  return rawTasks.map((t) => {
    const proj = pMap.get(t.projectId);
    const assignedUser = t.assignedToId ? uMap.get(t.assignedToId) : undefined;
    const assignedByUser = t.assignedById ? uMap.get(t.assignedById) : undefined;
    const root = findRootTask(t, byId);
    const holdHrs = holdsMap ? (holdsMap[t.id] || 0) : (t.holdHoursTotal || 0);

    return {
      ...t,
      rootId: root.id,
      hoursReport: computeTaskHoursReport(t, root, holdHrs),
      projectName: proj ? formatProjectGroupTitle(proj) : t.projectName || 'General Project',
      projectKey: proj ? proj.key : t.projectKey || 'APEX',
      assignedToName: assignedUser ? assignedUser.name : t.assignedToName || '-',
      assignedToInitials: assignedUser ? assignedUser.initials : '--',
      assignedToAvatar: assignedUser?.avatar,
      assignedToColor: assignedUser ? assignedUser.color : '#1E3A8A',
      assignedByName: assignedByUser ? assignedByUser.name : t.assignedByName || '-',
      assignedByAvatar: assignedByUser?.avatar,
    };
  });
}

type TimeRange = { start: number; end: number };

function getDefault3MonthWindow(now = new Date()): TimeRange {
  const start = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate(), 0, 0, 0).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate() + 1, 0, 0, 0).getTime();
  return { start, end };
}

function computeNeededTaskWindow(weekStr?: string, monthStr?: string, yearStr?: string): TimeRange {
  const now = new Date();
  const yr = parseInt((yearStr || '').trim(), 10);
  const mo = parseInt((monthStr || '').trim(), 10);
  const wk = parseInt((weekStr || '').trim(), 10);
  const effectiveYear = !isNaN(yr) && yr >= 2000 && yr <= 2100 ? yr : now.getFullYear();

  if (!isNaN(wk) && wk >= 1 && wk <= 53) {
    const { monday, sunday } = getIsoWeekRange(effectiveYear, wk);
    const start = new Date(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() - 7).getTime();
    const end = new Date(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate() + 8).getTime();
    return { start, end };
  }
  if (!isNaN(mo) && mo >= 1 && mo <= 12) {
    const start = new Date(effectiveYear, mo - 1, 1).getTime();
    const end = new Date(effectiveYear, mo, 1).getTime();
    return { start, end };
  }
  if (!isNaN(yr) && yr >= 2000 && yr <= 2100) {
    const start = new Date(yr, 0, 1).getTime();
    const end = new Date(yr + 1, 0, 1).getTime();
    return { start, end };
  }
  return getDefault3MonthWindow(now);
}

function computeMissingSlices(loaded: TimeRange[], need: TimeRange): TimeRange[] {
  if (need.end <= need.start) return [];
  const sorted = [...loaded].sort((a, b) => a.start - b.start);
  const missing: TimeRange[] = [];
  let cursor = need.start;
  for (const r of sorted) {
    if (r.end <= cursor) continue;
    if (r.start >= need.end) break;
    if (r.start > cursor) {
      missing.push({ start: cursor, end: Math.min(r.start, need.end) });
    }
    cursor = Math.max(cursor, r.end);
    if (cursor >= need.end) break;
  }
  if (cursor < need.end) {
    missing.push({ start: cursor, end: need.end });
  }
  return missing;
}

function unionTaskRanges(loaded: TimeRange[], add: TimeRange): TimeRange[] {
  const all = [...loaded, add].sort((a, b) => a.start - b.start);
  const merged: TimeRange[] = [];
  for (const r of all) {
    const last = merged[merged.length - 1];
    if (!last || r.start > last.end) {
      merged.push({ ...r });
    } else {
      last.end = Math.max(last.end, r.end);
    }
  }
  return merged;
}

let activeRealtimeCleanup: (() => void) | null = null;
let activeFastChannel: ReturnType<ReturnType<typeof getSupabase>['channel']> | null = null;
let hasInitializedUser = false;

type FastTaskSyncPayload =
  | { op: 'insert'; task: TaskItem }
  | { op: 'patch'; ids: string[]; patch: Partial<TaskItem> }
  | { op: 'delete'; ids: string[] };

type FastNotifySyncPayload =
  | { op: 'read_all'; userId: string }
  | { op: 'read_one'; userId: string; id: string }
  | { op: 'read_many'; userId: string; ids: string[] };

export function broadcastTaskSync(payload: FastTaskSyncPayload) {
  if (!activeFastChannel) return;
  try {
    activeFastChannel.send({ type: 'broadcast', event: 'task_sync', payload }).catch(() => {});
  } catch {
    // ignore broadcast send errors
  }
}

export function broadcastNotifySync(payload: FastNotifySyncPayload) {
  if (!activeFastChannel) return;
  try {
    activeFastChannel.send({ type: 'broadcast', event: 'notify_sync', payload }).catch(() => {});
  } catch {
    // ignore broadcast send errors
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: 'Task',
  setActiveTab: (tab) => {
    let normalized = tab;
    if (tab === 'tasks') normalized = 'Task';
    if (tab === 'dashboard') normalized = 'Dashboard';
    if (tab === 'messages') normalized = 'Message';
    if (tab === 'notifications') normalized = 'Notify';
    if (tab === 'timesheet') normalized = 'TimeSheet';
    if (tab === 'leave') normalized = 'Leave';
    if (tab === 'settings') normalized = 'Setup';
    set({ activeTab: normalized });
    // Auto-read notifications of that tab's category when user opens it directly (only fires DB PATCH if any unread exists)
    if (normalized === 'Leave') {
      get().markNotificationsReadByContext({ kind: 'leave' });
    } else if (normalized === 'TimeSheet') {
      get().markNotificationsReadByContext({ kind: 'timesheet' });
    } else if (normalized === 'Meeting') {
      get().markNotificationsReadByContext({ kind: 'meeting' });
    }
  },
  themeName:
    (typeof window !== 'undefined' &&
      (localStorage.getItem('apex_theme') === 'Winter Dark' ? 'Winter' : localStorage.getItem('apex_theme'))) ||
    'Light',
  setThemeName: (themeName) => {
    const normalized = themeName === 'Winter Dark' ? 'Winter' : themeName;
    const isDark = normalized === 'Dark';
    if (typeof window !== 'undefined') {
      localStorage.setItem('apex_theme', normalized);
    }
    set({ themeName: normalized, isDarkMode: isDark });
  },
  isDarkMode:
    typeof window !== 'undefined' && localStorage.getItem('apex_theme') === 'Dark',
  toggleDarkMode: () =>
    set((state) => {
      const next = !state.isDarkMode;
      const nextName = next ? 'Dark' : 'Light';
      if (typeof window !== 'undefined') {
        localStorage.setItem('apex_theme', nextName);
      }
      return { isDarkMode: next, themeName: nextName };
    }),
  borrowReviewNotify: null,
  setBorrowReviewNotify: (item) => set({ borrowReviewNotify: item }),
  language:
    (typeof window !== 'undefined' &&
      (localStorage.getItem('apex_lang') as 'en' | 'vi' | 'ja')) ||
    'en',
  setLanguage: (language) => {
    if (typeof window !== 'undefined') localStorage.setItem('apex_lang', language);
    set({ language });
  },
  isRealtimeConnected: false,
  setIsRealtimeConnected: (connected) => set({ isRealtimeConnected: connected }),
  isLoadingData: false,
  isTabLoading: false,
  setTabLoading: (isTabLoading) => set({ isTabLoading }),

  roles: [],
  userRoles: [],
  appSettings: {
    mail: false,
    nas: false,
    edit_timesheet_type: false,
    nas_path: '',
    email_domain: '@apexscengineering.com',
    leave_approver_rank: 4,
    leave_cc_rank: 3,
  },
  statusColors: [],
  authState: typeof window !== 'undefined' && window.electronAPI?.getSystemUser ? 'authenticated' : 'checking',
  authEmail: null,
  authError: null,
  signInWithMicrosoft: async () => {
    set({ authError: null });
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: 'azure',
      options: {
        scopes: 'email profile openid Mail.Send',
        redirectTo,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) {
      set({ authError: error.message });
    }
  },
  signOutWeb: async () => {
    await getSupabase().auth.signOut().catch(() => {});
    if (typeof window !== 'undefined') {
      localStorage.removeItem('apex_current_user_id');
      localStorage.removeItem('apex_ms_provider_token');
    }
    hasInitializedUser = false;
    set({
      authState: 'unauthenticated',
      authEmail: null,
      authError: null,
      currentUser: DEFAULT_USER,
    });
  },
  operatorIsAdminApp: false,
  selectedRoleOverride: null,
  setSelectedRoleOverride: (roleName) => set({ selectedRoleOverride: roleName }),
  can: (flag) => {
    const { currentUser, roles, userRoles, selectedRoleOverride } = get();
    const effectiveUserRoles = selectedRoleOverride
      ? roles.filter((r) => r.name === selectedRoleOverride).map((r) => ({ user_id: currentUser.id, role_id: r.id }))
      : userRoles;
    return hasPermission(currentUser.id, selectedRoleOverride || currentUser.role, roles, effectiveUserRoles, flag);
  },
  isAdminApp: () => {
    const { currentUser, roles, userRoles, selectedRoleOverride } = get();
    const effectiveUserRoles = selectedRoleOverride
      ? roles.filter((r) => r.name === selectedRoleOverride).map((r) => ({ user_id: currentUser.id, role_id: r.id }))
      : userRoles;
    return isAdminAppRole(currentUser.id, selectedRoleOverride || currentUser.role, roles, effectiveUserRoles);
  },

  toasts: [],
  pushToast: (messageOrTitle, body, type = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const toast: ToastMessage = {
      id,
      title: body ? messageOrTitle : undefined,
      body,
      message: body ? `${messageOrTitle}: ${body}` : messageOrTitle,
      type,
      createdAt: Date.now(),
    };
    set((s) => ({ toasts: [...s.toasts.slice(-3), toast] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 6000);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  banners: [],
  dismissBanner: (id) => set((s) => ({ banners: s.banners.filter((b) => b.id !== id) })),

  currentUser: DEFAULT_USER,
  users: [],
  setCurrentUser: (user) => {
    const { roles, userRoles } = get();
    const myRoleIds = new Set(userRoles.filter((ur) => ur.user_id === user.id).map((ur) => ur.role_id));
    const myRoles = roles.filter((r) => myRoleIds.has(r.id));
    let nextRoleOverride: string | null = null;
    if (myRoles.length > 1) {
      const nonAdmin = myRoles.find(
        (r) =>
          (r.code || '').toLowerCase().replace(/\s+/g, '') !== 'adminapp' &&
          r.name.toLowerCase().replace(/\s+/g, '') !== 'adminapp'
      );
      if (nonAdmin) nextRoleOverride = nonAdmin.name;
    }
    set({ currentUser: user, selectedRoleOverride: nextRoleOverride });
    if (typeof window !== 'undefined') {
      localStorage.setItem('apex_current_user_id', user.id);
    }
    get().refreshNotifications();
  },

  updateUser: async (id, updates, roleIds) => {
    const prevUsers = get().users;
    const prevCurrentUser = get().currentUser;
    try {
      await userService.updateUser(
        id,
        {
          name: updates.name,
          email: updates.email,
          team: updates.team,
          team_id: updates.teamId,
          manager_id: updates.managerId,
          position: updates.position,
          user_role: updates.role,
          image: updates.avatar,
          update_by_id: get().currentUser.id || undefined,
        },
        updates.projectIds
      );
      if (roleIds) {
        await setupService.replaceUserRoles(id, roleIds);
      }
      set((state) => ({
        users: state.users.map((u) => (u.id === id ? { ...u, ...updates } : u)),
        currentUser: state.currentUser.id === id ? { ...state.currentUser, ...updates } : state.currentUser,
        ...(roleIds
          ? {
              userRoles: [
                ...state.userRoles.filter((ur) => ur.user_id !== id),
                ...roleIds.map((role_id) => ({ user_id: id, role_id })),
              ],
            }
          : {}),
      }));
      get().pushToast('Saved', 'User updated.', 'success');
    } catch (err: any) {
      console.error('Failed to sync updateUser to Supabase:', err);
      set({ users: prevUsers, currentUser: prevCurrentUser });
      const msg = err?.message || err?.details || 'Failed to update user.';
      get().pushToast('Error', msg, 'error');
      throw err;
    }
  },

  addUser: async (userData, roleIds) => {
    try {
      const newId = await userService.createUser(
        {
          name: userData.name,
          email: userData.email,
          team: userData.team,
          team_id: userData.teamId,
          manager_id: userData.managerId,
          position: userData.position,
          user_role: userData.role,
          image: userData.avatar,
          create_by_id: get().currentUser.id || undefined,
        },
        userData.projectIds
      );
      if (roleIds && roleIds.length > 0) {
        await setupService.replaceUserRoles(newId, roleIds);
      }
      const newUser: User = {
        ...userData,
        id: newId,
        initials: userData.name.slice(0, 2).toUpperCase(),
        color: '#16A34A',
        createdAt: new Date().toISOString().split('T')[0],
      };
      set((state) => ({
        users: [...state.users, newUser],
        userRoles: roleIds
          ? [...state.userRoles, ...roleIds.map((role_id) => ({ user_id: newId, role_id }))]
          : state.userRoles,
      }));
      get().pushToast('User added');
    } catch (err) {
      console.error('Failed to add user to Supabase:', err);
      get().pushToast('Failed to add user');
    }
  },

  deleteUser: async (id) => {
    const seeDel = get().can('see_deleted');
    set((state) => ({
      users: seeDel
        ? state.users.map((u) => (u.id === id ? { ...u, layout: 'delete' } : u))
        : state.users.filter((u) => u.id !== id),
    }));
    try {
      await userService.updateUser(id, {
        layout: 'delete',
        update_by_id: get().currentUser.id || undefined,
      });
      get().pushToast('User deleted');
    } catch (err) {
      console.error('Failed to delete user:', err);
    }
  },

  purgeUser: async (id) => {
    set((state) => ({ users: state.users.filter((u) => u.id !== id) }));
    try {
      await userService.purgeUser(id);
      get().pushToast('User permanently deleted');
    } catch (err) {
      console.error('Failed to purge user:', err);
    }
  },

  tasks: [],
  loadedTaskRanges: [],
  ensureTaskRangeLoaded: async (week, month, year) => {
    const state = get();
    const need = computeNeededTaskWindow(
      week !== undefined ? week : state.filterWeek,
      month !== undefined ? month : state.filterMonth,
      year !== undefined ? year : state.filterYear
    );
    const missing = computeMissingSlices(state.loadedTaskRanges, need);
    if (missing.length === 0) return;

    const seeDeleted = state.can('see_deleted');
    let nextRanges = state.loadedTaskRanges;
    let mergedTasks = [...state.tasks];
    const byId = new Map(mergedTasks.map((t) => [t.id, t]));

    for (const slice of missing) {
      try {
        const extraRaw = await taskService.fetchTasksInRange(
          new Date(slice.start).toISOString(),
          new Date(slice.end).toISOString(),
          seeDeleted,
          false
        );
        if (extraRaw.length > 0) {
          const newIds = extraRaw.filter((t) => !byId.has(t.id)).map((t) => t.id);
          const combined =
            newIds.length > 0
              ? await taskService.fetchTaskMetaAndHolds(newIds, state.currentUser.id).catch(() => ({
                  fileCounts: {} as Record<string, number>,
                  chatCounts: {} as Record<string, number>,
                  likedTaskIds: new Set<string>(),
                  reactionKinds: {} as Record<string, string>,
                  holdsMap: {} as Record<string, number>,
                }))
              : {
                  fileCounts: {} as Record<string, number>,
                  chatCounts: {} as Record<string, number>,
                  likedTaskIds: new Set<string>(),
                  reactionKinds: {} as Record<string, string>,
                  holdsMap: {} as Record<string, number>,
                };
          const { holdsMap } = combined;
          const hydratedExtra = hydrateTasks(extraRaw, state.projects, state.users, holdsMap).map((t) => {
            const holdHrs = holdsMap[t.id] || 0;
            const isComplete = t.status === TASK_STATUS.COMPLETE;
            return {
              ...t,
              holdHoursTotal: holdHrs,
              performance: isComplete
                ? calcTaskPerformance(t.plannedStart, t.plannedEnd, t.startedAt, t.completedAt, holdHrs)
                : 0,
              fileCount: combined.fileCounts[t.id] ?? 0,
              chatCount: combined.chatCounts[t.id] ?? 0,
              hasLike: combined.likedTaskIds.has(t.id),
            };
          });
          hydratedExtra.forEach((t) => {
            if (!byId.has(t.id)) {
              byId.set(t.id, t);
              mergedTasks.push(t);
            }
          });
        }
        nextRanges = unionTaskRanges(nextRanges, slice);
      } catch (err) {
        console.error('Failed to load extra task range:', err);
      }
    }

    set({ tasks: mergedTasks, loadedTaskRanges: nextRanges });
  },
  viewMode: 'table',
  setViewMode: (mode) => set({ viewMode: mode }),
  cycleViewMode: () => {
    const current = get().viewMode;
    const next: ViewMode = current === 'table' ? 'grid' : current === 'grid' ? 'mindmap' : 'table';
    set({ viewMode: next });
  },
  projectViewMode: 'table',
  setProjectViewMode: (mode) => set({ projectViewMode: mode }),
  userViewMode: 'table',
  setUserViewMode: (mode) => set({ userViewMode: mode }),
  leaveIsGridView: false,
  setLeaveIsGridView: (isGrid) => set({ leaveIsGridView: isGrid }),
  activeChatTaskId: null,
  setActiveChatTaskId: (taskId) => set({ activeChatTaskId: taskId }),
  activeTaskAction: null,
  setActiveTaskAction: (action) => set({ activeTaskAction: action }),
  activeMessageRoomId: null,
  setActiveMessageRoomId: (roomId) => set({ activeMessageRoomId: roomId }),
  activeRdRoomId: null,
  setActiveRdRoomId: (roomId) => set({ activeRdRoomId: roomId }),
  activeMeetingId: null,
  setActiveMeetingId: (meetingId) => set({ activeMeetingId: meetingId }),
  activeMeetingRoomId: null,
  setActiveMeetingRoomId: (roomId) => set({ activeMeetingRoomId: roomId }),
  activeLeaveFocus: null,
  setActiveLeaveFocus: (focus) => set({ activeLeaveFocus: focus }),
  activeTimeSheetDate: null,
  setActiveTimeSheetDate: (date) => set({ activeTimeSheetDate: date }),

  searchTerm: '',
  setSearchTerm: (term) => set({ searchTerm: term }),
  selectedProjectId: 'all',
  setSelectedProjectId: (projectId) => set({ selectedProjectId: projectId }),
  selectedStatus: null,
  setSelectedStatus: (status) => set({ selectedStatus: status }),
  selectedStatuses: [1, 2, 3, 4, 5], // Default: hide Complete (0), show New..Hold (1..5)
  setSelectedStatuses: (selectedStatuses) => set({ selectedStatuses }),
  isAssignedToMe: true,
  setIsAssignedToMe: (toMe) => set({ isAssignedToMe: toMe }),
  filterToday: false,
  setFilterToday: (today) => set({ filterToday: today }),
  filterWeek: String(getIsoWeekInfo(new Date()).week),
  setFilterWeek: (week) => {
    set({ filterWeek: week });
    get().ensureTaskRangeLoaded(week, get().filterMonth, get().filterYear).catch(() => {});
  },
  filterMonth: String(new Date().getMonth() + 1),
  setFilterMonth: (month) => {
    set({ filterMonth: month });
    get().ensureTaskRangeLoaded(get().filterWeek, month, get().filterYear).catch(() => {});
  },
  filterYear: String(new Date().getFullYear()),
  setFilterYear: (year) => {
    set({ filterYear: year });
    get().ensureTaskRangeLoaded(get().filterWeek, get().filterMonth, year).catch(() => {});
  },

  addTask: async (taskData) => {
    const { currentUser } = get();
    try {
      const newTaskId = await taskService.createTask({
        name: taskData.name,
        detail: taskData.detail,
        project_id: taskData.projectId,
        assigned_to_id: taskData.assignedToId || currentUser.id,
        assigned_by_id: taskData.assignedById || currentUser.id,
        create_by_id: currentUser.id || undefined,
        update_by_id: currentUser.id || undefined,
        check_only: Boolean(taskData.checkOnly),
        hours_planned: taskData.hoursPlanned ?? taskData.hoursReport ?? 0,
        hours_ot: taskData.hoursOt ?? 0,
        ot_note: taskData.otNote || undefined,
        folder: taskData.folder || undefined,
        area: taskData.area,
        zone_building: taskData.zoneBuilding || undefined,
        level: taskData.level || undefined,
        eta: taskData.eta || undefined,
        option_id: taskData.optionId || undefined,
        timesheet_type_id: taskData.timesheetTypeId || undefined,
        rd_request_id: taskData.rdRequestId || undefined,
        parent_id: taskData.parentId || undefined,
        planned_start: taskData.plannedStart,
        planned_end: taskData.plannedEnd,
        borrow_info: taskData.borrowInfo || undefined,
      });

      const rawTask: TaskItem = {
        id: newTaskId,
        name: taskData.name || 'New Task',
        detail: taskData.detail || '',
        projectId: taskData.projectId || '',
        projectName: '',
        projectKey: '',
        parentId: taskData.parentId || null,
        checkOnly: Boolean(taskData.checkOnly),
        status: TASK_STATUS.NEW,
        statusName: getTaskStatusName(TASK_STATUS.NEW),
        assignedToId: taskData.assignedToId || currentUser.id,
        assignedToName: '',
        assignedById: taskData.assignedById || currentUser.id,
        assignedByName: currentUser.name,
        deadlineText: taskData.deadlineText || '',
        plannedStart: taskData.plannedStart,
        plannedEnd: taskData.plannedEnd,
        hoursPlanned: taskData.hoursPlanned ?? 0,
        hoursReport: taskData.hoursPlanned ?? 0,
        hoursOt: taskData.hoursOt ?? 0,
        otNote: taskData.otNote,
        folder: taskData.folder,
        area: taskData.area,
        zoneBuilding: taskData.zoneBuilding,
        level: taskData.level,
        eta: taskData.eta,
        optionId: taskData.optionId || null,
        timesheetTypeId: taskData.timesheetTypeId || null,
        rdRequestId: taskData.rdRequestId || null,
        progress: 0,
        performance: 0,
        fileCount: 0,
        chatCount: 0,
        hasLike: false,
        isHeld: false,
        createdAt: new Date().toISOString(),
      };

      const existingById = new Map(get().tasks.map((t) => [t.id, t]));
      existingById.set(rawTask.id, rawTask);
      const rootForNew = findRootTask(rawTask, existingById);
      const [hydrated] = hydrateTasks(
        [{ ...rawTask, rootId: rootForNew.id, hoursReport: computeTaskHoursReport(rawTask, rootForNew, 0) }],
        get().projects,
        get().users
      );
      set((state) => ({
        tasks: [
          { ...hydrated, rootId: rootForNew.id, hoursReport: computeTaskHoursReport(hydrated, rootForNew, 0) },
          ...state.tasks,
        ],
      }));
      broadcastTaskSync({ op: 'insert', task: hydrated });

      if (rawTask.optionId && !rawTask.parentId) {
        get().recalcOptionBudget(rawTask.optionId).catch(() => {});
      }

      if (rawTask.assignedToId && rawTask.assignedToId !== currentUser.id) {
        notifyService
          .insertNotify({
            send_to_id: rawTask.assignedToId,
            create_by_id: currentUser.id,
            kind: 'assign',
            title: `${currentUser.name} assigned a task`,
            body: `[${hydrated.projectKey}] ${hydrated.name}`,
            task_id: newTaskId,
          })
          .catch(() => {});
      }

      get().pushToast('Task created');
      return newTaskId;
    } catch (err) {
      console.error('Failed to create task on Supabase:', err);
      get().pushToast('Failed to create task');
      return null;
    }
  },

  updateTaskStatus: async (taskId, status, comment) => {
    const { currentUser, tasks } = get();
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    const norm = normalizeTaskStatus(status);
    const statusName = getTaskStatusName(norm);
    const nowIso = new Date().toISOString();

    const childIds = new Set<string>();
    if (norm === TASK_STATUS.COMPLETE) {
      const queue = [taskId];
      while (queue.length > 0) {
        const curId = queue.shift()!;
        tasks.forEach((c) => {
          if (c.parentId === curId && !childIds.has(c.id)) {
            childIds.add(c.id);
            queue.push(c.id);
          }
        });
      }
    }

    let updatedTasks = tasks.map((t) => {
      if (t.id !== taskId && !childIds.has(t.id)) return t;
      const isComp = norm === TASK_STATUS.COMPLETE;
      const startRef = t.startedAt || t.plannedStart || t.createdAt || nowIso;
      const hrsComp = isComp
        ? computeNetTaskHoursComplete({ ...t, completedAt: nowIso }, tasks, nowIso)
        : t.hoursComplete;
      const hrsOt = isComp ? overtimeHours(startRef, nowIso) : t.hoursOt;
      const perf = isComp ? calcTaskPerformance(t.plannedStart, t.plannedEnd, startRef, nowIso, t.holdHoursTotal || 0) : t.performance;
      return {
        ...t,
        status: norm,
        statusName,
        isHeld: norm === TASK_STATUS.HOLD,
        progress: isComp ? 100 : t.progress,
        completedAt: isComp ? nowIso : t.completedAt,
        hoursComplete: hrsComp,
        hoursReport: isComp ? Math.max(0, (hrsComp || 0) - (t.holdHoursTotal || 0)) : t.hoursReport,
        hoursOt: hrsOt,
        performance: perf,
        reviewComment: comment !== undefined ? comment : t.reviewComment,
        hasLike: false,
      };
    });

    // If a checkOnly child was completed/updated while its parent is already Complete, recalculate parent's net hours_complete
    let updatedParent: TaskItem | undefined;
    if (norm === TASK_STATUS.COMPLETE && target.checkOnly && target.parentId) {
      const parentTask = updatedTasks.find((t) => t.id === target.parentId);
      if (parentTask && normalizeTaskStatus(parentTask.status) === TASK_STATUS.COMPLETE) {
        const netParentHrs = computeNetTaskHoursComplete(parentTask, updatedTasks, nowIso);
        const holdHrs = parentTask.holdHoursTotal || 0;
        updatedParent = {
          ...parentTask,
          hoursComplete: netParentHrs,
          hoursReport: Math.max(0, netParentHrs - holdHrs),
        };
        updatedTasks = updatedTasks.map((t) => (t.id === updatedParent!.id ? updatedParent! : t));
      }
    }

    set({ tasks: updatedTasks });

    const primaryUpdated = updatedTasks.find((t) => t.id === taskId);
    if (primaryUpdated) {
      broadcastTaskSync({
        op: 'patch',
        ids: [taskId, ...childIds],
        patch: {
          status: norm,
          statusName,
          isHeld: norm === TASK_STATUS.HOLD,
          progress: primaryUpdated.progress,
          completedAt: primaryUpdated.completedAt,
          hoursComplete: primaryUpdated.hoursComplete,
          hoursReport: primaryUpdated.hoursReport,
          hoursOt: primaryUpdated.hoursOt,
          performance: primaryUpdated.performance,
          reviewComment: primaryUpdated.reviewComment,
          hasLike: false,
        },
      });
    }
    if (updatedParent) {
      broadcastTaskSync({
        op: 'patch',
        ids: [updatedParent.id],
        patch: {
          hoursComplete: updatedParent.hoursComplete,
          hoursReport: updatedParent.hoursReport,
        },
      });
    }

    try {
      await taskService.updateTaskStatus(
        target,
        norm,
        currentUser.id,
        comment,
        norm === TASK_STATUS.COMPLETE ? primaryUpdated?.hoursComplete : undefined
      );
      for (const cid of childIds) {
        const child = updatedTasks.find((c) => c.id === cid);
        if (child) {
          await taskService.updateTaskStatus(
            child,
            norm,
            currentUser.id,
            comment,
            norm === TASK_STATUS.COMPLETE ? child.hoursComplete : undefined
          );
        }
      }
      if (updatedParent && updatedParent.hoursComplete !== undefined) {
        await taskService.updateTaskHoursComplete(updatedParent.id, updatedParent.hoursComplete, currentUser.id);
      }

      // Auto-sync linked R&D request status based on all non-deleted subtasks (or tasks) for rd_request_id
      if (target.rdRequestId) {
        const rdTasks = await taskService.fetchTasksByRdRequest(target.rdRequestId);
        const activeRdTasks = rdTasks.filter((t) => !t.isDeleted);
        const subTasks = activeRdTasks.filter((t) => Boolean(t.parentId));
        const pool = subTasks.length > 0 ? subTasks : activeRdTasks;
        if (pool.length > 0) {
          const allComplete = pool.every((t) => normalizeTaskStatus(t.status) === TASK_STATUS.COMPLETE);
          const allCheckedOrComplete = pool.every((t) => {
            const st = normalizeTaskStatus(t.status);
            return st === TASK_STATUS.CHECKED || st === TASK_STATUS.COMPLETE;
          });
          let nextRdStatus: 'in_progress' | 'review' | 'done' | null = null;
          if (allComplete) {
            nextRdStatus = 'done';
          } else if (allCheckedOrComplete) {
            nextRdStatus = 'review';
          } else if (norm === TASK_STATUS.RECHECKED || norm === TASK_STATUS.START) {
            nextRdStatus = 'in_progress';
          }

          if (nextRdStatus) {
            const supabase = getSupabase();
            const { data: rdRow } = await supabase
              .from('APEX_RD_Request')
              .select('id, code, title, status, created_by_id, assigned_to_id, assignee_ids')
              .eq('id', target.rdRequestId)
              .maybeSingle();
            if (rdRow && rdRow.status !== nextRdStatus && rdRow.status !== 'rejected') {
              await supabase
                .from('APEX_RD_Request')
                .update({ status: nextRdStatus, update_at: nowIso, updated_at: nowIso })
                .eq('id', rdRow.id)
                .then(({ error }) => {
                  if (error) {
                    return supabase
                      .from('APEX_RD_Request')
                      .update({ status: nextRdStatus, updated_at: nowIso })
                      .eq('id', rdRow.id);
                  }
                });
              // Auto-complete parent Plan task when all subtasks are Complete
              if (nextRdStatus === 'done') {
                const parentPlan = activeRdTasks.find((t) => !t.parentId && normalizeTaskStatus(t.status) !== TASK_STATUS.COMPLETE);
                if (parentPlan) {
                  await taskService.updateTaskStatus(parentPlan, TASK_STATUS.COMPLETE, currentUser.id, comment);
                }
              }
              const notifyIds = Array.from(
                new Set([
                  rdRow.created_by_id,
                  rdRow.assigned_to_id,
                  ...(Array.isArray(rdRow.assignee_ids) ? rdRow.assignee_ids : []),
                ].filter((id: any) => id && id !== currentUser.id))
              ) as string[];
              const label = nextRdStatus === 'done' ? 'Done' : nextRdStatus === 'review' ? 'Review / QA' : 'In Progress';
              for (const uid of notifyIds) {
                notifyService
                  .insertNotify({
                    send_to_id: uid,
                    create_by_id: currentUser.id,
                    kind: 'rd',
                    title: `[R&D] ${rdRow.code || 'RD'} → ${label}`,
                    body: `Auto-updated from task "${target.name}" (${statusName}).`,
                    task_id: target.id,
                  })
                  .catch(() => {});
              }
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to update task status on Supabase:', err);
      get().pushToast('Failed to update task status');
    }
  },

  markTaskRead: (taskId, kind) => {
    set((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId ? (kind === 'chat' ? { ...t, chatCount: 0 } : { ...t, fileCount: 0 }) : t
      ),
    }));
    // Auto-read related Task chat / file notifications immediately when opened
    if (kind === 'chat') {
      get().markNotificationsReadByContext({ taskId, kinds: ['task_chat'] });
    } else if (kind === 'file') {
      get().markNotificationsReadByContext({ taskId, kinds: ['task_file'] });
    }
  },

  toggleTaskLike: async (taskId, kind = 'like') => {
    const { currentUser, tasks } = get();
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    const removing = Boolean(target.hasLike) && kind === 'like';
    set({
      tasks: tasks.map((t) => (t.id === taskId ? { ...t, hasLike: !removing } : t)),
    });

    try {
      await taskService.setTaskReaction(taskId, currentUser.id, removing ? null : kind);
      if (!removing && target.assignedToId && target.assignedToId !== currentUser.id) {
        await notifyService.insertNotify({
          send_to_id: target.assignedToId,
          create_by_id: currentUser.id,
          kind: 'like',
          title: `${currentUser.name} liked ${target.name}`,
          body: target.name,
          task_id: taskId,
        });
      }
    } catch (err) {
      console.error('Failed to toggle task reaction on Supabase:', err);
    }
  },

  toggleTaskHold: async (taskId) => {
    const { currentUser, tasks } = get();
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    try {
      const nextStatus = await taskService.toggleTaskHold(target, currentUser.id);
      set({
        tasks: get().tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: nextStatus,
                statusName: getTaskStatusName(nextStatus),
                isHeld: nextStatus === TASK_STATUS.HOLD,
              }
            : t
        ),
      });
      broadcastTaskSync({
        op: 'patch',
        ids: [taskId],
        patch: {
          status: nextStatus,
          statusName: getTaskStatusName(nextStatus),
          isHeld: nextStatus === TASK_STATUS.HOLD,
        },
      });
    } catch (err) {
      console.error('Failed to toggle task hold on Supabase:', err);
      get().pushToast('Failed to toggle hold');
    }
  },

  deleteTask: async (taskId) => {
    const { tasks } = get();
    // Collect subtree leaves-first matching TaskViewModel.ConfirmDeleteAsync
    const toDelete: string[] = [];
    const collect = (id: string) => {
      tasks.filter((t) => t.parentId === id).forEach((c) => collect(c.id));
      toDelete.push(id);
    };
    collect(taskId);

    const deleteSet = new Set(toDelete);
    const affectedOptionIds = Array.from(
      new Set(
        tasks
          .filter((t) => deleteSet.has(t.id) && !t.parentId && t.optionId)
          .map((t) => t.optionId!)
      )
    );
    set({ tasks: tasks.filter((t) => !deleteSet.has(t.id)) });
    broadcastTaskSync({ op: 'delete', ids: toDelete });
    try {
      await taskService.deleteTaskTree(toDelete);
      for (const optId of affectedOptionIds) {
        await get().recalcOptionBudget(optId);
      }
      get().pushToast('Task deleted');
    } catch (err) {
      console.error('Failed to delete task on Supabase:', err);
      get().pushToast('Failed to delete task');
    }
  },

  notifications: [],
  unreadNotifyCount: 0,
  markAllNotificationsAsRead: async () => {
    const { currentUser, notifications } = get();
    set({
      notifications: notifications.map((n) => ({ ...n, isRead: true })),
      unreadNotifyCount: 0,
    });
    if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
      window.electronAPI.setBadge(0);
    }
    broadcastNotifySync({ op: 'read_all', userId: currentUser.id });
    try {
      await notifyService.markAllAsRead(currentUser.id);
    } catch (err) {
      console.error('Failed to mark all notifications read:', err);
    }
  },

  markNotificationAsRead: async (id) => {
    const { notifications, currentUser } = get();
    const target = notifications.find((n) => n.id === id);
    const updated = notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));
    const unread = updated.filter((n) => !n.isRead).length;
    set({
      notifications: updated,
      unreadNotifyCount: unread,
    });
    if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
      window.electronAPI.setBadge(unread);
    }
    broadcastNotifySync({ op: 'read_one', userId: currentUser.id, id });
    try {
      await notifyService.markAsRead(id);
      if (
        target &&
        !target.isRead &&
        target.createById &&
        target.createById !== currentUser.id &&
        target.kind !== 'received'
      ) {
        notifyService
          .insertNotify({
            send_to_id: target.createById,
            create_by_id: currentUser.id,
            kind: 'received',
            title: `${currentUser.name} received`,
            body: target.title,
            task_id: target.taskId,
            room_id: target.roomId,
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    }
  },

  refreshNotifications: async () => {
    const { currentUser, users } = get();
    if (!currentUser.id) return;
    try {
      const items = await notifyService.fetchNotifications(currentUser.id);
      const uMap = new Map(users.map((u) => [u.id, u.name]));
      const enriched = items.map((n) => ({
        ...n,
        fromName: n.createById ? uMap.get(n.createById) || 'System' : 'System',
      }));
    const unread = enriched.filter((n) => !n.isRead).length;
    set({
      notifications: enriched,
      unreadNotifyCount: unread,
    });
    if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
      window.electronAPI.setBadge(unread);
    }
  } catch (err) {
    console.error('Failed to fetch notifications from Supabase:', err);
  }
},

pendingLeaveReviewCount: 0,
myUpcomingMeetings: [],
myOpenRdItems: [],
myOpenRdCount: 0,
refreshPendingLeaveCount: async () => {
  const { currentUser } = get();
  if (!currentUser.id) return;
  try {
    const leaves = await leaveService.fetchLeavesForUser(currentUser.id);
    const pending = leaves.filter((l) => l.status === 'pending' && l.approverId === currentUser.id).length;
    set({ pendingLeaveReviewCount: pending });
  } catch {
    // ignore
  }
},
refreshMyBadgesAndUpcoming: async () => {
  const { currentUser } = get();
  if (!currentUser?.id) return;
  const uid = currentUser.id;
  const nowIso = new Date().toISOString();
  const supabase = getSupabase();
  try {
    const [mtgRes, rdRes] = await Promise.all([
      supabase
        .from('APEX_Meeting')
        .select('id, title, start_at, end_at, location_label, meeting_link, organizer_id, attendee_ids, status, layout')
        .eq('status', 'scheduled')
        .gte('end_at', nowIso)
        .or(`organizer_id.eq.${uid},attendee_ids.cs.{${uid}}`),
      supabase
        .from('APEX_RD_Request')
        .select('id, status, assignee_ids, assigned_to_id, layout')
        .not('status', 'in', '(done,rejected)')
        .or(`assigned_to_id.eq.${uid},assignee_ids.cs.{${uid}}`),
    ]);

    const myUpcomingMeetings = (mtgRes.data || [])
      .filter((m: any) => (m.layout || '').toLowerCase() !== 'delete')
      .map((m: any) => ({
        id: m.id,
        title: m.title || 'Meeting',
        startAt: m.start_at,
        endAt: m.end_at,
        locationLabel: m.location_label || '',
        meetingLink: m.meeting_link || undefined,
        organizerId: m.organizer_id || '',
        attendeeIds: Array.isArray(m.attendee_ids) ? m.attendee_ids.filter(Boolean) : [],
        status: m.status || 'scheduled',
        layout: m.layout || undefined,
      }));

    const myOpenRdItems = (rdRes.data || [])
      .filter((r: any) => (r.layout || '').toLowerCase() !== 'delete')
      .map((r: any) => ({
        id: r.id,
        status: r.status || 'new',
        assigneeIds: Array.isArray(r.assignee_ids) ? r.assignee_ids.filter(Boolean) : [],
        assignedToId: r.assigned_to_id || undefined,
        layout: r.layout || undefined,
      }));

    set({
      myUpcomingMeetings,
      myOpenRdItems,
      myOpenRdCount: myOpenRdItems.length,
    });
  } catch (err) {
    console.error('Failed to fetch Meeting/R&D badges:', err);
  }
},

  markNotificationsReadByContext: async (opts, forceDb = false) => {
    const { notifications, currentUser } = get();
    if (!currentUser?.id) return;

    const matchNotif = (n: NotificationItem): boolean => {
      if (n.isRead) return false;
      const k = (n.kind || '').toLowerCase();
      if (opts.roomId) return n.roomId === opts.roomId;
      if (opts.borrowId) return n.borrowId === opts.borrowId;
      if (opts.taskId) {
        if (n.taskId !== opts.taskId) return false;
        if (opts.kinds && opts.kinds.length > 0) {
          return opts.kinds.map((x) => x.toLowerCase()).includes(k);
        }
        return true;
      }
      if (opts.kind) {
        const target = opts.kind.toLowerCase();
        if (k === target) return true;
        // Also match legacy notifications inferred by title/body prefix
        const tl = (n.title || '').toLowerCase();
        if (target === 'rd' && (tl.startsWith('[r&d]') || tl.startsWith('r&d '))) return true;
        if (target === 'meeting' && (tl.startsWith('[meeting]') || tl.startsWith('meeting '))) return true;
        if (target === 'timesheet' && tl.includes('timesheet')) return true;
        return false;
      }
      if (opts.kinds && opts.kinds.length > 0) {
        return opts.kinds.map((x) => x.toLowerCase()).includes(k);
      }
      return false;
    };

    const matchedIds = notifications.filter(matchNotif).map((n) => n.id);
    if (matchedIds.length === 0 && !forceDb) return;

    if (matchedIds.length > 0) {
      const idSet = new Set(matchedIds);
      const updated = notifications.map((n) => (idSet.has(n.id) ? { ...n, isRead: true } : n));
      const unread = updated.filter((n) => !n.isRead).length;
      set((s) => ({
        notifications: updated,
        unreadNotifyCount: unread,
        banners: s.banners.filter((b) => !idSet.has(b.id)),
      }));
      if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
        window.electronAPI.setBadge(unread);
      }
      broadcastNotifySync({ op: 'read_many', userId: currentUser.id, ids: matchedIds });
    }

    try {
      await notifyService.markContextRead(currentUser.id, opts);
    } catch (err) {
      console.error('Failed to mark context notifications read:', err);
    }
  },

ensureTaskLoadedById: async (taskId) => {
  if (!taskId) return null;
  const existing = get().tasks.find((t) => t.id === taskId);
  if (existing) return existing;
  try {
    const row = await taskService.fetchTaskById(taskId);
    if (!row) return null;
    if (!get().can('see_deleted') && row.isDeleted) return null;
    const meta = await taskService.fetchTaskMetaAndHolds([taskId], get().currentUser.id).catch(() => null);
    const holdHrs = meta?.holdsMap[taskId] ?? 0;
    const [hydrated] = hydrateTasks([row], get().projects, get().users, meta?.holdsMap || {});
    const enriched: TaskItem = {
      ...hydrated,
      holdHoursTotal: holdHrs,
      performance:
        hydrated.status === TASK_STATUS.COMPLETE
          ? calcTaskPerformance(hydrated.plannedStart, hydrated.plannedEnd, hydrated.startedAt, hydrated.completedAt, holdHrs)
          : 0,
      fileCount: meta?.fileCounts[taskId] ?? 0,
      chatCount: meta?.chatCounts[taskId] ?? 0,
      hasLike: meta?.likedTaskIds.has(taskId) ?? false,
    };
    set((s) => {
      const exists = s.tasks.some((t) => t.id === taskId);
      return {
        tasks: exists
          ? s.tasks.map((t) => (t.id === taskId ? { ...t, ...enriched } : t))
          : [enriched, ...s.tasks],
      };
    });
    return enriched;
  } catch (err) {
    console.error('Failed to fetch task by id for deep-link:', err);
    return null;
  }
},

openDeepLink: async (payload) => {
  if (!payload || typeof payload !== 'object') return;
  if (payload.notification) {
    await get().openNotification(payload.notification as NotificationItem);
    return;
  }
  if (payload.meetingId) {
    set({ activeTab: 'Meeting', activeMeetingId: payload.meetingId, activeMeetingRoomId: payload.roomId || null });
    return;
  }
  if (payload.taskId) {
    await get().ensureTaskLoadedById(payload.taskId);
    set({
      activeTab: 'Task',
      activeTaskAction: payload.openMode === 'files' || payload.openMode === 'edit' || payload.openMode === 'duplicate' ? payload.openMode : 'chat',
      activeChatTaskId: payload.taskId,
    });
    return;
  }
  if (payload.roomId) {
    if (payload.tab === 'RD') {
      set({ activeTab: 'RD', activeRdRoomId: payload.roomId });
      return;
    }
    if (payload.tab === 'Meeting') {
      set({ activeTab: 'Meeting', activeMeetingRoomId: payload.roomId });
      return;
    }
    // Fallback for old R&D or Meeting room notifies sent with kind='message'
    try {
      const supabase = getSupabase();
      const { data: rdMatch } = await supabase
        .from('APEX_RD_Request')
        .select('id')
        .eq('chat_room_id', payload.roomId)
        .maybeSingle();
      if (rdMatch) {
        set({ activeTab: 'RD', activeRdRoomId: payload.roomId });
        return;
      }
      const { data: mtgMatch } = await supabase
        .from('APEX_Meeting')
        .select('id')
        .eq('chat_room_id', payload.roomId)
        .maybeSingle();
      if (mtgMatch) {
        set({ activeTab: 'Meeting', activeMeetingId: mtgMatch.id, activeMeetingRoomId: payload.roomId });
        return;
      }
    } catch {
      // fall through to Message
    }
    set({ activeTab: (payload.tab as NavTab) || 'Message', activeMessageRoomId: payload.roomId });
    return;
  }
  if (payload.leaveUserId) {
    set({ activeTab: 'Leave', activeLeaveFocus: { userId: payload.leaveUserId, date: payload.date } });
    return;
  }
  if (payload.tab) {
    get().setActiveTab(payload.tab as NavTab);
    if (payload.tab === 'TimeSheet' && payload.date) {
      set({ activeTimeSheetDate: payload.date });
    }
  }
},

openNotification: async (item) => {
  await get().markNotificationAsRead(item.id);
  get().dismissBanner(item.id);

  const k = (item.kind || '').toLowerCase();
  const titleLower = (item.title || '').toLowerCase();
  const bodyLower = (item.body || '').toLowerCase();
  const openMode: 'chat' | 'files' = k.includes('file') || titleLower.includes('file') ? 'files' : 'chat';

  if (k === 'leave') {
    await get().markNotificationsReadByContext({ kind: 'leave' }, true);
    set({
      activeTab: 'Leave',
      activeLeaveFocus: { userId: item.createById || undefined, date: item.createdAt || undefined },
    });
  } else if (k === 'timesheet' || titleLower.includes('timesheet') || bodyLower.includes('timesheet')) {
    await get().markNotificationsReadByContext({ kind: 'timesheet' }, true);
    set({ activeTab: 'TimeSheet', activeTimeSheetDate: item.createdAt || new Date().toISOString() });
  } else if (k === 'rd' || titleLower.startsWith('[r&d]') || titleLower.startsWith('r&d ')) {
    await get().markNotificationsReadByContext(item.roomId ? { roomId: item.roomId } : { kind: 'rd' }, true);
    set({ activeTab: 'RD', activeRdRoomId: item.roomId || null });
  } else if (k === 'meeting' || titleLower.startsWith('[meeting]') || titleLower.startsWith('meeting ')) {
    await get().markNotificationsReadByContext(item.roomId ? { roomId: item.roomId } : { kind: 'meeting' }, true);
    let meetingId: string | null = null;
    if (item.roomId) {
      try {
        const { data: mtgMatch } = await getSupabase()
          .from('APEX_Meeting')
          .select('id')
          .eq('chat_room_id', item.roomId)
          .maybeSingle();
        if (mtgMatch?.id) meetingId = mtgMatch.id;
      } catch {
        // fallback to roomId match in MeetingView
      }
    }
    set({ activeTab: 'Meeting', activeMeetingId: meetingId, activeMeetingRoomId: item.roomId || null });
  } else if (item.roomId) {
    // Mark ALL unread notifications of this exact room read immediately (like WhatsApp/Slack/Teams)
    await get().markNotificationsReadByContext({ roomId: item.roomId }, true);
    // Fallback for old notifications saved before kind='rd'/'meeting' fix
    try {
      const supabase = getSupabase();
      const { data: rdMatch } = await supabase
        .from('APEX_RD_Request')
        .select('id')
        .eq('chat_room_id', item.roomId)
        .maybeSingle();
      if (rdMatch) {
        set({ activeTab: 'RD', activeRdRoomId: item.roomId });
        return;
      }
      const { data: mtgMatch } = await supabase
        .from('APEX_Meeting')
        .select('id')
        .eq('chat_room_id', item.roomId)
        .maybeSingle();
      if (mtgMatch) {
        set({ activeTab: 'Meeting', activeMeetingId: mtgMatch.id, activeMeetingRoomId: item.roomId });
        return;
      }
    } catch {
      // fall through to Message
    }
    set({ activeTab: 'Message', activeMessageRoomId: item.roomId });
  } else if (item.borrowId) {
    await get().markNotificationsReadByContext({ borrowId: item.borrowId }, true);
    if (item.taskId) {
      await get().ensureTaskLoadedById(item.taskId);
      set({ activeTab: 'Task', activeTaskAction: 'chat', activeChatTaskId: item.taskId });
    } else {
      set({ borrowReviewNotify: item });
    }
  } else if (item.taskId) {
    await get().markNotificationsReadByContext({ taskId: item.taskId }, true);
    await get().ensureTaskLoadedById(item.taskId);
    set({ activeTab: 'Task', activeTaskAction: openMode, activeChatTaskId: item.taskId });
  }
},

  projects: [],
  addProject: async (projectData, memberIds) => {
    try {
      const newId = await projectService.createProject(
        {
          name: projectData.name,
          key: projectData.key,
          number: projectData.number || projectData.code || '',
          color: projectData.color,
          revit_version: projectData.revitVersion || projectData.year || '',
          description: projectData.description,
          image: projectData.image,
          layout: projectData.layout,
          create_by_id: get().currentUser.id || undefined,
        },
        memberIds
      );
      const newProj: Project = {
        id: newId,
        name: projectData.name || 'New Project',
        key: projectData.key || 'PROJ',
        number: projectData.number || '',
        code: projectData.number || '',
        color: projectData.color || '#3B82F6',
        badge: (projectData.key || 'PR').slice(0, 2).toUpperCase(),
        revitVersion: projectData.revitVersion || projectData.year || '-',
        year: projectData.revitVersion || projectData.year || '-',
        createdAt: new Date().toISOString().split('T')[0],
        memberCount: memberIds ? memberIds.length : 0,
        memberIds: memberIds || [],
        taskCount: 0,
      };
      set((state) => ({ projects: [...state.projects, newProj] }));
      get().pushToast('Project added');
    } catch (err) {
      console.error('Failed to add project on Supabase:', err);
      get().pushToast('Failed to add project');
    }
  },

  updateProject: async (id, updates, memberIds) => {
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    }));
    try {
      await projectService.updateProject(
        id,
        {
          name: updates.name,
          key: updates.key,
          number: updates.number ?? updates.code,
          color: updates.color,
          revit_version: updates.revitVersion ?? updates.year,
          description: updates.description,
          image: updates.image,
          status: updates.status,
          update_by_id: get().currentUser.id || undefined,
        },
        memberIds
      );
      get().pushToast('Project updated');
    } catch (err) {
      console.error('Failed to update project on Supabase:', err);
      get().pushToast('Failed to update project');
    }
  },

  updateProjectOption: async (projectId, optionId, updates) => {
    const allTasks = get().tasks;
    let nextRemaining: number | undefined;
    const proj = get().projects.find((p) => p.id === projectId);
    const curOpt = proj?.options?.find((o) => o.id === optionId);
    if (curOpt && curOpt.optionType === 'new_design' && updates.budgetHours !== undefined) {
      const directSum = allTasks
        .filter((t) => !t.isDeleted && !t.parentId && t.optionId === optionId)
        .reduce((acc, t) => acc + (Number(t.hoursPlanned) || 0), 0);
      nextRemaining = Math.round((updates.budgetHours - directSum) * 100) / 100;
    }

    set((state) => ({
      projects: state.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              options: (p.options || []).map((o) =>
                o.id === optionId
                  ? {
                      ...o,
                      status: updates.status ?? o.status,
                      budgetHours: updates.budgetHours ?? o.budgetHours,
                      remainingHours: nextRemaining ?? o.remainingHours,
                    }
                  : o
              ),
            }
          : p
      ),
    }));

    try {
      const dbPayload: { status?: 'active' | 'deactivate'; budget_hours?: number; remaining_hours?: number } = {};
      if (updates.status !== undefined) dbPayload.status = updates.status;
      if (updates.budgetHours !== undefined) dbPayload.budget_hours = updates.budgetHours;
      if (nextRemaining !== undefined) dbPayload.remaining_hours = nextRemaining;
      await projectService.updateProjectOption(optionId, dbPayload);
      get().pushToast('Project option updated');
    } catch (err) {
      console.error('Failed to update project option:', err);
      get().pushToast('Failed to update project option', undefined, 'error');
    }
  },

  recalcOptionBudget: async (optionId) => {
    if (!optionId) return;
    const { projects, tasks } = get();
    let targetProjId = '';
    let targetOpt: NonNullable<Project['options']>[number] | undefined;
    for (const p of projects) {
      const found = p.options?.find((o) => o.id === optionId);
      if (found) {
        targetProjId = p.id;
        targetOpt = found;
        break;
      }
    }
    if (!targetOpt) return;
    const { budgetHours, remainingHours } = await projectService.recalcOptionBudget(targetOpt, tasks);
    set((state) => ({
      projects: state.projects.map((p) =>
        p.id === targetProjId
          ? {
              ...p,
              options: (p.options || []).map((o) =>
                o.id === optionId ? { ...o, budgetHours, remainingHours } : o
              ),
            }
          : p
      ),
    }));
  },

  archiveProject: async (id) => {
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, status: 'archive' } : p)),
    }));
    try {
      await projectService.setProjectStatus(id, 'archive');
      get().pushToast('Project archived');
    } catch (err) {
      console.error('Failed to archive project:', err);
      get().pushToast('Failed to archive project', undefined, 'error');
    }
  },

  restoreProject: async (id) => {
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, status: 'active' } : p)),
    }));
    try {
      await projectService.setProjectStatus(id, 'active');
      get().pushToast('Project restored');
    } catch (err) {
      console.error('Failed to restore project:', err);
      get().pushToast('Failed to restore project', undefined, 'error');
    }
  },

  deleteProject: async (id) => {
    const seeDel = get().can('see_deleted');
    set((state) => ({
      projects: seeDel
        ? state.projects.map((p) => (p.id === id ? { ...p, layout: 'delete' } : p))
        : state.projects.filter((p) => p.id !== id),
    }));
    try {
      await projectService.updateProject(id, {
        layout: 'delete',
        update_by_id: get().currentUser.id || undefined,
      });
      get().pushToast('Project deleted');
    } catch (err) {
      console.error('Failed to delete project:', err);
    }
  },

  purgeProject: async (id) => {
    set((state) => ({ projects: state.projects.filter((p) => p.id !== id) }));
    try {
      await projectService.purgeProject(id);
      get().pushToast('Project permanently deleted');
    } catch (err) {
      console.error('Failed to purge project:', err);
    }
  },

  initData: async () => {
    set({ isLoadingData: true });
    try {
      const [users, projects, roles, userRoles, appSettings, statusColors] = await Promise.all([
        userService.fetchUsers().catch(() => []),
        projectService.fetchProjects().catch(() => []),
        setupService.fetchRoles().catch(() => []),
        setupService.fetchUserRoles().catch(() => []),
        setupService.fetchAppSettings().catch(() => get().appSettings),
        setupService.fetchStatusColors().catch(() => []),
      ]);

      // Resolve currentUser: Electron uses OutlookEmail (getSystemUser); Web uses Microsoft OAuth session
      const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI?.getSystemUser);
      let current = get().currentUser;

      if (!isElectron) {
        const params = new URLSearchParams(window.location.search || window.location.hash.replace(/^#/, '?'));
        const oauthErr = params.get('error_description') || params.get('error');
        const { data: sessionData } = await getSupabase().auth.getSession();
        const providerToken = (sessionData?.session as any)?.provider_token as string | undefined;
        if (providerToken && typeof window !== 'undefined') {
          localStorage.setItem('apex_ms_provider_token', providerToken);
        }
        const sessionEmail = sessionData?.session?.user?.email?.trim() || '';

        if (!sessionEmail) {
          set({
            authState: 'unauthenticated',
            authEmail: null,
            authError: oauthErr || get().authError,
            isLoadingData: false,
  isTabLoading: false,
  setTabLoading: (isTabLoading) => set({ isTabLoading }),
          });
          return;
        }

        const lower = sessionEmail.toLowerCase();
        const activeUsers = users.filter((u) => (u.layout || '').toLowerCase() !== 'delete');
        const matched =
          activeUsers.find((u) => u.email.toLowerCase() === lower) ||
          activeUsers.find((u) => u.email.toLowerCase().startsWith(lower.split('@')[0] + '@'));

        if (!matched) {
          set({
            authState: 'unauthenticated',
            authEmail: sessionEmail,
            authError: `No APEX user found for ${sessionEmail}. Please sign in with your company Outlook account.`,
            isLoadingData: false,
  isTabLoading: false,
  setTabLoading: (isTabLoading) => set({ isTabLoading }),
          });
          return;
        }

        current = matched;
        localStorage.setItem('apex_current_user_id', matched.id);
        set({ authState: 'authenticated', authEmail: sessionEmail, authError: null });
      } else if (!hasInitializedUser || !current.id || !users.some((u) => u.id === current.id)) {
        hasInitializedUser = true;
        let matched: User | undefined;

        try {
          const sysUser = await window.electronAPI!.getSystemUser();
          if (sysUser) {
            const lower = sysUser.toLowerCase().trim();
            const activeUsers = users.filter((u) => (u.layout || '').toLowerCase() !== 'delete');
            matched =
              activeUsers.find((u) => u.email.toLowerCase() === lower) ||
              activeUsers.find((u) => u.email.toLowerCase().startsWith(lower.split('@')[0] + '@')) ||
              activeUsers.find((u) => u.name.toLowerCase().includes(lower.split('.')[0]));
            if (!matched && lower.includes('@')) {
              get().pushToast('Account', `No APEX user for ${sysUser}`, 'info');
            }
          }
        } catch {
          // ignore
        }

        if (!matched) {
          const savedId =
            typeof window !== 'undefined' ? localStorage.getItem('apex_current_user_id') : null;
          matched = savedId ? users.find((u) => u.id === savedId) : undefined;
        }

        current =
          matched ||
          users.find((u) => u.name.toLowerCase().includes('nhan nguyen')) ||
          users[0] ||
          DEFAULT_USER;
        set({ authState: 'authenticated' });
      } else {
        current = users.find((u) => u.id === current.id) || current;
        set({ authState: 'authenticated' });
      }

      const operatorIsAdminApp =
        get().operatorIsAdminApp ||
        isAdminAppRole(current.id, current.role, roles, userRoles) ||
        current.email.toLowerCase() === 'khanh.nguyen@rincovitch.com.au' ||
        current.name.toLowerCase().includes('khanh');

      // Default Permission: if user has >1 role, pick non-Admin-App role by default
      let nextRoleOverride = get().selectedRoleOverride;
      if (!nextRoleOverride) {
        const myRoleIds = new Set(userRoles.filter((ur) => ur.user_id === current.id).map((ur) => ur.role_id));
        const myRoles = roles.filter((r) => myRoleIds.has(r.id));
        if (myRoles.length > 1) {
          const nonAdmin = myRoles.find(
            (r) =>
              (r.code || '').toLowerCase().replace(/\s+/g, '') !== 'adminapp' &&
              r.name.toLowerCase().replace(/\s+/g, '') !== 'adminapp'
          );
          if (nonAdmin) nextRoleOverride = nonAdmin.name;
        }
      }

      const seeDeleted = hasPermission(current.id, current.role, roles, userRoles, 'see_deleted');
      const initialWindow = getDefault3MonthWindow(new Date());
      const [allUsers, allProjects, rawTasksInWindow, myShares] = await Promise.all([
        seeDeleted ? userService.fetchUsers(true).catch(() => users) : Promise.resolve(users),
        seeDeleted ? projectService.fetchProjects(true).catch(() => projects) : Promise.resolve(projects),
        taskService
          .fetchTasksInRange(
            new Date(initialWindow.start).toISOString(),
            new Date(initialWindow.end).toISOString(),
            seeDeleted,
            true
          )
          .catch(() => []),
        current.id ? taskService.fetchTaskShares(current.id).catch(() => []) : Promise.resolve([]),
      ]);
      const shareMap = new Map<string, boolean>();
      myShares.forEach((sh) => shareMap.set(sh.taskId, Boolean(sh.isReadOnly)));
      const rawTasks = [...rawTasksInWindow];
      const existingTaskIdSet = new Set(rawTasks.map((t) => t.id));
      const missingSharedIds = myShares.map((s) => s.taskId).filter((id) => id && !existingTaskIdSet.has(id));
      if (missingSharedIds.length > 0) {
        const fetchedShared = await Promise.all(
          missingSharedIds.map((id) => taskService.fetchTaskById(id).catch(() => null))
        );
        fetchedShared.forEach((row) => {
          if (row && (seeDeleted || !row.isDeleted) && !existingTaskIdSet.has(row.id)) {
            existingTaskIdSet.add(row.id);
            rawTasks.push(row);
          }
        });
      }
      const taskIds = rawTasks.map((t) => t.id);
      const combined = await taskService.fetchTaskMetaAndHolds(taskIds, current.id).catch(() => ({
        fileCounts: {} as Record<string, number>,
        chatCounts: {} as Record<string, number>,
        likedTaskIds: new Set<string>(),
        reactionKinds: {} as Record<string, string>,
        holdsMap: {} as Record<string, number>,
      }));
      const { holdsMap } = combined;

      const hydrated = hydrateTasks(rawTasks, allProjects, allUsers, holdsMap).map((t) => {
        const holdHrs = holdsMap[t.id] || 0;
        const isComplete = t.status === TASK_STATUS.COMPLETE;
        const perf = isComplete
          ? calcTaskPerformance(t.plannedStart, t.plannedEnd, t.startedAt, t.completedAt, holdHrs)
          : 0;
        const hasShare = shareMap.has(t.id);
        return {
          ...t,
          holdHoursTotal: holdHrs,
          performance: perf,
          fileCount: combined.fileCounts[t.id] ?? 0,
          chatCount: combined.chatCounts[t.id] ?? 0,
          hasLike: combined.likedTaskIds.has(t.id),
          isSharedWithMe: hasShare || t.isSharedWithMe,
          shareReadOnly: hasShare ? shareMap.get(t.id) : t.shareReadOnly,
        };
      });

      const notifs = current.id
        ? await notifyService.fetchNotifications(current.id).catch(() => [])
        : [];
      const uMap = new Map(allUsers.map((u) => [u.id, u.name]));
      const enrichedNotifs = notifs.map((n) => ({
        ...n,
        fromName: n.createById ? uMap.get(n.createById) || 'System' : 'System',
      }));
      const unreadCount = enrichedNotifs.filter((n) => !n.isRead).length;

      set({
        users: allUsers,
        projects: allProjects,
        roles,
        userRoles,
        appSettings,
        statusColors,
        selectedRoleOverride: nextRoleOverride,
        currentUser: current,
        operatorIsAdminApp,
        tasks: hydrated,
        loadedTaskRanges: [initialWindow],
        notifications: enrichedNotifs,
        unreadNotifyCount: unreadCount,
        isLoadingData: false,
  isTabLoading: false,
  setTabLoading: (isTabLoading) => set({ isTabLoading }),
      });

      if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
        window.electronAPI.setBadge(unreadCount);
      }
      get().refreshPendingLeaveCount();
      get().refreshMyBadgesAndUpcoming();

      // Tear down previous Realtime channel before re-subscribing
      if (activeRealtimeCleanup) {
        activeRealtimeCleanup();
        activeRealtimeCleanup = null;
      }
      activeRealtimeCleanup = get().subscribeRealtime();
    } catch (err) {
      console.error('Error during initData:', err);
      set({ isLoadingData: false });
    }
  },

  subscribeRealtime: () => {
    const supabase = getSupabase();
    const { currentUser } = get();
    let disposed = false;
    let refetchTimer: ReturnType<typeof setTimeout> | null = null;
    let notifyRefetchTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let lastFocusSyncAt = 0;

    const scheduleRefreshNotifications = (delayMs = 250) => {
      if (notifyRefetchTimer) clearTimeout(notifyRefetchTimer);
      notifyRefetchTimer = setTimeout(() => {
        notifyRefetchTimer = null;
        if (!disposed) get().refreshNotifications();
      }, delayMs);
    };

    let reconnectAttempts = 0;

    // Scoped reconnect fallback: ONLY re-syncs currently cached sliding windows (NEVER full fetchTasks()).
    const refetchTasksWithMeta = async () => {
      if (disposed) return;
      try {
        const state = get();
        const ranges =
          state.loadedTaskRanges.length > 0
            ? state.loadedTaskRanges
            : [getDefault3MonthWindow(new Date())];
        const seeDel = state.can('see_deleted');
        const byId = new Map<string, TaskItem>();

        for (let i = 0; i < ranges.length; i++) {
          const r = ranges[i];
          const sliceRows = await taskService.fetchTasksInRange(
            new Date(r.start).toISOString(),
            new Date(r.end).toISOString(),
            seeDel,
            i === 0
          );
          sliceRows.forEach((t) => {
            if (!byId.has(t.id)) byId.set(t.id, t);
          });
        }

        const rawTasks = Array.from(byId.values());
        const taskIds = rawTasks.map((t) => t.id);
        const combined = await taskService.fetchTaskMetaAndHolds(taskIds, state.currentUser.id);
        const { holdsMap } = combined;
        const hydrated = hydrateTasks(rawTasks, state.projects, state.users, holdsMap).map((t) => {
          const holdHrs = holdsMap[t.id] || 0;
          const isComplete = t.status === TASK_STATUS.COMPLETE;
          return {
            ...t,
            holdHoursTotal: holdHrs,
            performance: isComplete
              ? calcTaskPerformance(t.plannedStart, t.plannedEnd, t.startedAt, t.completedAt, holdHrs)
              : 0,
            fileCount: combined.fileCounts[t.id] ?? 0,
            chatCount: combined.chatCounts[t.id] ?? 0,
            hasLike: combined.likedTaskIds.has(t.id),
          };
        });
        if (!disposed) set({ tasks: hydrated });
      } catch (e) {
        console.error('Error resyncing cached task window:', e);
      }
    };

    const scheduleRefetchTasks = (delayMs = 800) => {
      if (refetchTimer) clearTimeout(refetchTimer);
      refetchTimer = setTimeout(() => {
        refetchTimer = null;
        refetchTasksWithMeta();
      }, delayMs);
    };

    const patchSingleTaskHold = async (taskId: string) => {
      if (!taskId || disposed) return;
      if (!get().tasks.some((t) => t.id === taskId)) return;
      try {
        const holdHrs = await taskService.fetchTaskHoldHoursForTask(taskId);
        if (disposed) return;
        set((s) => ({
          tasks: s.tasks.map((t) => {
            if (t.id !== taskId) return t;
            const isComplete = t.status === TASK_STATUS.COMPLETE;
            return {
              ...t,
              holdHoursTotal: holdHrs,
              performance: isComplete
                ? calcTaskPerformance(t.plannedStart, t.plannedEnd, t.startedAt, t.completedAt, holdHrs)
                : 0,
            };
          }),
        }));
      } catch (e) {
        console.error('Error patching task hold hours:', e);
      }
    };

    const upsertSingleTaskFromId = async (taskId: string) => {
      if (!taskId || disposed) return;
      try {
        const row = await taskService.fetchTaskById(taskId);
        if (!row || disposed) return;
        if (!get().can('see_deleted') && row.isDeleted) return;
        const meta = await taskService.fetchTaskMetaAndHolds([taskId], get().currentUser.id).catch(() => null);
        const holdHrs = meta?.holdsMap[taskId] ?? 0;
        const [hydrated] = hydrateTasks([row], get().projects, get().users, meta?.holdsMap || {});
        const enriched: TaskItem = {
          ...hydrated,
          holdHoursTotal: holdHrs,
          performance:
            hydrated.status === TASK_STATUS.COMPLETE
              ? calcTaskPerformance(hydrated.plannedStart, hydrated.plannedEnd, hydrated.startedAt, hydrated.completedAt, holdHrs)
              : 0,
          fileCount: meta?.fileCounts[taskId] ?? 0,
          chatCount: meta?.chatCounts[taskId] ?? 0,
          hasLike: meta?.likedTaskIds.has(taskId) ?? false,
        };
        set((s) => {
          const exists = s.tasks.some((t) => t.id === taskId);
          return {
            tasks: exists
              ? s.tasks.map((t) => (t.id === taskId ? { ...t, ...enriched } : t))
              : [enriched, ...s.tasks],
          };
        });
      } catch (e) {
        console.error('Error syncing single task:', e);
      }
    };

    const patchTaskFromDbRow = (row: any): boolean => {
      if (!row?.id) return false;
      const existing = get().tasks;
      const idx = existing.findIndex((t) => t.id === row.id);
      if (idx < 0) return false;
      const prev = existing[idx];
      const norm = row.status !== undefined ? normalizeTaskStatus(Number(row.status)) : prev.status;
      const isComplete = norm === TASK_STATUS.COMPLETE;
      const holdHrs = prev.holdHoursTotal || 0;
      const hoursComplete = row.hours_complete !== undefined ? Number(row.hours_complete) : prev.hoursComplete;
      const plannedStart = row.planned_start !== undefined ? row.planned_start : prev.plannedStart;
      const plannedEnd = row.planned_end !== undefined ? row.planned_end : prev.plannedEnd;
      const startedAt = row.started_at !== undefined ? row.started_at : prev.startedAt;
      const completedAt = row.completed_at !== undefined ? row.completed_at : prev.completedAt;
      const hoursPlanned = row.hours_planned !== undefined ? Number(row.hours_planned) : prev.hoursPlanned;
      const byId = new Map(existing.map((t) => [t.id, t]));
      const rootForMerged = findRootTask(
        {
          ...prev,
          parentId: row.parent_id !== undefined ? row.parent_id : prev.parentId,
          hoursPlanned,
        },
        byId
      );
      const merged: TaskItem = {
        ...prev,
        name: row.name !== undefined ? row.name : prev.name,
        detail: row.detail !== undefined ? row.detail : prev.detail,
        projectId: row.project_id !== undefined ? row.project_id : prev.projectId,
        assignedToId: row.assigned_to_id !== undefined ? row.assigned_to_id : prev.assignedToId,
        assignedById: row.assigned_by_id !== undefined ? row.assigned_by_id : prev.assignedById,
        checkOnly: row.check_only !== undefined ? Boolean(row.check_only) : prev.checkOnly,
        status: norm,
        statusName: getTaskStatusName(norm),
        isHeld: norm === TASK_STATUS.HOLD,
        progress: row.progress !== undefined ? Number(row.progress) : isComplete ? 100 : prev.progress,
        plannedStart,
        plannedEnd,
        startedAt,
        checkedAt: row.checked_at !== undefined ? row.checked_at : prev.checkedAt,
        completedAt,
        hoursPlanned,
        hoursComplete,
        hoursOt: row.hours_ot !== undefined ? Number(row.hours_ot) : prev.hoursOt,
        otNote: row.ot_note !== undefined ? row.ot_note : prev.otNote,
        folder: row.folder !== undefined ? row.folder : prev.folder,
        area: row.area !== undefined ? row.area : prev.area,
        zoneBuilding: row.zone_building !== undefined ? row.zone_building : prev.zoneBuilding,
        level: row.level !== undefined ? row.level : prev.level,
        eta: row.eta !== undefined ? row.eta : prev.eta,
        optionId: row.option_id !== undefined ? row.option_id : prev.optionId,
        timesheetTypeId: row.timesheet_type_id !== undefined ? row.timesheet_type_id : prev.timesheetTypeId,
        reviewComment: row.review_comment !== undefined ? row.review_comment : prev.reviewComment,
        isDeleted: row.layout !== undefined ? String(row.layout).toLowerCase() === 'delete' : prev.isDeleted,
        rootId: rootForMerged.id,
        performance: isComplete
          ? calcTaskPerformance(plannedStart, plannedEnd, startedAt, completedAt, holdHrs)
          : 0,
      };
      merged.hoursReport = computeTaskHoursReport(merged, rootForMerged, holdHrs);
      const [rehydrated] = hydrateTasks([merged], get().projects, get().users);
      rehydrated.rootId = rootForMerged.id;
      rehydrated.hoursReport = merged.hoursReport;
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === row.id ? rehydrated : t)),
      }));
      return true;
    };

    // Ultra-fast Broadcast channel (<50ms, bypasses WAL/RLS latency)
    const fastChannel = supabase
      .channel('apex-sync-fast', { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'task_sync' }, ({ payload }: { payload: FastTaskSyncPayload }) => {
        if (disposed || !payload) return;
        if (payload.op === 'insert' && payload.task) {
          set((s) => {
            if (s.tasks.some((t) => t.id === payload.task.id)) return s;
            const [hydrated] = hydrateTasks([payload.task], s.projects, s.users);
            return { tasks: [hydrated, ...s.tasks] };
          });
        } else if (payload.op === 'patch' && payload.ids?.length) {
          const idSet = new Set(payload.ids);
          set((s) => ({
            tasks: s.tasks.map((t) => (idSet.has(t.id) ? { ...t, ...payload.patch } : t)),
          }));
        } else if (payload.op === 'delete' && payload.ids?.length) {
          const idSet = new Set(payload.ids);
          set((s) => ({ tasks: s.tasks.filter((t) => !idSet.has(t.id)) }));
        }
      })
      .on('broadcast', { event: 'notify_sync' }, ({ payload }: { payload: FastNotifySyncPayload }) => {
        if (disposed || !payload || payload.userId !== get().currentUser.id) return;
        if (payload.op === 'read_all') {
          set((s) => ({
            notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
            unreadNotifyCount: 0,
          }));
          if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
            window.electronAPI.setBadge(0);
          }
        } else if (payload.op === 'read_one') {
          set((s) => {
            const updated = s.notifications.map((n) =>
              n.id === payload.id ? { ...n, isRead: true } : n
            );
            const unread = updated.filter((n) => !n.isRead).length;
            if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
              window.electronAPI.setBadge(unread);
            }
            return { notifications: updated, unreadNotifyCount: unread };
          });
        } else if (payload.op === 'read_many' && Array.isArray(payload.ids)) {
          const idSet = new Set(payload.ids);
          set((s) => {
            const updated = s.notifications.map((n) =>
              idSet.has(n.id) ? { ...n, isRead: true } : n
            );
            const unread = updated.filter((n) => !n.isRead).length;
            if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
              window.electronAPI.setBadge(unread);
            }
            return {
              notifications: updated,
              unreadNotifyCount: unread,
              banners: s.banners.filter((b) => !idSet.has(b.id)),
            };
          });
        }
      })
      .subscribe();
    activeFastChannel = fastChannel;

    const channel = supabase
      .channel('apex-live', {
        config: {
          presence: { key: currentUser.id || 'anon' },
        },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const onlineIds = new Set<string>(Object.keys(state));
        set((s) => ({
          users: s.users.map((u) => ({
            ...u,
            isOnline: onlineIds.has(u.id) || u.id === s.currentUser.id,
          })),
        }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task' }, async (payload: any) => {
        if (payload.eventType === 'UPDATE' && payload.new) {
          if (patchTaskFromDbRow(payload.new)) return;
          if (payload.new.id) await upsertSingleTaskFromId(payload.new.id);
          return;
        }
        if (payload.eventType === 'DELETE' && payload.old?.id) {
          set((s) => ({ tasks: s.tasks.filter((t) => t.id !== payload.old.id) }));
          return;
        }
        if (payload.eventType === 'INSERT' && payload.new?.id) {
          await upsertSingleTaskFromId(payload.new.id);
          if (payload.new.assigned_to_id === get().currentUser.id && !document.hasFocus()) {
            const newTaskId = payload.new.id;
            sendDesktopAlert({
              title: 'New Task Assigned',
              body: payload.new.name || 'You have a new task',
              badgeCount: get().unreadNotifyCount + 1,
              data: { tab: 'Task', taskId: newTaskId, openMode: 'chat' },
              onClick: () => {
                get().openDeepLink({ tab: 'Task', taskId: newTaskId, openMode: 'chat' });
              },
            });
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Hold' }, (payload: any) => {
        const tid = payload?.new?.task_id || payload?.old?.task_id;
        if (tid) patchSingleTaskHold(tid);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_File' }, async (payload: any) => {
        const tid = payload?.new?.task_id || payload?.old?.task_id;
        if (!tid) return;
        const delta = payload.eventType === 'INSERT' ? 1 : payload.eventType === 'DELETE' ? -1 : 0;
        if (delta === 0) return;
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === tid ? { ...t, fileCount: Math.max(0, (t.fileCount || 0) + delta) } : t
          ),
        }));
        // Relay Web/Mobile uploads to local NAS when sender OR receiver has APEX.exe / Quick Review open
        if (payload.eventType === 'INSERT' && payload.new && typeof window !== 'undefined' && window.electronAPI?.downloadUrlToNas) {
          const st = get();
          if (st.appSettings.nas === false) return;
          const taskObj = st.tasks.find((t) => t.id === tid) || (await st.ensureTaskLoadedById(tid));
          if (!taskObj) return;
          const isMine = taskObj.assignedToId === st.currentUser.id || taskObj.assignedById === st.currentUser.id;
          if (!isMine) return;
          const cached = (globalThis as any).__APEX_TEAMS_NAS_CACHE__ as { at: number; teams: SetupTeam[] } | undefined;
          let teamsList: SetupTeam[] = [];
          if (cached && Date.now() - cached.at < 300_000) {
            teamsList = cached.teams;
          } else {
            teamsList = await setupService.fetchTeams().catch(() => []);
            (globalThis as any).__APEX_TEAMS_NAS_CACHE__ = { at: Date.now(), teams: teamsList };
          }
          const nasErr = await syncTaskFileToNasIfRelevant({
            row: payload.new,
            currentUser: st.currentUser,
            task: taskObj,
            projects: st.projects,
            users: st.users,
            teams: teamsList,
            fallbackNasRoot: st.appSettings.nas_path,
            nasEnabled: st.appSettings.nas,
          }).catch((e) => String(e || 'NAS sync failed'));
          if (nasErr) {
            get().pushToast('NAS Sync Error', `${payload.new.file_name || 'File'}: ${nasErr}`, 'error');
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Reaction' }, (payload: any) => {
        const row = payload?.new || payload?.old;
        const myId = get().currentUser.id;
        if (!row?.task_id || !row?.user_id || row.user_id !== myId) return;
        const liked = payload.eventType !== 'DELETE';
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === row.task_id ? { ...t, hasLike: liked } : t)),
        }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Read' }, (payload: any) => {
        const row = payload?.new || payload?.old;
        const myId = get().currentUser.id;
        // Private per-user event: ignore completely for other users (0 DB requests!)
        if (!row?.task_id || !row?.user_id || row.user_id !== myId) return;
        set((s) => ({
          tasks: s.tasks.map((t) => {
            if (t.id !== row.task_id) return t;
            return {
              ...t,
              chatCount: row.chat_read_at ? 0 : t.chatCount,
              fileCount: row.file_read_at ? 0 : t.fileCount,
            };
          }),
        }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_User' }, async () => {
        try {
          const prevOnline = new Map(get().users.map((u) => [u.id, u.isOnline]));
          const fetched = await userService.fetchUsers(get().isAdminApp());
          const users = fetched.map((u) => ({ ...u, isOnline: prevOnline.get(u.id) ?? u.isOnline }));
          const curId = get().currentUser.id;
          const updatedMe = users.find((u) => u.id === curId);
          set((state) => ({
            users,
            currentUser: updatedMe ? { ...state.currentUser, ...updatedMe } : state.currentUser,
          }));
        } catch (e) {
          console.error('Error refetching users:', e);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Project' }, async () => {
        try {
          const projects = await projectService.fetchProjects(get().can('see_deleted'));
          set({ projects });
        } catch (e) {
          console.error('Error refetching projects:', e);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Project_Option' }, async () => {
        try {
          const projects = await projectService.fetchProjects(get().can('see_deleted'));
          set({ projects });
        } catch (e) {
          console.error('Error refetching project options:', e);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Status_Color' }, async () => {
        const statusColors = await setupService.fetchStatusColors().catch(() => []);
        set({ statusColors });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Role' }, async () => {
        const roles = await setupService.fetchRoles().catch(() => []);
        set({ roles });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_User_Role' }, async () => {
        const userRoles = await setupService.fetchUserRoles().catch(() => []);
        set({ userRoles });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Leave' }, () => {
        invalidateLeaveViewCache();
        get().refreshPendingLeaveCount();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_TimeSheet' }, () => {
        invalidateTimeSheetViewCache();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Message_Line' }, () => {
        // Active room MessageView patches deltas by id — do NOT wipe global rooms cache here.
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Message_File' }, () => {
        // Active room MessageView patches file deltas by id — do NOT wipe global rooms cache here.
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_User_Time' }, async () => {
        const freshUsers = await userService.fetchUsers().catch(() => null);
        if (freshUsers) set({ users: freshUsers });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_App_Setting' }, async () => {
        const appSettings = await setupService.fetchAppSettings().catch(() => null);
        if (appSettings) set({ appSettings });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Project_User' }, async () => {
        const projects = await projectService.fetchProjects(get().can('see_deleted')).catch(() => null);
        if (projects) set({ projects });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Borrow' }, (payload: any) => {
        const row = payload?.new || payload?.old;
        const myId = get().currentUser.id;
        if (!row?.task_id) return;
        if (row.user_id !== myId && row.from_user_id !== myId && row.requester_id !== myId) return;
        upsertSingleTaskFromId(row.task_id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Share' }, async (payload: any) => {
        const row = payload?.new || payload?.old;
        const myId = get().currentUser.id;
        if (!row?.task_id) return;
        if (row.user_id !== myId && row.create_by_id !== myId) return;
        if (row.user_id === myId) {
          if (payload.eventType === 'DELETE') {
            set((s) => ({
              tasks: s.tasks.map((t) =>
                t.id === row.task_id ? { ...t, isSharedWithMe: false, shareReadOnly: false } : t
              ),
            }));
          } else {
            await upsertSingleTaskFromId(row.task_id);
            set((s) => ({
              tasks: s.tasks.map((t) =>
                t.id === row.task_id
                  ? { ...t, isSharedWithMe: true, shareReadOnly: Boolean(payload.new?.is_read_only) }
                  : t
              ),
            }));
          }
          return;
        }
        upsertSingleTaskFromId(row.task_id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Meeting' }, (payload: any) => {
        const myId = get().currentUser.id;
        if (!myId) return;
        if (payload.eventType === 'DELETE' && payload.old?.id) {
          set((s) => ({
            myUpcomingMeetings: s.myUpcomingMeetings.filter((m) => m.id !== payload.old.id),
          }));
          return;
        }
        const row = payload?.new;
        if (!row?.id) return;
        const attendees: string[] = Array.isArray(row.attendee_ids) ? row.attendee_ids.filter(Boolean) : [];
        const isMine = row.organizer_id === myId || attendees.includes(myId);
        const isActive =
          isMine &&
          row.status === 'scheduled' &&
          (row.layout || '').toLowerCase() !== 'delete' &&
          new Date(row.end_at).getTime() > Date.now();
        set((s) => {
          const rest = s.myUpcomingMeetings.filter((m) => m.id !== row.id);
          if (!isActive) return { myUpcomingMeetings: rest };
          return {
            myUpcomingMeetings: [
              ...rest,
              {
                id: row.id,
                title: row.title || 'Meeting',
                startAt: row.start_at,
                endAt: row.end_at,
                locationLabel: row.location_label || '',
                meetingLink: row.meeting_link || undefined,
                organizerId: row.organizer_id || '',
                attendeeIds: attendees,
                status: row.status || 'scheduled',
                layout: row.layout || undefined,
              },
            ],
          };
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_RD_Request' }, (payload: any) => {
        const myId = get().currentUser.id;
        if (!myId) return;
        if (payload.eventType === 'DELETE' && payload.old?.id) {
          set((s) => {
            const next = s.myOpenRdItems.filter((r) => r.id !== payload.old.id);
            return { myOpenRdItems: next, myOpenRdCount: next.length };
          });
          return;
        }
        const row = payload?.new;
        if (!row?.id) return;
        const assignees: string[] = Array.isArray(row.assignee_ids) ? row.assignee_ids.filter(Boolean) : [];
        const isMine = row.assigned_to_id === myId || assignees.includes(myId);
        const st = String(row.status || '').toLowerCase();
        const isOpen =
          isMine && st !== 'done' && st !== 'rejected' && (row.layout || '').toLowerCase() !== 'delete';
        set((s) => {
          const rest = s.myOpenRdItems.filter((r) => r.id !== row.id);
          const next = isOpen
            ? [
                ...rest,
                {
                  id: row.id,
                  status: row.status || 'new',
                  assigneeIds: assignees,
                  assignedToId: row.assigned_to_id || undefined,
                  layout: row.layout || undefined,
                },
              ]
            : rest;
          return { myOpenRdItems: next, myOpenRdCount: next.length };
        });
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'APEX_Notify',
          filter: `send_to_id=eq.${currentUser.id}`,
        },
        (payload: any) => {
          const { currentUser: activeUser, users, activeChatTaskId } = get();
          if (payload.eventType === 'DELETE' && payload.old?.id) {
            set((s) => {
              const next = s.notifications.filter((n) => n.id !== payload.old.id);
              const unread = next.filter((n) => !n.isRead).length;
              if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
                window.electronAPI.setBadge(unread);
              }
              return { notifications: next, unreadNotifyCount: unread };
            });
            return;
          }
          if (payload.eventType === 'UPDATE' && payload.new?.id) {
            if (payload.new.send_to_id && payload.new.send_to_id !== activeUser.id) return;
            set((s) => {
              const next = s.notifications.map((n) =>
                n.id === payload.new.id
                  ? {
                      ...n,
                      isRead: payload.new.is_read !== undefined ? Boolean(payload.new.is_read) : n.isRead,
                      title: payload.new.title ?? n.title,
                      body: payload.new.body ?? n.body,
                    }
                  : n
              );
              const unread = next.filter((n) => !n.isRead).length;
              if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
                window.electronAPI.setBadge(unread);
              }
              return { notifications: next, unreadNotifyCount: unread };
            });
            return;
          }
          if (payload.new && payload.new.send_to_id === activeUser.id) {
            const k = (payload.new.kind || '').toLowerCase();
            if (k === 'task_chat' && payload.new.task_id) {
              if (activeChatTaskId === payload.new.task_id) {
                notifyService.markAsRead(payload.new.id).catch(() => {});
                return;
              }
              set((s) => ({
                tasks: s.tasks.map((t) =>
                  t.id === payload.new.task_id ? { ...t, chatCount: (t.chatCount || 0) + 1 } : t
                ),
              }));
            }
            const uMap = new Map(users.map((u) => [u.id, u.name]));
            const newNotif: NotificationItem = {
              id: payload.new.id,
              title: payload.new.title || 'APEX Notification',
              body: payload.new.body || '',
              kind: payload.new.kind || 'task',
              isRead: Boolean(payload.new.is_read),
              createdAt: payload.new.created_at || new Date().toISOString(),
              taskId: payload.new.task_id,
              roomId: payload.new.room_id,
              borrowId: payload.new.borrow_id,
              createById: payload.new.create_by_id,
              fromName: payload.new.create_by_id ? uMap.get(payload.new.create_by_id) || 'System' : 'System',
            };
            // Delta prepend directly into RAM (0 DB requests!)
            set((s) => {
              if (s.notifications.some((n) => n.id === newNotif.id)) return s;
              const next = [newNotif, ...s.notifications].slice(0, 100);
              const unread = next.filter((n) => !n.isRead).length;
              if (typeof window !== 'undefined' && window.electronAPI?.setBadge) {
                window.electronAPI.setBadge(unread);
              }
              return { notifications: next, unreadNotifyCount: unread };
            });
            if (k === 'borrow') {
              set({ borrowReviewNotify: newNotif });
            } else {
              set((s) => ({ banners: [newNotif, ...s.banners].slice(0, 4) }));
              setTimeout(() => {
                get().dismissBanner(newNotif.id);
              }, 10000);
            }
            sendDesktopAlert({
              title: newNotif.title,
              body: newNotif.body,
              badgeCount: get().unreadNotifyCount,
              data: { notification: newNotif },
              onClick: () => {
                get().openNotification(newNotif);
              },
            });
          }
        }
      )
      .subscribe(async (status) => {
        if (disposed) return;
        const ok = status === 'SUBSCRIBED';
        set({ isRealtimeConnected: ok });
        if (ok) {
          const wasReconnect = reconnectAttempts > 0;
          reconnectAttempts = 0;
          if (get().currentUser.id) {
            await channel.track({ user_id: get().currentUser.id, online_at: new Date().toISOString() });
          }
          if (wasReconnect) {
            scheduleRefetchTasks(300);
            scheduleRefreshNotifications(300);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (!reconnectTimer) {
            const delay = Math.min(30000, 2000 * Math.pow(2, reconnectAttempts));
            reconnectAttempts = Math.min(reconnectAttempts + 1, 5);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (disposed) return;
              if (activeRealtimeCleanup) activeRealtimeCleanup();
              activeRealtimeCleanup = get().subscribeRealtime();
            }, delay);
          }
        }
      });

    const onWakeSync = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      // Only reconnect & resync if the realtime socket actually dropped
      if (get().isRealtimeConnected) return;
      const now = Date.now();
      if (now - lastFocusSyncAt < 4000) return;
      lastFocusSyncAt = now;
      if (activeRealtimeCleanup) activeRealtimeCleanup();
      activeRealtimeCleanup = get().subscribeRealtime();
      // Scoped resync runs inside the new channel on SUBSCRIBED (avoids disposed-closure bug).
      get().refreshNotifications();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onWakeSync);
      window.addEventListener('online', onWakeSync);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onWakeSync);
    }

    return () => {
      disposed = true;
      if (refetchTimer) clearTimeout(refetchTimer);
      if (notifyRefetchTimer) clearTimeout(notifyRefetchTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (activeFastChannel === fastChannel) activeFastChannel = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onWakeSync);
        window.removeEventListener('online', onWakeSync);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onWakeSync);
      }
      supabase.removeChannel(fastChannel);
      supabase.removeChannel(channel);
    };
  },
}));
