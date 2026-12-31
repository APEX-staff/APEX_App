import React, { useState, useEffect } from 'react';
import {
  ThumbsUp,
  Play,
  Pause,
  Check,
  CheckCheck,
  CheckCircle2,
  MessageSquare,
  Paperclip,
  MoreVertical,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { TaskItem } from '@/types';
import { taskService } from '@/services/taskService';
import { setupService } from '@/services/setupService';
import { uploadTaskFilesWithWorkflow } from '@/services/taskFileWorkflow';
import { storageService, BUCKETS } from '@/services/storageService';
import { ApexProgressRing, ApexUserCard } from '@/components/ui/ApexControls';
import {
  TASK_STATUS,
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
import {
  TaskChatDrawer,
  TaskFilesDrawer,
  CompleteTaskDialog,
  ShareTaskDialog,
  ProgressPopupDialog,
  PerformancePopupDialog,
  TaskActionButtons,
} from './TaskDetailDrawers';

interface TaskTableProps {
  tasks: TaskItem[];
  onEditTask?: (task: TaskItem) => void;
  onDuplicateTask?: (task: TaskItem) => void;
  forceShowBy?: boolean;
}

export const TaskTable: React.FC<TaskTableProps> = ({
  tasks,
  onEditTask,
  onDuplicateTask,
  forceShowBy = false,
}) => {
  const {
    tasks: allTasks,
    users,
    projects,
    appSettings,
    currentUser,
    isAssignedToMe,
    statusColors,
    can,
    isAdminApp,
    activeChatTaskId,
    setActiveChatTaskId,
    activeTaskAction,
    setActiveTaskAction,
    toggleTaskLike,
    updateTaskStatus,
    toggleTaskHold,
    deleteTask,
    pushToast,
    initData,
  } = useAppStore();

  const [chatTask, setChatTask] = useState<TaskItem | null>(null);
  const [filesTask, setFilesTask] = useState<TaskItem | null>(null);
  const [completeTask, setCompleteTask] = useState<TaskItem | null>(null);
  const [shareTask, setShareTask] = useState<TaskItem | null>(null);
  const [progressTask, setProgressTask] = useState<TaskItem | null>(null);
  const [perfTask, setPerfTask] = useState<TaskItem | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<TaskItem | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<'name' | 'checkOnly' | 'status' | 'deadline' | 'hours' | 'ot' | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!activeChatTaskId) return;
    const found = tasks.find((t) => t.id === activeChatTaskId) || allTasks.find((t) => t.id === activeChatTaskId);
    if (!found) return;
    const action = activeTaskAction || 'chat';
    if (action === 'files') {
      setFilesTask(found);
      setActiveChatTaskId(null);
      setActiveTaskAction(null);
    } else if (action === 'edit') {
      onEditTask?.(found);
      setActiveChatTaskId(null);
      setActiveTaskAction(null);
    } else if (action === 'duplicate') {
      onDuplicateTask?.(found);
      setActiveChatTaskId(null);
      setActiveTaskAction(null);
    } else {
      setChatTask(found);
      setActiveTaskAction(null);
    }
    setTimeout(() => {
      document.querySelector(`[data-task-id="${found.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }, [activeChatTaskId, activeTaskAction, tasks, allTasks, onEditTask, onDuplicateTask, setActiveChatTaskId, setActiveTaskAction]);

  const canInteract = can('interact');
  const canAssign = can('can_assign') || isEngineerTeam(currentUser.team);
  const canPurge = can('can_purge');
  const adminApp = isAdminApp();
  const showByColumn = forceShowBy || isAssignedToMe || !canAssign;
  const showToColumn = !forceShowBy && (canAssign && !isAssignedToMe);

  const toggleSort = (key: NonNullable<typeof sortKey>) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleRowFileDrop = async (e: React.DragEvent, task: TaskItem) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length === 0 || !canInteract || task.isDeleted || task.shareReadOnly || task.status === 0) return;
    try {
      const teams = await setupService.fetchTeams().catch(() => []);
      pushToast('Uploading', `Uploading ${dropped.length} file(s) to "${task.name}"...`, 'info');
      const res = await uploadTaskFilesWithWorkflow({
        task,
        files: dropped,
        currentUser,
        projects,
        users,
        teams,
        fallbackNasRoot: appSettings.nas_path,
        nasEnabled: appSettings.nas,
        updateTaskStatus,
      });
      if (res.errors.length > 0) {
        pushToast('Upload / NAS Warning', res.errors.join(' | '), 'error');
      } else {
        pushToast('Uploaded', `Uploaded ${res.count} file(s) to "${task.name}" (${res.group}).`, 'success');
      }
    } catch (err) {
      console.error('Drop file upload failed:', err);
      pushToast('Upload Failed', 'Could not upload dropped file(s).', 'error');
    }
  };

  const groupedTasks = React.useMemo(() => {
    const groups: { [key: string]: TaskItem[] } = {};
    tasks.forEach((t) => {
      const proj = t.projectName || 'General';
      if (!groups[proj]) groups[proj] = [];
      groups[proj].push(t);
    });
    if (sortKey) {
      const mult = sortDir === 'asc' ? 1 : -1;
      Object.keys(groups).forEach((proj) => {
        groups[proj] = [...groups[proj]].sort((a, b) => {
          switch (sortKey) {
            case 'name':
              return mult * a.name.localeCompare(b.name);
            case 'checkOnly':
              return mult * (Number(Boolean(a.checkOnly)) - Number(Boolean(b.checkOnly)));
            case 'status':
              return mult * getTaskStatusName(normalizeTaskStatus(a.status)).localeCompare(getTaskStatusName(normalizeTaskStatus(b.status)));
            case 'deadline':
              return mult * (a.plannedEnd || a.deadlineText || '').localeCompare(b.plannedEnd || b.deadlineText || '');
            case 'hours':
              return mult * ((a.hoursReport ?? 0) - (b.hoursReport ?? 0));
            case 'ot':
              return mult * ((a.hoursOt ?? 0) - (b.hoursOt ?? 0));
            default:
              return 0;
          }
        });
      });
    }
    return groups;
  }, [tasks, sortKey, sortDir]);

  return (
    <div className="flex-1 w-full overflow-y-auto bg-[#F3F3F3] dark:bg-[#3A3A3A] select-none">
      <table className="w-full text-left border-collapse border border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px] text-[#1F1F1F] dark:text-[#F3F3F3]">
        <thead>
          <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3] font-semibold h-[30px] bg-white dark:bg-[#2A2A2A]">
            <th className="pl-4 py-1.5 font-semibold w-[280px]">Name</th>
            <th className="px-3 py-1.5 font-semibold text-center w-[90px]">Only Check</th>
            <th className="px-3 py-1.5 font-semibold w-[100px]">Status</th>
            {showToColumn && <th className="px-3 py-1.5 font-semibold w-[160px]">To</th>}
            {showByColumn && <th className="px-3 py-1.5 font-semibold w-[160px]">By</th>}
            <th className="px-3 py-1.5 font-semibold w-[155px]">Deadline</th>
            <th className="px-2 py-1.5 font-semibold text-center w-[70px]">Progress</th>
            <th className="px-2 py-1.5 font-semibold text-center w-[90px]">Performance</th>
            <th className="px-3 py-1.5 font-semibold w-[65px]">Hours</th>
            <th className="px-3 py-1.5 font-semibold w-[50px]">OT</th>
            <th className="px-4 py-1.5 font-semibold text-left"></th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(groupedTasks).map(([projectName, groupItems]) => (
            <React.Fragment key={projectName}>
              <tr className="bg-transparent border-b border-[#E5E5E5] dark:border-[#4E4E4E] h-[30px]">
                <td colSpan={10} className="pl-2 py-1 font-semibold text-[16px] text-[#1F1F1F] dark:text-[#F3F3F3]">
                  {projectName}
                </td>
              </tr>

              {groupItems.map((task) => {
                const st = normalizeTaskStatus(task.status);
                const bulletColor = getTaskStatusColor(st, statusColors);
                const caps = getTaskCapabilities(task, currentUser.id, canInteract, canAssign, adminApp, canPurge, can('can_edit_task_20m'));
                const personName = showToColumn ? task.assignedToName : task.assignedByName;
                const personAvatar = showToColumn ? task.assignedToAvatar : task.assignedByAvatar;
                const byUser = !showToColumn && task.assignedById ? users.find((u) => u.id === task.assignedById) : undefined;
                const personColor = showToColumn ? (task.assignedToColor || '#1E3A8A') : (byUser?.color || '#64748B');
                const personInitials = (personName || '-')
                  .split(/\s+/)
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <tr
                    key={task.id}
                    data-task-id={task.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleRowFileDrop(e, task)}
                    className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors h-[42px]"
                  >
                    <td className="pl-4 py-1.5 font-normal">
                      <div
                        className="flex items-center space-x-2 cursor-pointer"
                        onClick={() => setChatTask(task)}
                        title={buildTaskTooltip(task)}
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: bulletColor }} />
                        <span className="font-normal text-[#1F1F1F] dark:text-gray-100 truncate max-w-[240px] hover:underline">
                          {task.name}
                        </span>
                        {task.isSharedWithMe && task.shareReadOnly && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
                            CC
                          </span>
                        )}
                        {task.rdRequestId && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              useAppStore.getState().setActiveTab('RD');
                            }}
                            className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-300 shrink-0 hover:bg-blue-500/25"
                            title="Open R&D request"
                          >
                            R&D
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(task.checkOnly)}
                        readOnly
                        className="w-4 h-4 rounded border-gray-400 text-black cursor-default"
                      />
                    </td>

                    <td className="px-3 py-1.5">
                      <span className="text-gray-800 dark:text-gray-200">{getTaskStatusName(st)}</span>
                    </td>

                    <td className="px-3 py-1.5">
                      <ApexUserCard
                        size="sm"
                        avatar={personAvatar}
                        name={personName || '-'}
                        initials={personInitials}
                        color={personColor}
                        className="max-w-[160px]"
                      />
                    </td>

                    <td
                      className="px-3 py-1.5 text-gray-800 dark:text-gray-200 whitespace-nowrap"
                      title={task.holdHoursTotal ? `Hold: ${formatTaskHours(task.holdHoursTotal)}h` : undefined}
                    >
                      <span>{task.deadlineText || '-'}</span>
                      {(task.hoursOt ?? 0) > 0 && (
                        <span className="ml-1.5 text-[10px] font-semibold text-orange-600">
                          OT {formatTaskHours(task.hoursOt)}
                        </span>
                      )}
                    </td>

                    <td className="px-2 py-1.5 text-center">
                      {(() => {
                        const pct = Math.max(0, Math.min(100, task.progress ?? 0));
                        return (
                          <button
                            type="button"
                            disabled={!caps.enableProgress}
                            onClick={() => caps.enableProgress && setProgressTask(task)}
                            className={`inline-flex items-center justify-center ${
                              caps.enableProgress ? 'cursor-pointer hover:scale-105 transition-transform' : 'cursor-default opacity-80'
                            }`}
                            title={`Progress: ${pct}%`}
                          >
                            <ApexProgressRing value={pct} size={30} strokeWidth={3} color="#2563EB" />
                          </button>
                        );
                      })()}
                    </td>

                    <td className="px-2 py-1.5 text-center">
                      {(() => {
                        const perf = Math.max(0, task.performance ?? 0);
                        const ringColor = perf > 100 ? '#7C3AED' : perf >= 71 ? '#10B981' : perf >= 31 ? '#F59E0B' : '#EF4444';
                        return (
                          <button
                            type="button"
                            disabled={!caps.enablePerformance}
                            onClick={() => caps.enablePerformance && setPerfTask(task)}
                            className={`inline-flex items-center justify-center ${
                              caps.enablePerformance ? 'cursor-pointer hover:scale-105 transition-transform' : 'cursor-default opacity-80'
                            }`}
                            title={task.reviewComment || 'Performance / Comment'}
                          >
                            <ApexProgressRing value={perf} size={30} strokeWidth={3} color={ringColor} />
                          </button>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-1.5 text-gray-800 dark:text-gray-200">{formatTaskHours(task.hoursReport)}</td>

                    <td className="px-3 py-1.5 text-gray-800 dark:text-gray-200">
                      {(task.hoursOt ?? 0) > 0 ? formatTaskHours(task.hoursOt) : '-'}
                    </td>

                    <td className="px-4 py-1.5">
                      <TaskActionButtons
                        task={task}
                        onOpenChat={setChatTask}
                        onOpenFiles={setFilesTask}
                        onOpenComplete={setCompleteTask}
                        onEdit={(t) => onEditTask?.(t)}
                        onShare={setShareTask}
                        onDuplicate={(t) => onDuplicateTask?.(t)}
                        onDelete={setConfirmDeleteTask}
                      />
                    </td>
                  </tr>
                );
              })}
            </React.Fragment>
          ))}
          {tasks.length === 0 && (
            <tr>
              <td colSpan={11} className="text-center py-12 text-xs text-gray-400">
                No tasks match the current filter.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {chatTask && (
        <TaskChatDrawer
          task={chatTask}
          onClose={() => {
            setChatTask(null);
            setActiveChatTaskId(null);
          }}
        />
      )}
      {filesTask && <TaskFilesDrawer task={filesTask} onClose={() => setFilesTask(null)} />}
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
      {shareTask && <ShareTaskDialog task={shareTask} onClose={() => setShareTask(null)} />}
      {progressTask && <ProgressPopupDialog task={progressTask} onClose={() => setProgressTask(null)} />}
      {perfTask && <PerformancePopupDialog task={perfTask} onClose={() => setPerfTask(null)} />}

      {confirmDeleteTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-gray-200 dark:border-[#4E4E4E] p-5 w-[360px]">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">Delete Task</h3>
            <p className="text-xs text-gray-600 dark:text-gray-300 mb-4">
              Delete <span className="font-semibold">{confirmDeleteTask.name}</span> and its subtasks?
            </p>
            <div className="flex justify-end space-x-2">
              <button
                onClick={() => setConfirmDeleteTask(null)}
                className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-[#6A6A6A] hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteTask(confirmDeleteTask.id);
                  setConfirmDeleteTask(null);
                }}
                className="px-3 py-1.5 text-xs rounded bg-red-600 text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
