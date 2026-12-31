import React, { useMemo, useRef, useState, useCallback } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Node,
  Edge,
  BackgroundVariant,
  Panel,
  ReactFlowInstance,
  Viewport,
} from '@xyflow/react';
import {
  GitBranch,
  Maximize2,
  RefreshCw,
  SlidersHorizontal,
  Workflow,
  Sparkles,
} from 'lucide-react';
import { TaskItem } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { setupService } from '@/services/setupService';
import { uploadTaskFilesWithWorkflow } from '@/services/taskFileWorkflow';
import { MindmapNodeCard } from './MindmapNodeCard';
import {
  TaskChatDrawer,
  TaskFilesDrawer,
  CompleteTaskDialog,
  ShareTaskDialog,
} from './TaskDetailDrawers';

const nodeTypes = {
  taskNode: MindmapNodeCard,
};

interface TaskMindmapProps {
  tasks: TaskItem[];
  onEditTask?: (task: TaskItem) => void;
  onDuplicateTask?: (task: TaskItem) => void;
}

const persistedTaskMindmap: {
  orientation: 'horizontal' | 'vertical';
  viewport: Viewport | null;
} = {
  orientation: 'vertical',
  viewport: null,
};

export const TaskMindmap: React.FC<TaskMindmapProps> = ({ tasks, onEditTask, onDuplicateTask }) => {
  const { updateTaskStatus, deleteTask, projects, users, currentUser, appSettings, can, initData, pushToast } = useAppStore();
  const canInteract = can('interact');
  const [orientation, setOrientation] = useState<'horizontal' | 'vertical'>(
    () => persistedTaskMindmap.orientation
  );
  const [chatTask, setChatTask] = useState<TaskItem | null>(null);
  const [filesTask, setFilesTask] = useState<TaskItem | null>(null);
  const [completeTask, setCompleteTask] = useState<TaskItem | null>(null);
  const [shareTask, setShareTask] = useState<TaskItem | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<TaskItem | null>(null);
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const lastMiddleClickRef = useRef(0);

  const handleMiddleDoubleClick = useCallback((e: React.MouseEvent) => {
    if (e.button !== 1) return;
    const now = Date.now();
    if (now - lastMiddleClickRef.current < 350) {
      e.preventDefault();
      lastMiddleClickRef.current = 0;
      rfInstanceRef.current?.fitView({ padding: 0.2, duration: 300 });
      return;
    }
    lastMiddleClickRef.current = now;
  }, []);

  const handleNodeFileDrop = useCallback(
    async (task: TaskItem, files: File[]) => {
      if (files.length === 0 || !canInteract || task.isDeleted || task.shareReadOnly || task.status === 0) return;
      try {
        const teams = await setupService.fetchTeams().catch(() => []);
        pushToast('Uploading', `Uploading ${files.length} file(s) to "${task.name}"...`, 'info');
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
        if (res.errors.length > 0) {
          pushToast('Upload / NAS Warning', res.errors.join(' | '), 'error');
        } else {
          pushToast('Uploaded', `Uploaded ${res.count} file(s) to "${task.name}" (${res.group}).`, 'success');
        }
      } catch (err) {
        console.error('Drop file upload failed:', err);
        pushToast('Upload Failed', 'Could not upload dropped file(s).', 'error');
      }
    },
    [canInteract, currentUser, projects, users, appSettings.nas_path, appSettings.nas, updateTaskStatus, pushToast]
  );

  // Compute hierarchical layout
  const { initialNodes, initialEdges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];

    // Map parent to children
    const taskMap = new Map<string, TaskItem>();
    const childrenMap = new Map<string, TaskItem[]>();

    tasks.forEach((t) => {
      taskMap.set(t.id, t);
      if (t.parentId) {
        const arr = childrenMap.get(t.parentId) || [];
        arr.push(t);
        childrenMap.set(t.parentId, arr);
      }
    });

    // Find roots
    const roots = tasks.filter((t) => !t.parentId || !taskMap.has(t.parentId));

    const X_GAP = orientation === 'horizontal' ? 380 : 340;
    const Y_GAP = orientation === 'horizontal' ? 180 : 260;

    let leafCounter = 0;

    // Recursive layout calculator
    const positionSubtree = (taskId: string, depth: number): { x: number; y: number } => {
      const task = taskMap.get(taskId)!;
      const children = childrenMap.get(taskId) || [];

      let posX = 0;
      let posY = 0;

      if (children.length === 0) {
        // Leaf node
        if (orientation === 'horizontal') {
          posX = depth * X_GAP;
          posY = leafCounter * Y_GAP;
        } else {
          posX = leafCounter * X_GAP;
          posY = depth * Y_GAP;
        }
        leafCounter++;
      } else {
        // Parent node position will be centered around its children
        const childPositions = children.map((c) => positionSubtree(c.id, depth + 1));

        if (orientation === 'horizontal') {
          posX = depth * X_GAP;
          const minY = childPositions[0].y;
          const maxY = childPositions[childPositions.length - 1].y;
          posY = (minY + maxY) / 2;
        } else {
          posY = depth * Y_GAP;
          const minX = childPositions[0].x;
          const maxX = childPositions[childPositions.length - 1].x;
          posX = (minX + maxX) / 2;
        }
      }

      nodes.push({
        id: task.id,
        type: 'taskNode',
        position: { x: posX, y: posY },
        data: {
          task,
          orientation,
          isRoot: !task.parentId || !taskMap.has(task.parentId),
          onOpenChat: setChatTask,
          onOpenFiles: setFilesTask,
          onOpenComplete: setCompleteTask,
          onEdit: (t: TaskItem) => onEditTask?.(t),
          onShare: setShareTask,
          onDuplicate: (t: TaskItem) => onDuplicateTask?.(t),
          onDelete: setConfirmDeleteTask,
          onDropFile: handleNodeFileDrop,
        },
      });

      // Create edges for children
      children.forEach((child) => {
        edges.push({
          id: `edge-${task.id}-${child.id}`,
          source: task.id,
          target: child.id,
          type: 'smoothstep',
          animated: child.status === 2, // Animate edges for in-progress tasks
          style: {
            stroke:
              child.status === 0
                ? '#10b981'
                : child.status === 2
                ? '#3b82f6'
                : '#94a3b8',
            strokeWidth: 2,
          },
        });
      });

      return { x: posX, y: posY };
    };

    // Position each tree root
    roots.forEach((root) => {
      positionSubtree(root.id, 0);
      leafCounter += 0.5; // add separation between different root trees
    });

    return { initialNodes: nodes, initialEdges: edges };
  }, [tasks, orientation, onEditTask, onDuplicateTask]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  React.useEffect(() => {
    setNodes(initialNodes);
    setEdges(initialEdges);
  }, [initialNodes, initialEdges, setNodes, setEdges]);

  const toggleOrientation = useCallback(() => {
    setOrientation((prev) => {
      const next = prev === 'horizontal' ? 'vertical' : 'horizontal';
      persistedTaskMindmap.orientation = next;
      return next;
    });
  }, []);

  return (
    <div
      onMouseDown={handleMiddleDoubleClick}
      className="w-full h-full relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden shadow-inner animate-fade-in"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        onInit={(inst) => {
          rfInstanceRef.current = inst;
        }}
        defaultViewport={persistedTaskMindmap.viewport || undefined}
        fitView={!persistedTaskMindmap.viewport}
        onMoveEnd={(_ev, vp) => {
          persistedTaskMindmap.viewport = vp;
        }}
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.2}
        maxZoom={1.8}
        defaultEdgeOptions={{ type: 'smoothstep' }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1.5}
          color="#94a3b8"
          className="opacity-40 dark:opacity-20"
        />

        <Controls
          className="!bg-white dark:!bg-slate-900 !border !border-slate-200 dark:!border-slate-800 !rounded-xl !shadow-md"
          showInteractive={false}
        />

        <MiniMap
          nodeStrokeWidth={3}
          nodeColor={(node) => {
            const data = node.data as { task?: TaskItem };
            if (data?.task?.status === 0) return '#10b981';
            if (data?.task?.status === 2) return '#3b82f6';
            return '#f59e0b';
          }}
          zoomable
          pannable
          className="!bottom-4 !right-4 !border !border-slate-200 dark:!border-slate-800 !rounded-xl"
        />

        {/* Top Control Bar Panel */}
        <Panel position="top-right" className="m-3">
          <div className="flex items-center space-x-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-1.5 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-md">
            <button
              onClick={toggleOrientation}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
              title="Toggle Layout (Horizontal / Vertical)"
            >
              <Workflow size={14} />
              <span>
                {orientation === 'horizontal' ? 'Horizontal' : 'Vertical'}
              </span>
            </button>

            <div className="h-4 w-[1px] bg-slate-200 dark:bg-slate-700" />

            <div className="flex items-center space-x-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 px-2">
              <Sparkles size={13} className="text-amber-500" />
              <span>{tasks.length} tasks</span>
            </div>
          </div>
        </Panel>

        {/* Top Left Info Panel */}
        <Panel position="top-left" className="m-3">
          <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-3.5 py-2 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-sm text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
              <GitBranch size={14} className="text-blue-600 dark:text-blue-400" />
              <span>WBS Mindmap</span>
            </span>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Drag cards to move • Scroll to zoom
            </p>
          </div>
        </Panel>
      </ReactFlow>

      <TaskChatDrawer task={chatTask} onClose={() => setChatTask(null)} />
      <TaskFilesDrawer task={filesTask} onClose={() => setFilesTask(null)} />
      <CompleteTaskDialog
        task={completeTask}
        onClose={() => setCompleteTask(null)}
        onConfirm={(comment) => {
          if (completeTask) updateTaskStatus(completeTask.id, 0, comment);
        }}
      />
      <ShareTaskDialog task={shareTask} onClose={() => setShareTask(null)} />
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
