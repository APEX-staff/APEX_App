import React, { useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  Node,
  Edge,
  BackgroundVariant,
  Panel,
  Handle,
  Position,
  MarkerType,
  ReactFlowInstance,
} from '@xyflow/react';
import { Workflow, Search } from 'lucide-react';
import { Project, TaskItem } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { getTaskStatusColor, getTaskStatusName, normalizeTaskStatus } from '@/utils/statusConstants';
import { ApexAvatar } from '@/components/ui/ApexControls';

interface ProjectMindmapProps {
  projects?: Project[];
}

const ProjectHubNode: React.FC<{ data: any }> = ({ data }) => {
  const { project, taskCount, ndBudget, isVertical } = data as {
    project: Project;
    taskCount: number;
    ndBudget: number;
    isVertical: boolean;
  };
  const st = project.status || 'active';
  return (
    <div className="w-[240px] rounded-[6px] border-2 border-[#16A34A] bg-white dark:bg-[#2A2A2A] text-[#1F1F1F] dark:text-[#F3F3F3] shadow-md p-2.5 select-none">
      <div className="flex items-center space-x-2.5">
        <ApexAvatar
          src={project.image}
          name={project.name}
          initials={(project.key || project.name).slice(0, 2)}
          color={project.color || '#16A34A'}
          size={36}
        />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[12px] truncate">
            {project.key ? `${project.key} - ${project.name}` : project.name}
          </div>
          <div className="flex items-center space-x-1.5 mt-0.5 text-[10px] text-[#888]">
            <span
              className={`px-1.5 py-0.2 rounded-full font-semibold ${
                st === 'active'
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : st === 'archive'
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
              }`}
            >
              {st}
            </span>
            <span>{taskCount} task{taskCount === 1 ? '' : 's'}</span>
            {ndBudget > 0 && <span>· {ndBudget}h</span>}
          </div>
        </div>
      </div>
      <Handle
        type="source"
        position={isVertical ? Position.Bottom : Position.Right}
        className="!w-2 !h-2 !bg-[#16A34A]"
      />
    </div>
  );
};

