import React, { memo, useState } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import {
  FolderGit2,
  Clock,
  Flame,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  HelpCircle,
} from 'lucide-react';
import { TaskItem, TaskStatus } from '@/types';
import { getTaskStatusColor, getTaskStatusName } from '@/utils/statusConstants';
import { useAppStore } from '@/store/useAppStore';
import { TaskActionButtons } from './TaskDetailDrawers';

export interface MindmapNodeData {
  task: TaskItem;
  orientation?: 'horizontal' | 'vertical';
  isRoot?: boolean;
  onOpenChat?: (task: TaskItem) => void;
  onOpenFiles?: (task: TaskItem) => void;
  onOpenComplete?: (task: TaskItem) => void;
  onEdit?: (task: TaskItem) => void;
  onShare?: (task: TaskItem) => void;
  onDuplicate?: (task: TaskItem) => void;
  onDelete?: (task: TaskItem) => void;
  onDropFile?: (task: TaskItem, files: File[]) => void;
}

export const MindmapNodeCard: React.FC<NodeProps> = memo((props) => {
  const { statusColors } = useAppStore();
  const [isDragOver, setIsDragOver] = useState(false);
  const data = props.data as unknown as MindmapNodeData;
  const task = data.task;
  const isHorizontal = data.orientation !== 'vertical';
  const isRoot = data.isRoot || !task.parentId;
  const statusColor = getTaskStatusColor(task.status, statusColors);
  const statusLabel = getTaskStatusName(task.status);

  const getStatusIcon = (status: TaskStatus) => {
    switch (status) {
      case 0:
      case 3:
        return CheckCircle2;
      case 2:
        return PlayCircle;
      case 4:
      case 5:
        return AlertCircle;
      default:
        return HelpCircle;
    }
  };

  const StatusIcon = getStatusIcon(task.status);
  const hasOT = (task.hoursOt ?? 0) > 0;

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          if (!task.isDeleted && task.status !== 0) setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragOver(false);
      }}
      onDrop={(e) => {
        const dropped = Array.from(e.dataTransfer?.files || []);
        if (dropped.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
          data.onDropFile?.(task, dropped);
        }
      }}
      className={`w-72 bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200/90 dark:border-slate-800 border-l-[5px] p-3 text-slate-800 dark:text-slate-100 transition-all duration-150 hover:shadow-xl hover:scale-[1.02] cursor-pointer ${
        isDragOver ? 'ring-2 ring-blue-500 border-blue-500' : isRoot ? 'ring-2 ring-blue-500/30' : ''
      }`}
      style={{ borderLeftColor: statusColor }}
    >
      <Handle
        type="target"
        position={isHorizontal ? Position.Left : Position.Top}
        className="!bg-blue-500 !w-3 !h-3 !border-2 !border-white dark:!border-slate-900"
      />

      <div className="flex items-center justify-between mb-1.5">
        <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300">
          <FolderGit2 size={10} />
          <span className="truncate max-w-[100px]">{task.projectKey}</span>
        </span>

        <div className="flex items-center space-x-1">
          {hasOT && (
            <span
              className="inline-flex items-center space-x-0.5 px-1 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[9px] font-bold"
              title={task.otNote}
            >
              <Flame size={10} className="text-rose-500" />
              <span>+{task.hoursOt}h</span>
            </span>
          )}
          <span
            className="inline-flex items-center space-x-1 text-[10px] font-bold"
            style={{ color: statusColor }}
          >
            <StatusIcon size={11} />
            <span>{statusLabel}</span>
          </span>
        </div>
      </div>

      <div className="text-xs font-bold leading-snug line-clamp-2 mb-2 text-slate-900 dark:text-white">
        {task.name}
      </div>

      <div className="mb-2">
        <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
          <span className="flex items-center space-x-1">
            <span>Progress</span>
            {task.checkOnly && (
              <span className="px-1 rounded bg-orange-100 text-orange-700 font-semibold text-[9px]">OnlyCheck</span>
            )}
          </span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {task.progress ?? 0}%
          </span>
        </div>
        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${task.progress ?? 0}%`, backgroundColor: statusColor }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center space-x-1.5">
          <div
            className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white shadow-sm"
            style={{ backgroundColor: task.assignedToColor || '#3B82F6' }}
            title={task.assignedToName}
          >
            {task.assignedToInitials || 'U'}
          </div>
          <span className="truncate max-w-[90px] font-medium text-slate-700 dark:text-slate-300">
            {task.assignedToName}
          </span>
        </div>

        <div className="flex items-center space-x-1">
          <Clock size={10} />
          <span className="truncate max-w-[80px]">{task.deadlineText || '--'}</span>
        </div>
      </div>

      {data.onOpenChat && data.onOpenFiles && data.onOpenComplete && data.onShare && data.onDelete && (
        <div className="pt-1.5 mt-1.5 border-t border-slate-100 dark:border-slate-800">
          <TaskActionButtons
            task={task}
            splitLayout
            onOpenChat={data.onOpenChat}
            onOpenFiles={data.onOpenFiles}
            onOpenComplete={data.onOpenComplete}
            onEdit={data.onEdit}
            onShare={data.onShare}
            onDuplicate={data.onDuplicate}
            onDelete={data.onDelete}
          />
        </div>
      )}

      <Handle
        type="source"
        position={isHorizontal ? Position.Right : Position.Bottom}
        className="!bg-blue-500 !w-3 !h-3 !border-2 !border-white dark:!border-slate-900"
      />
    </div>
  );
});

MindmapNodeCard.displayName = 'MindmapNodeCard';
