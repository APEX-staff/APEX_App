import React, { useMemo, useState } from 'react';
import {
  X,
  Pin,
  PinOff,
  Globe,
  Monitor,
  RefreshCw,
  Link2,
  ChevronDown,
  ChevronRight,
  Bell,
  ListTodo,
  CheckCheck,
  Eye,
  Plus,
  CalendarPlus,
  Check,
  Paperclip,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import {
  TASK_STATUS,
  TASK_STATUS_META,
  getTaskStatusColor,
  getTaskStatusName,
  normalizeTaskStatus,
} from '@/utils/statusConstants';
import {
  getTaskCapabilities,
  formatTaskHours,
  buildTaskTooltip,
} from '@/utils/taskPermissionUtils';
import { isEngineerTeam } from '@/utils/permissionUtils';
import { isTaskToday } from '@/utils/taskFilterUtils';
import { setupService } from '@/services/setupService';
import { leaveService } from '@/services/leaveService';
import { notifyService } from '@/services/notifyService';
import { uploadTaskFilesWithWorkflow } from '@/services/taskFileWorkflow';
import { NewTaskDialog } from '@/components/tasks/NewTaskDialog';
import {
  ApexDotsLoader,
  ApexProgressRing,
  ApexProjectCard,
  ApexUserCard,
} from '@/components/ui/ApexControls';
import {
  TaskActionButtons,
  TaskChatDrawer,
  TaskFilesDrawer,
  CompleteTaskDialog,
  ShareTaskDialog,
  ProgressPopupDialog,
  PerformancePopupDialog,
} from '@/components/tasks/TaskDetailDrawers';
import { TaskItem } from '@/types';

const APEX_WEB_URL = 'https://apex-staff.github.io/APEX_App/';
const ACTIVE_STATUSES = [
  TASK_STATUS.NEW,
  TASK_STATUS.START,
  TASK_STATUS.CHECKED,
  TASK_STATUS.RECHECKED,
  TASK_STATUS.HOLD,
] as const;

const ALL_STATUSES = [
  TASK_STATUS.NEW,
  TASK_STATUS.START,
  TASK_STATUS.CHECKED,
  TASK_STATUS.RECHECKED,
  TASK_STATUS.HOLD,
  TASK_STATUS.COMPLETE,
] as const;

export const QuickReviewView: React.FC = () => {
  const {
    tasks,
    projects,
    users,
    roles,
    userRoles,
    appSettings,
    currentUser,
    notifications,
    unreadNotifyCount,
    statusColors,
    isRealtimeConnected,
    isLoadingData,
    isTabLoading,
    initData,
    refreshNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    openNotification,
    updateTaskStatus,
    deleteTask,
    can,
    isAdminApp,
    pushToast,
  } = useAppStore();

  const [tab, setTab] = useState<'tasks' | 'notify'>('tasks');
  const [taskScope, setTaskScope] = useState<'to' | 'by'>('to');
  const [selectedStatuses, setSelectedStatuses] = useState<number[]>([...ACTIVE_STATUSES]);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [opacity, setOpacity] = useState(0.95);
  const [pinned, setPinned] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [pendingCardFiles, setPendingCardFiles] = useState<Record<string, File[]>>({});
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});

  // Quick New Task & Quick New Leave modals
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [isNewLeaveOpen, setIsNewLeaveOpen] = useState(false);
  const [qLeaveType, setQLeaveType] = useState('annual');
  const [qLeaveDate, setQLeaveDate] = useState(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  });
  const [qLeavePeriod, setQLeavePeriod] = useState<'full' | 'morning' | 'afternoon'>('full');
  const [qLeaveApprover, setQLeaveApprover] = useState('');
  const [qLeaveReason, setQLeaveReason] = useState('');
  const [isSavingLeave, setIsSavingLeave] = useState(false);

  // Task interaction drawers/dialogs (matching TaskGrid)
  const [chatTask, setChatTask] = useState<TaskItem | null>(null);
  const [filesTask, setFilesTask] = useState<TaskItem | null>(null);
  const [completeTask, setCompleteTask] = useState<TaskItem | null>(null);
  const [shareTask, setShareTask] = useState<TaskItem | null>(null);
  const [progressTask, setProgressTask] = useState<TaskItem | null>(null);
  const [perfTask, setPerfTask] = useState<TaskItem | null>(null);

  const canInteract = can('interact');
  const canAssign = can('can_assign') || isEngineerTeam(currentUser.team);
  const canPurge = can('can_purge');
  const adminApp = isAdminApp();

  const handleOpacityChange = (val: number) => {
    setOpacity(val);
    window.electronAPI?.setQuickReviewOpacity?.(val);
  };

  const handleTogglePin = () => {
    const next = !pinned;
    setPinned(next);
    window.electronAPI?.setQuickReviewPin?.(next);
  };

  const handleOpenWeb = () => {
    if (window.electronAPI?.openPath) {
      window.electronAPI.openPath(APEX_WEB_URL);
    } else {
      window.open(APEX_WEB_URL, '_blank', 'noopener');
    }
  };

  const handleCopyWeb = () => {
    navigator.clipboard?.writeText(APEX_WEB_URL).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1500);
  };

  const handleRefresh = () => {
    initData();
    refreshNotifications();
  };

  const handleCardFileDrop = (e: React.DragEvent, task: TaskItem) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTaskId(null);
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length === 0 || !canInteract || task.isDeleted || task.status === 0) return;
    // Stage files as pending task action instead of uploading immediately
    setPendingCardFiles((prev) => ({
      ...prev,
      [task.id]: [...(prev[task.id] || []), ...dropped],
    }));
  };

  const handleConfirmPendingCardFiles = async (task: TaskItem) => {
    const files = pendingCardFiles[task.id] || [];
    if (files.length === 0 || busyTaskIds[task.id]) return;
    setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      const teams = await setupService.fetchTeams().catch(() => []);
      const res = await uploadTaskFilesWithWorkflow({
        task,
        files,
        currentUser,
        projects,
        users,
        teams,
        fallbackNasRoot: appSettings.nas_path,
        nasEnabled: appSettings.nas,
        updateTaskStatus,
      });
      setPendingCardFiles((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      pushToast('Uploaded', `Uploaded ${res.count} file(s) to "${task.name}" (${res.group}).`, 'success');
    } catch (err) {
      console.error('Staged file upload failed:', err);
      pushToast('Upload Failed', 'Could not upload file(s).', 'error');
    } finally {
      setBusyTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  };

  const approverOptions = useMemo(() => {
    const active = users.filter((u) => (u.layout || '').toLowerCase() !== 'delete' && u.id !== currentUser.id);
    const approveRoleIds = new Set(roles.filter((r) => r.can_approve).map((r) => r.id));
    const approveUserIds = new Set(userRoles.filter((ur) => approveRoleIds.has(ur.role_id)).map((ur) => ur.user_id));
    if (currentUser.managerId) approveUserIds.add(currentUser.managerId);
    const filtered = active.filter((u) => approveUserIds.has(u.id));
    return filtered.length > 0 ? filtered : active;
  }, [users, roles, userRoles, currentUser]);

  const openQuickNewLeave = () => {
    const n = new Date();
    setQLeaveType('annual');
    setQLeaveDate(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`);
    setQLeavePeriod('full');
    setQLeaveApprover(currentUser.managerId || approverOptions[0]?.id || '');
    setQLeaveReason('');
    setIsNewLeaveOpen(true);
  };

  const handleSaveQuickLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qLeaveDate || !qLeaveApprover || !qLeaveReason.trim() || isSavingLeave) return;
    setIsSavingLeave(true);
    try {
      const startTime = qLeavePeriod === 'afternoon' ? '13:30' : '08:30';
      const endTime = qLeavePeriod === 'morning' ? '12:30' : '17:30';
      const startAt = new Date(`${qLeaveDate}T${startTime}:00`).toISOString();
      const endAt = new Date(`${qLeaveDate}T${endTime}:00`).toISOString();
      await leaveService.createLeave({
        userId: currentUser.id,
        approverId: qLeaveApprover,
        ccIds: [],
        type: qLeaveType,
        reason: qLeaveReason.trim(),
        status: 'pending',
        spans: [{ startAt, endAt }],
      });
      await notifyService
        .insertNotify({
          send_to_id: qLeaveApprover,
          create_by_id: currentUser.id,
          kind: 'leave',
          title: 'Leave Request',
          body: `${currentUser.name} requested ${qLeaveType} leave on ${qLeaveDate} (${qLeaveReason.trim()})`,
        })
        .catch(() => {});
      setIsNewLeaveOpen(false);
      pushToast('Leave Sent', 'Leave request submitted for approval.', 'success');
    } catch (err) {
      console.error('Quick leave save failed:', err);
      pushToast('Error', 'Could not submit leave request.', 'error');
    } finally {
      setIsSavingLeave(false);
    }
  };

  const toggleStatusOption = (st: number) => {
    setSelectedStatuses((prev) =>
      prev.includes(st) ? prev.filter((x) => x !== st) : [...prev, st]
    );
  };

  const baseFilteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (t.isDeleted) return false;
      const st = normalizeTaskStatus(t.status);
      if (!selectedStatuses.includes(st)) {
        return false;
      }
      if (!isTaskToday(t)) {
        return false;
      }
      if (q) {
        const hay = `${t.projectKey} ${t.projectName} ${t.name} ${t.assignedToName} ${t.assignedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, selectedStatuses, search]);

  const toMeCount = useMemo(
    () => baseFilteredTasks.filter((t) => t.assignedToId === currentUser.id).length,
    [baseFilteredTasks, currentUser.id]
  );

  const byMeCount = useMemo(
    () => baseFilteredTasks.filter((t) => t.assignedById === currentUser.id).length,
    [baseFilteredTasks, currentUser.id]
  );

  const activeTasks = useMemo(() => {
    return baseFilteredTasks.filter((t) =>
      taskScope === 'to'
        ? t.assignedToId === currentUser.id
        : t.assignedById === currentUser.id
    );
  }, [baseFilteredTasks, taskScope, currentUser.id]);

  // Group vertically by Project
  const projectGroups = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    activeTasks.forEach((t) => {
      const pid = t.projectId || '__none__';
      const arr = map.get(pid);
      if (arr) arr.push(t);
      else map.set(pid, [t]);
    });

    return Array.from(map.entries())
      .map(([projectId, items]) => {
        const proj = projects.find((p) => p.id === projectId);
        const first = items[0];
        return {
          projectId,
          projectKey: proj?.key || first?.projectKey || 'APEX',
          projectTitle: first?.projectName || proj?.name || 'General',
          projectName: proj?.name || first?.projectName || 'General',
          projectImage: proj?.image,
          projectColor: proj?.color || '#16A34A',
          projectBadge: proj?.badge || (proj?.key || first?.projectKey || 'AP').slice(0, 2),
          revitVersion: proj?.revitVersion,
          year: proj?.year,
          createdAt: proj?.createdAt,
          items,
        };
      })
      .sort((a, b) => a.projectKey.localeCompare(b.projectKey));
  }, [activeTasks, projects]);

  const recentNotifications = useMemo(() => notifications.slice(0, 40), [notifications]);

  const formatShortTime = (iso?: string) => {
    if (!iso) return '';
    const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (diffMin < 1) return 'now';
    if (diffMin < 60) return `${diffMin}m`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h`;
    return `${Math.floor(diffHr / 24)}d`;
  };

  return (
    <div className="relative w-[300px] h-screen flex flex-col overflow-hidden bg-[var(--apex-base-bg)] text-[var(--apex-base-fg)] border border-[var(--apex-base-border)] select-none text-[12px]">
      {/* Draggable Title Bar */}
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="h-8 px-2.5 flex items-center justify-between bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0"
      >
        <div className="flex items-center space-x-1.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isRealtimeConnected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            title={isRealtimeConnected ? 'Realtime connected' : 'Connecting...'}
          />
          <span className="font-bold text-[12px] truncate">APEX Quick Review</span>
        </div>
        <div
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          className="flex items-center space-x-1 shrink-0"
        >
          <button
            type="button"
            onClick={handleTogglePin}
            className={`w-6 h-6 rounded flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] ${
              pinned ? 'text-[var(--apex-theme-action-bg)]' : 'text-[var(--apex-control-disabled-fg)]'
            }`}
            title={pinned ? 'Unpin from top' : 'Pin on top'}
          >
            {pinned ? <Pin size={13} /> : <PinOff size={13} />}
          </button>
          <button
            type="button"
            onClick={() => window.electronAPI?.closeQuickReview?.()}
            className="w-6 h-6 rounded flex items-center justify-center hover:bg-red-500 hover:text-white text-[var(--apex-control-disabled-fg)]"
            title="Close Quick Review"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Transparency / Opacity Slider */}
      <div className="px-2.5 py-1.5 flex items-center space-x-2 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
        <Eye size={12} className="text-[var(--apex-control-disabled-fg)] shrink-0" />
        <input
          type="range"
          min={0.25}
          max={1}
          step={0.05}
          value={opacity}
          onChange={(e) => handleOpacityChange(parseFloat(e.target.value))}
          className="flex-1 h-1 accent-[var(--apex-theme-action-bg)] cursor-pointer"
          title="Window opacity"
        />
        <span className="text-[11px] tabular-nums w-8 text-right text-[var(--apex-control-disabled-fg)]">
          {Math.round(opacity * 100)}%
        </span>
      </div>

      {/* Quick Web & Desktop Link Actions */}
      <div className="p-2 grid grid-cols-4 gap-1.5 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
        <button
          type="button"
          onClick={handleOpenWeb}
          className="h-7 rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] flex items-center justify-center space-x-1 text-[11px] font-medium"
          title="Mở nhanh bản Web"
        >
          <Globe size={12} />
          <span>Web</span>
        </button>
        <button
          type="button"
          onClick={() => window.electronAPI?.focusMainWindow?.(tab === 'notify' ? 'Notify' : 'Task')}
          className="h-7 rounded-[4px] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] flex items-center justify-center space-x-1 text-[11px]"
          title="Mở cửa sổ chính Desktop"
        >
          <Monitor size={12} />
          <span>App</span>
        </button>
        <button
          type="button"
          onClick={handleCopyWeb}
          className="h-7 rounded-[4px] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] flex items-center justify-center space-x-1 text-[11px]"
          title="Copy link Web"
        >
          <Link2 size={12} />
          <span>{copiedUrl ? 'OK' : 'Link'}</span>
        </button>
        <button
          type="button"
          onClick={handleRefresh}
          className="h-7 rounded-[4px] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] flex items-center justify-center text-[11px]"
          title="Làm mới dữ liệu"
        >
          <RefreshCw size={12} className={isLoadingData ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Quick Create Actions: New Task & New Leave */}
      {canInteract && (
        <div className="px-2 py-1.5 grid grid-cols-2 gap-1.5 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
          <button
            type="button"
            onClick={() => setIsNewTaskOpen(true)}
            className="h-7 rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] flex items-center justify-center space-x-1 text-[11px] font-medium transition-colors"
            title="Tạo Task mới"
          >
            <Plus size={13} />
            <span>New Task</span>
          </button>
          <button
            type="button"
            onClick={openQuickNewLeave}
            className="h-7 rounded-[4px] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] flex items-center justify-center space-x-1 text-[11px] font-medium transition-colors"
            title="Tạo đơn nghỉ phép mới"
          >
            <CalendarPlus size={13} />
            <span>New Leave</span>
          </button>
        </div>
      )}

      {/* Tasks / Notify Switcher */}
      <div className="grid grid-cols-2 border-b border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] shrink-0">
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className={`h-8 flex items-center justify-center space-x-1.5 text-[12px] font-medium border-b-2 transition-colors ${
            tab === 'tasks'
              ? 'border-[var(--apex-theme-action-bg)] text-[var(--apex-base-fg)]'
              : 'border-transparent text-[var(--apex-control-disabled-fg)] hover:text-[var(--apex-base-fg)]'
          }`}
        >
          <ListTodo size={13} />
          <span>Tasks ({activeTasks.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('notify')}
          className={`h-8 flex items-center justify-center space-x-1.5 text-[12px] font-medium border-b-2 transition-colors ${
            tab === 'notify'
              ? 'border-[var(--apex-theme-action-bg)] text-[var(--apex-base-fg)]'
              : 'border-transparent text-[var(--apex-control-disabled-fg)] hover:text-[var(--apex-base-fg)]'
          }`}
        >
          <Bell size={13} />
          <span>Notify</span>
          {unreadNotifyCount > 0 && (
            <span className="px-1.5 min-w-[16px] h-[16px] rounded-full bg-[var(--apex-badge-bg)] text-[var(--apex-badge-fg)] text-[9px] font-bold flex items-center justify-center">
              {unreadNotifyCount > 99 ? '99+' : unreadNotifyCount}
            </span>
          )}
        </button>
      </div>

      {/* Body */}
      {tab === 'tasks' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* To Me / By Me Toggle + Search + Status Multi-Select Combobox */}
          <div className="p-2 space-y-1.5 border-b border-[var(--apex-base-border)] shrink-0">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[4px] bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)]">
              <button
                type="button"
                onClick={() => setTaskScope('to')}
                className={`h-[24px] rounded-[3px] text-[11px] font-medium transition-colors ${
                  taskScope === 'to'
                    ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
                    : 'text-[var(--apex-control-disabled-fg)] hover:text-[var(--apex-base-fg)]'
                }`}
              >
                To Me ({toMeCount})
              </button>
              <button
                type="button"
                onClick={() => setTaskScope('by')}
                className={`h-[24px] rounded-[3px] text-[11px] font-medium transition-colors ${
                  taskScope === 'by'
                    ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
                    : 'text-[var(--apex-control-disabled-fg)] hover:text-[var(--apex-base-fg)]'
                }`}
              >
                By Me ({byMeCount})
              </button>
            </div>
            <div className="flex items-center space-x-1.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task / project..."
              className="flex-1 min-w-0 h-[28px] px-2 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[11px] focus:outline-none"
            />
            <div className="relative w-[112px] shrink-0">
              <button
                type="button"
                onClick={() => setIsStatusOpen((v) => !v)}
                className="w-full h-[28px] px-2 flex items-center justify-between bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] hover:border-[var(--apex-popup-border)] rounded-[4px] text-[11px]"
              >
                <span className="truncate">
                  {selectedStatuses.length === ALL_STATUSES.length
                    ? 'All Status'
                    : selectedStatuses.length === 1
                    ? TASK_STATUS_META[selectedStatuses[0]]?.name || 'Status'
                    : `Status (${selectedStatuses.length})`}
                </span>
                <ChevronDown size={13} className="text-[var(--apex-control-disabled-fg)] shrink-0" />
              </button>
              {isStatusOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setIsStatusOpen(false)} />
                  <div className="absolute right-0 mt-1 w-[150px] bg-[var(--apex-control-bg)] border border-[var(--apex-popup-border)] rounded-[4px] py-1 z-30 text-[11px] shadow-md">
                    <label className="flex items-center space-x-2 px-2.5 py-1.5 border-b border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={selectedStatuses.length === ALL_STATUSES.length}
                        onChange={(e) => setSelectedStatuses(e.target.checked ? [...ALL_STATUSES] : [])}
                        className="w-3.5 h-3.5 rounded"
                      />
                      <span>All</span>
                    </label>
                    {ALL_STATUSES.map((st) => {
                      const c = getTaskStatusColor(st, statusColors);
                      const label = TASK_STATUS_META[st]?.name || '';
                      return (
                        <label
                          key={st}
                          className="flex items-center space-x-2 px-2.5 py-1.5 hover:bg-[var(--apex-control-hover-bg)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedStatuses.includes(st)}
                            onChange={() => toggleStatusOption(st)}
                            className="w-3.5 h-3.5 rounded"
                          />
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c }} />
                          <span className="truncate">{label}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            </div>
          </div>

          {/* Vertical Project Groups + Main App Task Cards */}
          <div className="flex-1 overflow-y-auto p-2 space-y-3">
            {projectGroups.length === 0 ? (
              <div className="text-center text-[11px] text-[var(--apex-control-disabled-fg)] py-8">
                No tasks matching filter
              </div>
            ) : (
              projectGroups.map((grp) => {
                const isHeaderExpanded = Boolean(collapsed[grp.projectId]);
                return (
                  <div key={grp.projectId} className="space-y-2">
                    {/* Project Group Header matching TaskGrid.tsx */}
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsed((prev) => ({
                          ...prev,
                          [grp.projectId]: !prev[grp.projectId],
                        }))
                      }
                      className="w-full flex items-center space-x-2 pb-1 px-0.5 text-left focus:outline-none"
                    >
                      <div className="w-5 h-5 rounded-full border border-gray-400 flex items-center justify-center bg-white dark:bg-[#2A2A2A] shrink-0">
                        {isHeaderExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </div>
                      <h2 className="font-bold text-[13px] text-black dark:text-white tracking-tight truncate">
                        {grp.projectTitle} ({grp.items.length})
                      </h2>
                    </button>

                    {isHeaderExpanded && (
                      <ApexProjectCard
                        size="lg"
                        className="mb-2"
                        image={grp.projectImage}
                        name={grp.projectName}
                        projectKey={grp.projectKey}
                        initials={grp.projectBadge}
                        color={grp.projectColor}
                        revitVersion={`Revit ${grp.revitVersion || grp.year || '-'}`}
                        createdAt={grp.createdAt}
                      />
                    )}

                    {/* Vertical Stack of Main-App-Identical Task Cards */}
                    <div className="space-y-2">
                        {grp.items.map((task) => {
                          const st = normalizeTaskStatus(task.status);
                          const bulletColor = getTaskStatusColor(st, statusColors);
                          const caps = getTaskCapabilities(
                            task,
                            currentUser.id,
                            canInteract,
                            canAssign,
                            adminApp,
                            canPurge
                          );
                          const pct = Math.max(0, Math.min(100, task.progress ?? 0));
                          const perf = Math.max(0, task.performance ?? 0);
                          const ringColor =
                            perf > 100
                              ? '#7C3AED'
                              : perf >= 71
                              ? '#10B981'
                              : perf >= 31
                              ? '#F59E0B'
                              : '#EF4444';

                          const stagedFiles = pendingCardFiles[task.id] || [];
                          const isCardBusy = Boolean(busyTaskIds[task.id]);

                          return (
                            <div
                              key={task.id}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (canInteract && !task.isDeleted && task.status !== 0) {
                                  setDragOverTaskId(task.id);
                                }
                              }}
                              onDragLeave={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                  setDragOverTaskId((prev) => (prev === task.id ? null : prev));
                                }
                              }}
                              onDrop={(e) => handleCardFileDrop(e, task)}
                              className={`relative w-full min-h-[96px] bg-white dark:bg-[#2A2A2A] rounded-[4px] border p-3 transition-colors ${
                                dragOverTaskId === task.id
                                  ? 'border-[var(--apex-theme-action-bg)] ring-2 ring-[var(--apex-theme-action-bg)]/30'
                                  : 'border-[#E5E5E5] dark:border-[#4E4E4E] hover:border-[#A8A8A8] dark:hover:border-[#6E6E6E]'
                              }`}
                            >
                              {isCardBusy && (
                                <div className="absolute inset-0 z-20 rounded-[4px] bg-white/70 dark:bg-[#2A2A2A]/75 backdrop-blur-[2px] flex items-center justify-center">
                                  <ApexDotsLoader dotSize={8} />
                                </div>
                              )}
                              <div className="flex items-center justify-between mb-2">
                                <div
                                  className="flex items-center space-x-2 truncate cursor-pointer"
                                  onClick={() => setChatTask(task)}
                                  title={buildTaskTooltip(task)}
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: bulletColor }}
                                  />
                                  <span className="font-bold text-[13px] text-[#1F1F1F] dark:text-white truncate hover:underline">
                                    {task.name}
                                  </span>
                                </div>
                                {Boolean(task.checkOnly) && (
                                  <input
                                    type="checkbox"
                                    checked
                                    readOnly
                                    className="w-4 h-4 rounded border-gray-400 text-black cursor-default ml-2 shrink-0"
                                  />
                                )}
                              </div>

                              <div className="text-[12px] text-gray-700 dark:text-gray-300 mb-2.5 flex items-center space-x-1.5 truncate">
                                <span>{getTaskStatusName(st)}</span>
                                <span>·</span>
                                <span>
                                  {task.hoursReport != null ? `${formatTaskHours(task.hoursReport)} h` : '-'}
                                </span>
                                <span>·</span>
                                <span>{task.deadlineText || '-'}</span>
                                {(task.hoursOt ?? 0) > 0 && (
                                  <span className="text-[10px] font-semibold text-orange-600">
                                    · OT {formatTaskHours(task.hoursOt)}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between mb-3">
                                <ApexUserCard
                                  size="sm"
                                  avatar={task.assignedToAvatar}
                                  name={task.assignedToName || '-'}
                                  initials={task.assignedToInitials || '--'}
                                  color={task.assignedToColor || '#1E3A8A'}
                                  className="flex-1 pr-2 min-w-0"
                                />

                                <div className="flex items-center space-x-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={!caps.enableProgress}
                                    onClick={() => caps.enableProgress && setProgressTask(task)}
                                    className={`inline-flex items-center justify-center ${
                                      caps.enableProgress
                                        ? 'cursor-pointer hover:scale-105 transition-transform'
                                        : 'cursor-default opacity-80'
                                    }`}
                                    title={`Progress: ${pct}%`}
                                  >
                                    <ApexProgressRing value={pct} size={30} strokeWidth={3} color="#2563EB" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!caps.enablePerformance}
                                    onClick={() => caps.enablePerformance && setPerfTask(task)}
                                    className={`inline-flex items-center justify-center ${
                                      caps.enablePerformance
                                        ? 'cursor-pointer hover:scale-105 transition-transform'
                                        : 'cursor-default opacity-80'
                                    }`}
                                    title={task.reviewComment || 'Performance / Comment'}
                                  >
                                    <ApexProgressRing value={perf} size={30} strokeWidth={3} color={ringColor} />
                                  </button>
                                </div>
                              </div>

                              {stagedFiles.length > 0 && (
                                <div className="mb-2 p-2 rounded-[4px] bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-1.5">
                                  <div className="flex items-center justify-between text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                                    <span className="flex items-center space-x-1">
                                      <Paperclip size={11} />
                                      <span>Pending files ({stagedFiles.length})</span>
                                    </span>
                                    <div className="flex items-center space-x-1">
                                      <button
                                        type="button"
                                        onClick={() => handleConfirmPendingCardFiles(task)}
                                        disabled={isCardBusy}
                                        className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center space-x-0.5 text-[10px]"
                                        title="Confirm & upload files"
                                      >
                                        <Check size={11} />
                                        <span>Check</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPendingCardFiles((prev) => {
                                            const next = { ...prev };
                                            delete next[task.id];
                                            return next;
                                          })
                                        }
                                        className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600"
                                        title="Cancel pending files"
                                      >
                                        <X size={11} />
                                      </button>
                                    </div>
                                  </div>
                                  <div className="space-y-0.5 max-h-[72px] overflow-y-auto">
                                    {stagedFiles.map((f, idx) => (
                                      <div
                                        key={`${f.name}-${idx}`}
                                        className="flex items-center justify-between text-[10px] text-gray-700 dark:text-gray-200"
                                      >
                                        <span className="truncate pr-1">{f.name}</span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPendingCardFiles((prev) => ({
                                              ...prev,
                                              [task.id]: (prev[task.id] || []).filter((_, i) => i !== idx),
                                            }))
                                          }
                                          className="text-gray-400 hover:text-red-500 shrink-0"
                                        >
                                          <X size={10} />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                                <TaskActionButtons
                                  task={task}
                                  splitLayout
                                  onOpenChat={setChatTask}
                                  onOpenFiles={setFilesTask}
                                  onOpenComplete={setCompleteTask}
                                  onEdit={() => window.electronAPI?.focusMainWindow?.('Task')}
                                  onShare={setShareTask}
                                  onDuplicate={() => window.electronAPI?.focusMainWindow?.('Task')}
                                  onDelete={(t) => deleteTask(t.id)}
                                />
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {unreadNotifyCount > 0 && (
            <div className="px-2 py-1.5 border-b border-[var(--apex-base-border)] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => markAllNotificationsAsRead()}
                className="text-[11px] text-[var(--apex-theme-action-bg)] hover:underline flex items-center space-x-1"
              >
                <CheckCheck size={12} />
                <span>Read all</span>
              </button>
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {recentNotifications.length === 0 ? (
              <div className="text-center text-[11px] text-[var(--apex-control-disabled-fg)] py-8">
                No notifications
              </div>
            ) : (
              recentNotifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.isRead) markNotificationAsRead(n.id);
                    openNotification(n);
                    window.electronAPI?.focusMainWindow?.('Notify');
                  }}
                  className={`rounded-[4px] border p-2 cursor-pointer transition-colors ${
                    n.isRead
                      ? 'bg-[var(--apex-control-bg)] border-[var(--apex-base-border)] opacity-75'
                      : 'bg-[var(--apex-control-bg)] border-[var(--apex-theme-action-bg)]/50'
                  } hover:bg-[var(--apex-control-hover-bg)]`}
                >
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <div className="flex items-center space-x-1.5 min-w-0">
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[var(--apex-badge-bg)] shrink-0" />
                      )}
                      <span className="font-semibold text-[11px] truncate">{n.title}</span>
                    </div>
                    <span className="text-[10px] text-[var(--apex-control-disabled-fg)] shrink-0">
                      {formatShortTime(n.createdAt)}
                    </span>
                  </div>
                  {n.body && (
                    <div className="text-[11px] text-[var(--apex-control-disabled-fg)] line-clamp-2 break-words">
                      {n.body}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {(isLoadingData || isTabLoading) && tasks.length === 0 && (
        <div
          aria-label="Loading quick review"
          className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--apex-base-bg)]/45 backdrop-blur-md"
        >
          <ApexDotsLoader dotSize={11} />
        </div>
      )}

      {/* Quick New Task Dialog */}
      <NewTaskDialog
        isOpen={isNewTaskOpen}
        onClose={() => setIsNewTaskOpen(false)}
      />

      {/* Quick New Leave Modal */}
      {isNewLeaveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-2">
          <div className="w-full max-w-[280px] bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-3 relative shadow-xl">
            <button
              type="button"
              onClick={() => setIsNewLeaveOpen(false)}
              className="absolute top-2.5 right-2.5 text-gray-500 hover:text-black dark:hover:text-white"
            >
              <X size={15} />
            </button>
            <h3 className="text-[13px] font-semibold mb-2.5">New Leave</h3>
            <form onSubmit={handleSaveQuickLeave} className="space-y-2 text-[11px]">
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Type</label>
                <select
                  value={qLeaveType}
                  onChange={(e) => setQLeaveType(e.target.value)}
                  className="w-full h-[28px] px-2 rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A]"
                >
                  <option value="annual">Annual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="unpaid">Unpaid Leave</option>
                  <option value="personal">Personal Leave</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] text-gray-500 mb-0.5">Date</label>
                  <input
                    type="date"
                    value={qLeaveDate}
                    onChange={(e) => setQLeaveDate(e.target.value)}
                    required
                    className="w-full h-[28px] px-1.5 rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-0.5">Period</label>
                  <select
                    value={qLeavePeriod}
                    onChange={(e) => setQLeavePeriod(e.target.value as 'full' | 'morning' | 'afternoon')}
                    className="w-full h-[28px] px-1.5 rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A]"
                  >
                    <option value="full">Full Day</option>
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Approver</label>
                <select
                  value={qLeaveApprover}
                  onChange={(e) => setQLeaveApprover(e.target.value)}
                  required
                  className="w-full h-[28px] px-2 rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A]"
                >
                  {approverOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-0.5">Reason</label>
                <input
                  type="text"
                  value={qLeaveReason}
                  onChange={(e) => setQLeaveReason(e.target.value)}
                  placeholder="Enter reason..."
                  required
                  className="w-full h-[28px] px-2 rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A]"
                />
              </div>
              <div className="flex justify-end space-x-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsNewLeaveOpen(false)}
                  className="px-2.5 h-[26px] rounded-[4px] border border-gray-300 dark:border-[#6A6A6A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingLeave || !qLeaveReason.trim() || !qLeaveApprover}
                  className="px-3 h-[26px] rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] font-medium disabled:opacity-40"
                >
                  {isSavingLeave ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawers & Dialogs matching TaskGrid */}
      <TaskChatDrawer task={chatTask} onClose={() => setChatTask(null)} />
      <TaskFilesDrawer task={filesTask} onClose={() => setFilesTask(null)} />
      {completeTask && (
        <CompleteTaskDialog
          task={completeTask}
          onConfirm={(comment) => {
            updateTaskStatus(completeTask.id, TASK_STATUS.COMPLETE, comment);
            setCompleteTask(null);
          }}
          onClose={() => setCompleteTask(null)}
        />
      )}
      <ShareTaskDialog task={shareTask} onClose={() => setShareTask(null)} />
      <ProgressPopupDialog task={progressTask} onClose={() => setProgressTask(null)} />
      <PerformancePopupDialog task={perfTask} onClose={() => setPerfTask(null)} />
    </div>
  );
};