const ProjectTaskNode: React.FC<{ data: any }> = ({ data }) => {
  const { task, statusColor, optionBadge, isVertical } = data as {
    task: TaskItem;
    statusColor: string;
    optionBadge?: 'ND' | 'VA';
    isVertical: boolean;
  };
  const st = normalizeTaskStatus(task.status);
  const planH = Math.round((task.hoursPlanned ?? 0) * 100) / 100;
  const doneH = Math.round((task.hoursComplete ?? 0) * 100) / 100;
  return (
    <div
      className="w-[236px] rounded-[6px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#2A2A2A] text-[#1F1F1F] dark:text-[#F3F3F3] shadow-sm p-2 space-y-1 select-none"
      style={{ borderLeftWidth: 4, borderLeftColor: statusColor }}
    >
      <Handle
        type="target"
        position={isVertical ? Position.Top : Position.Left}
        className="!w-2 !h-2 !bg-gray-400"
      />
      {/* Row 1: Status dot + Task Name + Option badge */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center space-x-1.5 min-w-0">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: statusColor }} />
          <span className="font-semibold text-[11px] truncate" title={task.name}>
            {task.name}
          </span>
        </div>
        {optionBadge && (
          <span
            className={`px-1 py-0.2 rounded text-[9px] font-bold shrink-0 ${
              optionBadge === 'ND'
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
            }`}
          >
            {optionBadge}
          </span>
        )}
      </div>
      {/* Row 2: Assigner -> Assignee */}
      <div className="flex items-center justify-between text-[10px] text-gray-600 dark:text-gray-300 truncate">
        <span className="truncate" title={`By: ${task.assignedByName || '-'} → To: ${task.assignedToName || '-'}`}>
          {task.assignedByName || '-'} → <b>{task.assignedToName || '-'}</b>
        </span>
      </div>
      {/* Row 3: Status + Plan time + Complete time */}
      <div className="flex items-center justify-between text-[10px] text-[#888]">
        <span className="font-semibold" style={{ color: statusColor }}>
          {getTaskStatusName(st)}
        </span>
        <span className="shrink-0 tabular-nums">
          Plan {planH}h · Done {doneH}h
        </span>
      </div>
      <Handle
        type="source"
        position={isVertical ? Position.Bottom : Position.Right}
        className="!w-2 !h-2 !bg-gray-400"
      />
    </div>
  );
};

const nodeTypes = {
  projectHub: ProjectHubNode,
  projectTask: ProjectTaskNode,
};

export const ProjectMindmap: React.FC<ProjectMindmapProps> = ({ projects: propProjects }) => {
  const { projects: storeProjects, tasks, statusColors } = useAppStore();
  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>('vertical');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const lastMiddleClickRef = useRef(0);

  const handleMiddleDoubleClick = (e: React.MouseEvent) => {
    if (e.button !== 1) return;
    const now = Date.now();
    if (now - lastMiddleClickRef.current < 350) {
      e.preventDefault();
      lastMiddleClickRef.current = 0;
      rfInstanceRef.current?.fitView({ padding: 0.15, duration: 300 });
      return;
    }
    lastMiddleClickRef.current = now;
  };

  const sourceProjects = useMemo(
    () =>
      (propProjects || storeProjects)
        .filter((p) => p.layout !== 'timesheet' && (p.layout || '').toLowerCase() !== 'delete')
        .sort((a, b) => (a.key || a.name).localeCompare(b.key || b.name)),
    [propProjects, storeProjects]
  );

  const { nodes, edges } = useMemo(() => {
    const isVertical = orientation === 'vertical';
    const q = search.trim().toLowerCase();

    const activeTasks = tasks.filter((t) => !t.isDeleted);
    const filteredProjects = sourceProjects.filter((p) => {
      if (selectedProjectId !== 'all' && p.id !== selectedProjectId) return false;
      if (!q) return true;
      const pMatch =
        p.name.toLowerCase().includes(q) || (p.key || '').toLowerCase().includes(q);
      if (pMatch) return true;
      return activeTasks.some(
        (t) => t.projectId === p.id && t.name.toLowerCase().includes(q)
      );
    });

    const outNodes: Node[] = [];
    const outEdges: Edge[] = [];

    const NODE_W = 240;
    const NODE_H = 74;
    const GAP_X = isVertical ? 250 : 280;
    const GAP_Y = isVertical ? 120 : 92;

    let cursorPrimary = 0;

    filteredProjects.forEach((proj) => {
      const projTasks = activeTasks.filter((t) => t.projectId === proj.id);
      const taskIdSet = new Set(projTasks.map((t) => t.id));
      const childrenMap = new Map<string, TaskItem[]>();
      const roots: TaskItem[] = [];

      projTasks.forEach((t) => {
        if (t.parentId && taskIdSet.has(t.parentId)) {
          const arr = childrenMap.get(t.parentId) || [];
          arr.push(t);
          childrenMap.set(t.parentId, arr);
        } else {
          roots.push(t);
        }
      });

      const ndOpt = proj.options?.find((o) => o.optionType === 'new_design');
      const varOpt = proj.options?.find((o) => o.optionType === 'variation');

      // Compute leaf counts for balanced tree spacing
      const leafCountMap = new Map<string, number>();
      const calcLeaves = (tid: string): number => {
        const kids = childrenMap.get(tid) || [];
        if (kids.length === 0) {
          leafCountMap.set(tid, 1);
          return 1;
        }
        const sum = kids.reduce((acc, k) => acc + calcLeaves(k.id), 0);
        leafCountMap.set(tid, Math.max(1, sum));
        return Math.max(1, sum);
      };

      const totalLeaves =
        roots.length > 0 ? roots.reduce((acc, r) => acc + calcLeaves(r.id), 0) : 1;

      const projCenterOffset = cursorPrimary + ((totalLeaves - 1) * (isVertical ? GAP_X : GAP_Y)) / 2;

      const projNodeId = `proj-${proj.id}`;
      outNodes.push({
        id: projNodeId,
        type: 'projectHub',
        position: isVertical
          ? { x: projCenterOffset, y: 0 }
          : { x: 0, y: projCenterOffset },
        data: {
          project: proj,
          taskCount: projTasks.length,
          ndBudget: ndOpt?.budgetHours ?? 0,
          isVertical,
        },
        style: { width: NODE_W },
      });

      const placeSubtree = (task: TaskItem, parentNodeId: string, depth: number, startOffset: number): number => {
        const leaves = leafCountMap.get(task.id) || 1;
        const span = leaves * (isVertical ? GAP_X : GAP_Y);
        const center = startOffset + ((leaves - 1) * (isVertical ? GAP_X : GAP_Y)) / 2;
        const stNorm = normalizeTaskStatus(task.status);
        const stColor = getTaskStatusColor(stNorm, statusColors);
        const isInProgress = stNorm === 2 || stNorm === 3 || stNorm === 4;
        const optBadge: 'ND' | 'VA' | undefined =
          task.optionId && ndOpt && task.optionId === ndOpt.id
            ? 'ND'
            : task.optionId && varOpt && task.optionId === varOpt.id
            ? 'VA'
            : undefined;

        const tNodeId = `task-${task.id}`;
        outNodes.push({
          id: tNodeId,
          type: 'projectTask',
          position: isVertical
            ? { x: center, y: depth * GAP_Y }
            : { x: depth * GAP_X, y: center },
          data: {
            task,
            statusColor: stColor,
            optionBadge: optBadge,
            isVertical,
          },
          style: { width: 236, minHeight: NODE_H },
        });

        outEdges.push({
          id: `e-${parentNodeId}-${tNodeId}`,
          source: parentNodeId,
          target: tNodeId,
          type: 'smoothstep',
          animated: isInProgress,
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: stColor },
          style: { stroke: stColor, strokeWidth: isInProgress ? 2.25 : 1.75 },
        });

        const kids = childrenMap.get(task.id) || [];
        let childCursor = startOffset;
        kids.forEach((k) => {
          childCursor += placeSubtree(k, tNodeId, depth + 1, childCursor);
        });
        return span;
      };

      let rootCursor = cursorPrimary;
      roots.forEach((r) => {
        rootCursor += placeSubtree(r, projNodeId, 1, rootCursor);
      });

      cursorPrimary += totalLeaves * (isVertical ? GAP_X : GAP_Y) + (isVertical ? 100 : 80);
    });

    return { nodes: outNodes, edges: outEdges };
  }, [sourceProjects, tasks, statusColors, orientation, selectedProjectId, search]);

  return (
    <div
      onMouseDown={handleMiddleDoubleClick}
      className="flex-1 w-full h-full relative bg-[#F8F9FA] dark:bg-[#1E1E1E]"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onInit={(inst) => {
          rfInstanceRef.current = inst;
        }}
        fitView
        minZoom={0.05}
        maxZoom={3}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls className="!bg-white dark:!bg-[#2A2A2A] !border !border-[#D4D4D4] dark:!border-[#555] !rounded-[6px]" />
        <MiniMap
          pannable
          zoomable
          className="!bg-white dark:!bg-[#2A2A2A] !border !border-[#D4D4D4] dark:!border-[#555] !rounded-[6px]"
        />
        <Panel position="top-left" className="flex items-center space-x-2 bg-white/95 dark:bg-[#2A2A2A]/95 border border-[#D4D4D4] dark:border-[#555] rounded-[6px] p-1.5 shadow-sm text-[12px]">
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search project / task..."
              className="h-[28px] w-[180px] pl-7 pr-2 rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#222] text-[11px] focus:outline-none"
            />
            <Search size={13} className="absolute left-2 top-2 text-gray-400 pointer-events-none" />
          </div>

          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="h-[28px] max-w-[220px] px-2 rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#222] text-[11px] focus:outline-none"
          >
            <option value="all">All Projects ({sourceProjects.length})</option>
            {sourceProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key ? `${p.key} - ${p.name}` : p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOrientation((o) => (o === 'vertical' ? 'horizontal' : 'vertical'))}
            className="h-[28px] px-2.5 rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#2A2A2A] hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-1 text-[11px] font-medium"
            title="Toggle vertical / horizontal layout"
          >
            <Workflow size={13} />
            <span>{orientation === 'vertical' ? 'Vertical' : 'Horizontal'}</span>
          </button>
        </Panel>
      </ReactFlow>
    </div>
  );
};
