import React, { useState, useEffect } from 'react';
import {
  ChevronDown,
  ChevronRight,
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
import { storageService, BUCKETS } from '@/services/storageService';
import { setupService } from '@/services/setupService';
import { uploadTaskFilesWithWorkflow } from '@/services/taskFileWorkflow';
import { ApexProgressRing, ApexProjectCard, ApexUserCard } from '@/components/ui/ApexControls';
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

interface TaskGridProps {
  tasks: TaskItem[];
  onEditTask?: (task: TaskItem) => void;
  onDuplicateTask?: (task: TaskItem) => void;
}

export const TaskGrid: React.FC<TaskGridProps> = ({
  tasks,
  onEditTask,
  onDuplicateTask,
}) => {
  const {
    tasks: allTasks,
    projects,
    users,
    appSettings,
    currentUser,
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
  const [expandedHeaders, setExpandedHeaders] = useState<Record<string, boolean>>({});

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

  const handleCardFileDrop = async (e: React.DragEvent, task: TaskItem) => {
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
    return groups;
  }, [tasks]);

  return (
    <div className="flex-1 w-full h-full overflow-x-auto overflow-y-hidden bg-[#F3F3F3] dark:bg-[#3A3A3A] p-4 select-none">
      <div className="flex space-x-6 h-full items-start">
        {Object.entries(groupedTasks).map(([projectName, groupItems]) => {
          const isHeaderExpanded = Boolean(expandedHeaders[projectName]);
          const projObj = projects.find((p) => p.name === projectName || p.id === groupItems[0]?.projectId);
          return (
            <div key={projectName} className="w-[370px] shrink-0 flex flex-col max-h-full">
              <button
                type="button"
                onClick={() => setExpandedHeaders((prev) => ({ ...prev, [projectName]: !prev[projectName] }))}
                className="flex items-center space-x-2 pb-2 px-1 text-left"
              >
                <div className="w-5 h-5 rounded-full border border-gray-400 flex items-center justify-center bg-white dark:bg-[#2A2A2A]">
                  {isHeaderExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </div>
                <h2 className="font-bold text-[13px] text-black dark:text-white tracking-tight truncate">
                  {projectName} ({groupItems.length})
                </h2>
              </button>

              {isHeaderExpanded && projObj && (
                <ApexProjectCard
                  size="lg"
                  className="mb-2.5"
                  image={projObj.image}
                  name={projObj.name}
                  projectKey={projObj.key}
                  initials={projObj.badge}
                  color={projObj.color || '#16A34A'}
                  revitVersion={`Revit ${projObj.revitVersion || projObj.year || '-'}`}
                  createdAt={projObj.createdAt}
                />
              )}

              <div className="flex flex-col space-y-3 overflow-y-auto pr-1">
                {groupItems.map((task) => {
                  const st = normalizeTaskStatus(task.status);
                  const bulletColor = getTaskStatusColor(st, statusColors);
                  const caps = getTaskCapabilities(task, currentUser.id, canInteract, canAssign, adminApp, canPurge, can('can_edit_task_20m'));

                    return (
                      <div
                        key={task.id}
                        data-task-id={task.id}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => handleCardFileDrop(e, task)}
                        className="w-[340px] min-h-[96px] bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 pr-4 hover:border-[#A8A8A8] dark:hover:border-[#6E6E6E] transition-colors"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div
                            className="flex items-center space-x-2 truncate cursor-pointer"
                            onClick={() => setChatTask(task)}
                            title={buildTaskTooltip(task)}
                          >
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: bulletColor }} />
                            <span className="font-bold text-[13px] text-[#1F1F1F] dark:text-white truncate hover:underline">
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
                          <span>{task.hoursReport != null ? `${formatTaskHours(task.hoursReport)} h` : '-'}</span>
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
                            className="flex-1 pr-2"
                          />

                          <div className="flex items-center space-x-2 shrink-0">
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
                          </div>
                        </div>

                        <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                          <TaskActionButtons
                            task={task}
                            splitLayout
                            onOpenChat={setChatTask}
                            onOpenFiles={setFilesTask}
                            onOpenComplete={setCompleteTask}
                            onEdit={(t) => onEditTask?.(t)}
                            onShare={setShareTask}
                            onDuplicate={(t) => onDuplicateTask?.(t)}
                            onDelete={setConfirmDeleteTask}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
            </div>
          );
        })}
      </div>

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
              <button onClick={() => setConfirmDeleteTask(null)} className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-[#6A6A6A]">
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
