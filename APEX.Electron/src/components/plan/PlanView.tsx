import React, { useState, useMemo, useEffect } from 'react';
import {
  RotateCw,
  Search,
  ChevronDown,
  LayoutGrid,
  Table as TableIcon,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { TaskTable } from '@/components/tasks/TaskTable';
import { TaskGrid } from '@/components/tasks/TaskGrid';
import { NewTaskDialog } from '@/components/tasks/NewTaskDialog';
import { taskService } from '@/services/taskService';
import { filterTasks, sortTasks } from '@/utils/taskFilterUtils';
import { TASK_STATUS_LIST } from '@/utils/statusConstants';
import { isEngineerTeam } from '@/utils/permissionUtils';
import { ApexAvatar, ApexSegmentedToggle, ApexTextBox } from '@/components/ui/ApexControls';
import { TaskItem } from '@/types';

export const PlanView: React.FC = () => {
  const {
    tasks,
    projects,
    currentUser,
    initData,
    isLoadingData,
    searchTerm,
    setSearchTerm,
    selectedProjectId,
    setSelectedProjectId,
    selectedStatuses,
    setSelectedStatuses,
    filterToday,
    setFilterToday,
    filterWeek,
    setFilterWeek,
    filterMonth,
    setFilterMonth,
    filterYear,
    setFilterYear,
    can,
    selectedRoleOverride,
    roles,
    userRoles,
  } = useAppStore();

  const [isShared, setIsShared] = useState(false); // default "Of me"
  const [sharedTaskIds, setSharedTaskIds] = useState<Set<string>>(new Set());
  const [readOnlyTaskIds, setReadOnlyTaskIds] = useState<Set<string>>(new Set());
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isProjectOpen, setIsProjectOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const [isGridView, setIsGridView] = useState(false);
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [duplicatingTask, setDuplicatingTask] = useState<TaskItem | null>(null);

  useEffect(() => {
    if (!currentUser?.id) return;
    taskService
      .fetchTaskShares(currentUser.id)
      .then((shares) => {
        setSharedTaskIds(new Set(shares.map((s) => s.taskId)));
        setReadOnlyTaskIds(new Set(shares.filter((s) => s.isReadOnly).map((s) => s.taskId)));
      })
      .catch(() => {});
  }, [currentUser?.id]);

  const selectableProjects = useMemo(
    () =>
      projects
        .filter((p) => p.layout !== 'timesheet' && (p.layout || '').toLowerCase() !== 'delete')
        .filter((p) => !projectSearch.trim() || p.name.toLowerCase().includes(projectSearch.toLowerCase())),
    [projects, projectSearch]
  );

  const filteredPlanTasks = useMemo(() => {
    const filtered = filterTasks(tasks, {
      searchTerm,
      selectedProjectId,
      selectedStatuses,
      isPlan: true,
      isShared,
      sharedTaskIds,
      currentUserId: currentUser?.id,
      canSeeAllTasks: can('see_tasks'),
      seeDeleted: can('see_deleted'),
      filterToday,
      filterWeek,
      filterMonth,
      filterYear,
    }).map((t) =>
      isShared && readOnlyTaskIds.has(t.id)
        ? { ...t, isSharedWithMe: true, shareReadOnly: true }
        : t
    );
    return sortTasks(filtered);
  }, [
    tasks,
    searchTerm,
    selectedProjectId,
    selectedStatuses,
    isShared,
    sharedTaskIds,
    readOnlyTaskIds,
    currentUser?.id,
    can,
    selectedRoleOverride,
    roles,
    userRoles,
    filterToday,
    filterWeek,
    filterMonth,
    filterYear,
  ]);

  const toggleStatusOption = (code: number) => {
    const next = selectedStatuses.includes(code)
      ? selectedStatuses.filter((s) => s !== code)
      : [...selectedStatuses, code];
    setSelectedStatuses(next);
  };

  const canAssign = can('can_assign') || isEngineerTeam(currentUser.team);
  const statusLabel =
    selectedStatuses.length === 0 || selectedStatuses.length === TASK_STATUS_LIST.length
      ? 'Status (All)'
      : `Status (${selectedStatuses.length})`;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#F3F3F3] dark:bg-[#3A3A3A] select-none text-[#1F1F1F] dark:text-[#F3F3F3]">
      {/* Plan Filter Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-[#F3F3F3] dark:bg-[#3A3A3A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px]">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => initData()}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} className={isLoadingData ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox
            value={searchTerm}
            onChange={setSearchTerm}
            hint="Search"
            isSearch
            className="w-[220px]"
          />

          {canAssign && (
            <ApexSegmentedToggle
              leftLabel="Shared"
              rightLabel="Of me"
              isRightActive={!isShared}
              onChange={(right) => setIsShared(!right)}
            />
          )}

          <label className="flex items-center space-x-1.5 cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={filterToday}
              onChange={(e) => setFilterToday(e.target.checked)}
              className="w-4 h-4 rounded border-[#EDEDED] dark:border-[#4E4E4E] text-[#1A1A1A] cursor-pointer"
            />
            <span className="text-[12px]">Today</span>
          </label>

          <ApexTextBox
            value={filterWeek}
            onChange={setFilterWeek}
            hint="Week"
            align="center"
            className="w-[72px]"
          />

          <div className="relative w-[72px] h-[30px]">
            <span className="absolute -top-2 left-2 px-1 bg-[#F3F3F3] dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">
              Month
            </span>
            <input
              type="text"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="w-full h-full px-2 pt-0.5 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px] text-center focus:outline-none"
            />
          </div>

          <div className="relative w-[80px] h-[30px]">
            <span className="absolute -top-2 left-2 px-1 bg-[#F3F3F3] dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">
              Year
            </span>
            <input
              type="text"
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="w-full h-full px-2 pt-0.5 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px] text-center focus:outline-none"
            />
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center space-x-2.5">
          <div className="relative">
            <button
              onClick={() => setIsStatusOpen(!isStatusOpen)}
              className="w-[140px] h-[30px] px-2.5 flex items-center justify-between bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px] text-gray-600 dark:text-gray-200"
            >
              <span>
                {selectedStatuses.length === TASK_STATUS_LIST.length
                  ? 'All Status'
                  : selectedStatuses.length === 1
                  ? TASK_STATUS_LIST.find((s) => s.code === selectedStatuses[0])?.name || 'Status'
                  : `Status (${selectedStatuses.length})`}
              </span>
              <ChevronDown size={14} className="text-gray-500" />
            </button>
            {isStatusOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setIsStatusOpen(false)} />
                <div className="absolute right-0 mt-1 w-[160px] bg-white dark:bg-[#2A2A2A] border border-gray-200 dark:border-[#4E4E4E] rounded py-1 z-30 text-xs">
                <label className="flex items-center space-x-2 px-3 py-1.5 border-b border-gray-100 dark:border-[#4E4E4E] hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={selectedStatuses.length === TASK_STATUS_LIST.length}
                    onChange={(e) => setSelectedStatuses(e.target.checked ? [0, 1, 2, 3, 4, 5] : [])}
                    className="w-3.5 h-3.5 rounded"
                  />
                  <span>All</span>
                </label>
                {TASK_STATUS_LIST.map((s) => (
                  <label
                    key={s.code}
                    className="flex items-center space-x-2 px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedStatuses.includes(s.code)}
                      onChange={() => toggleStatusOption(s.code)}
                      className="w-3.5 h-3.5 rounded"
                    />
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.name}</span>
                  </label>
                ))}
              </div>
              </>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => setIsProjectOpen(!isProjectOpen)}
              className="w-[180px] h-[30px] px-2.5 flex items-center justify-between bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px] text-gray-600 dark:text-gray-200"
            >
              <span className="truncate">
                {selectedProjectId === 'all' ? 'Project' : projects.find((p) => p.id === selectedProjectId)?.key || 'Project'}
              </span>
              <ChevronDown size={14} className="text-gray-500 shrink-0" />
            </button>
            {isProjectOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setIsProjectOpen(false)} />
                <div className="absolute right-0 mt-1 w-[240px] max-h-72 overflow-y-auto bg-white dark:bg-[#2A2A2A] border border-gray-200 dark:border-[#4E4E4E] rounded py-1 z-30 text-xs">
                <div className="px-2 pb-1">
                  <input
                    type="text"
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="Filter project..."
                    className="w-full px-2 py-1 border border-gray-200 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-[11px] focus:outline-none"
                  />
                </div>
                <button
                  onClick={() => { setSelectedProjectId('all'); setIsProjectOpen(false); }}
                  className="w-full px-3 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 font-medium"
                >
                  All Projects
                </button>
                {selectableProjects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { setSelectedProjectId(p.id); setIsProjectOpen(false); }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] flex items-center space-x-2 truncate"
                  >
                    <ApexAvatar
                      src={p.image}
                      name={p.name}
                      initials={p.badge || p.key?.slice(0, 2)}
                      color={p.color || '#16A34A'}
                      size={30}
                    />
                    <span className="truncate">{p.key ? `${p.key} - ${p.name}` : p.name}</span>
                  </button>
                ))}
              </div>
              </>
            )}
          </div>

          {canAssign && (
            <button
              onClick={() => {
                setEditingTask(null);
                setDuplicatingTask(null);
                setIsNewTaskOpen(true);
              }}
              className="w-[100px] h-[30px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[12px] font-medium rounded-[4px] flex items-center justify-center transition-colors shadow-sm"
            >
              New Task
            </button>
          )}
          <button
            onClick={() => setIsGridView(!isGridView)}
            className="apex-icon-btn"
            title="Switch View"
          >
            {isGridView ? <TableIcon size={18} /> : <LayoutGrid size={18} />}
          </button>
        </div>
      </div>

      {/* Main Table or Grid */}
      <div className="flex-1 overflow-hidden relative flex flex-col">
        {isGridView ? (
          <TaskGrid
            tasks={filteredPlanTasks}
            onEditTask={(t) => {
              setEditingTask(t);
              setDuplicatingTask(null);
              setIsNewTaskOpen(true);
            }}
            onDuplicateTask={(t) => {
              setEditingTask(null);
              setDuplicatingTask(t);
              setIsNewTaskOpen(true);
            }}
          />
        ) : (
          <TaskTable
            tasks={filteredPlanTasks}
            forceShowBy
            onEditTask={(t) => {
              setEditingTask(t);
              setDuplicatingTask(null);
              setIsNewTaskOpen(true);
            }}
            onDuplicateTask={(t) => {
              setEditingTask(null);
              setDuplicatingTask(t);
              setIsNewTaskOpen(true);
            }}
          />
        )}
      </div>

      <NewTaskDialog
        isOpen={isNewTaskOpen}
        onClose={() => {
          setIsNewTaskOpen(false);
          setEditingTask(null);
          setDuplicatingTask(null);
        }}
        editTask={editingTask}
        duplicateFrom={duplicatingTask}
        lockAssignedToSelf={!isShared && !editingTask && !duplicatingTask}
      />
    </div>
  );
};
