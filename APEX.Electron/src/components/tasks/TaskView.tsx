import React, { useState, useMemo } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { TaskFilterBar } from './TaskFilterBar';
import { TaskTable } from './TaskTable';
import { TaskGrid } from './TaskGrid';
import { TaskMindmap } from './TaskMindmap';
import { NewTaskDialog } from './NewTaskDialog';
import { filterTasks, sortTasks } from '@/utils/taskFilterUtils';
import { TaskItem } from '@/types';

export const TaskView: React.FC = () => {
  const {
    tasks,
    viewMode,
    searchTerm,
    selectedProjectId,
    selectedStatus,
    selectedStatuses,
    isAssignedToMe,
    filterToday,
    filterWeek,
    filterMonth,
    filterYear,
    currentUser,
    can,
    selectedRoleOverride,
    roles,
    userRoles,
  } = useAppStore();

  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [duplicateTask, setDuplicateTask] = useState<TaskItem | null>(null);

  const filteredTasks = useMemo(() => {
    const filtered = filterTasks(tasks, {
      searchTerm,
      selectedProjectId,
      selectedStatus,
      selectedStatuses,
      isAssignedToMe,
      isPlan: false,
      canSeeAllTasks: can('see_tasks'),
      seeDeleted: can('see_deleted'),
      currentUserId: currentUser?.id,
      filterToday,
      filterWeek,
      filterMonth,
      filterYear,
    });
    return sortTasks(filtered);
  }, [
    tasks,
    searchTerm,
    selectedProjectId,
    selectedStatus,
    selectedStatuses,
    isAssignedToMe,
    currentUser?.id,
    filterToday,
    filterWeek,
    filterMonth,
    filterYear,
    can,
    selectedRoleOverride,
    roles,
    userRoles,
  ]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-[#3A3A3A]">
      <TaskFilterBar
        onOpenNewTask={() => {
          setEditingTask(null);
          setDuplicateTask(null);
          setIsNewTaskOpen(true);
        }}
      />

      <div className="flex-1 overflow-hidden relative flex flex-col">
        {viewMode === 'table' ? (
          <TaskTable
            tasks={filteredTasks}
            onEditTask={(t) => {
              setEditingTask(t);
              setDuplicateTask(null);
              setIsNewTaskOpen(true);
            }}
            onDuplicateTask={(t) => {
              setEditingTask(null);
              setDuplicateTask(t);
              setIsNewTaskOpen(true);
            }}
          />
        ) : viewMode === 'grid' ? (
          <TaskGrid
            tasks={filteredTasks}
            onEditTask={(t) => {
              setEditingTask(t);
              setDuplicateTask(null);
              setIsNewTaskOpen(true);
            }}
            onDuplicateTask={(t) => {
              setEditingTask(null);
              setDuplicateTask(t);
              setIsNewTaskOpen(true);
            }}
          />
        ) : (
          <TaskMindmap
            tasks={filteredTasks}
            onEditTask={(t) => {
              setEditingTask(t);
              setDuplicateTask(null);
              setIsNewTaskOpen(true);
            }}
            onDuplicateTask={(t) => {
              setEditingTask(null);
              setDuplicateTask(t);
              setIsNewTaskOpen(true);
            }}
          />
        )}
      </div>

      <NewTaskDialog
        isOpen={isNewTaskOpen}
        editTask={editingTask}
        duplicateFrom={duplicateTask}
        onClose={() => {
          setIsNewTaskOpen(false);
          setEditingTask(null);
          setDuplicateTask(null);
        }}
      />
    </div>
  );
};
