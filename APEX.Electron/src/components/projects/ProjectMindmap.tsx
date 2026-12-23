import React, { useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  Node,
  Edge,
  EdgeProps,
  BackgroundVariant,
  Panel,
  Handle,
  Position,
  MarkerType,
  ReactFlowInstance,
  Viewport,
} from '@xyflow/react';
import { Workflow, Search, ChevronDown } from 'lucide-react';
import { Project, TaskItem, User } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { getTaskStatusColor, getTaskStatusName, normalizeTaskStatus, TASK_STATUS_META } from '@/utils/statusConstants';
import { buildTaskTooltip } from '@/utils/taskPermissionUtils';
import { filterTasks } from '@/utils/taskFilterUtils';
import { getIsoWeekInfo } from '@/utils/dateUtils';
import { ApexAvatar, ApexTextBox } from '@/components/ui/ApexControls';

interface ProjectMindmapProps {
  projects?: Project[];
}

const MINDMAP_STATUS_OPTIONS = [
  { id: 1, name: TASK_STATUS_META[1].name, color: TASK_STATUS_META[1].color },
  { id: 2, name: TASK_STATUS_META[2].name, color: TASK_STATUS_META[2].color },
  { id: 3, name: TASK_STATUS_META[3].name, color: TASK_STATUS_META[3].color },
  { id: 4, name: TASK_STATUS_META[4].name, color: TASK_STATUS_META[4].color },
  { id: 5, name: TASK_STATUS_META[5].name, color: TASK_STATUS_META[5].color },
  { id: 0, name: TASK_STATUS_META[0].name, color: TASK_STATUS_META[0].color },
];

// Persistent state across tab switches (never resets when leaving and returning)
const persistedProjectMindmap: {
  orientation: 'vertical' | 'horizontal';
  selectedProjectId: string;
  selectedTeam: string;
  selectedStatuses: number[];
  search: string;
  filterToday: boolean;
  filterWeek: string;
  filterMonth: string;
  filterYear: string;
  viewport: Viewport | null;
} = {
  orientation: 'vertical',
  selectedProjectId: 'all',
  selectedTeam: 'all',
  selectedStatuses: [1, 2, 3, 4, 5, 0],
  search: '',
  filterToday: false,
  filterWeek: String(getIsoWeekInfo(new Date()).week),
  filterMonth: String(new Date().getMonth() + 1),
  filterYear: String(new Date().getFullYear()),
  viewport: null,
};

// Clean orthogonal bracket edge (ZERO S-bends/zigzag in both vertical & horizontal) with animated dots for active tasks
const SignalEdge: React.FC<EdgeProps> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  markerEnd,
  data,
}) => {
  const isVertical = Boolean((data as any)?.isVertical ?? true);
  const isActive = Boolean((data as any)?.isActive);
  const strokeColor = String((style as any)?.stroke || '#94A3B8');

  let edgePath: string;
  if (isVertical) {
    if (Math.abs(sourceX - targetX) < 16) {
      edgePath = `M ${targetX} ${sourceY} L ${targetX} ${targetY}`;
    } else {
      const midY = Math.round(sourceY + (targetY - sourceY) / 2);
      edgePath = `M ${sourceX} ${sourceY} L ${sourceX} ${midY} L ${targetX} ${midY} L ${targetX} ${targetY}`;
    }
  } else {
    if (Math.abs(sourceY - targetY) < 24) {
      edgePath = `M ${sourceX} ${targetY} L ${targetX} ${targetY}`;
    } else {
      const midX = Math.round(sourceX + (targetX - sourceX) / 2);
      edgePath = `M ${sourceX} ${sourceY} L ${midX} ${sourceY} L ${midX} ${targetY} L ${targetX} ${targetY}`;
    }
  }

  return (
    <g>
      <path
        id={id}
        d={edgePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={isActive ? 2 : 1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        markerEnd={markerEnd}
      />
      {isActive &&
        [0, -1.6, -3.2].map((beginSec, idx) => (
          <circle key={idx} r="3.5" fill={strokeColor} stroke="#FFFFFF" strokeWidth="1.1">
            <animateMotion
              dur="4.8s"
              begin={`${beginSec}s`}
              repeatCount="indefinite"
              path={edgePath}
            />
          </circle>
        ))}
    </g>
  );
};

const ProjectHubNode: React.FC<{ data: any }> = ({ data }) => {
  const { project, taskCount, ndBudget, isVertical } = data as {
    project: Project;
    taskCount: number;
    ndBudget: number;
    isVertical: boolean;
  };
  const st = project.status || 'active';
  return (
    <div className="w-[264px] min-h-[90px] flex items-center rounded-[6px] border-2 border-[#16A34A] bg-white dark:bg-[#2A2A2A] text-[#1F1F1F] dark:text-[#F3F3F3] shadow-md p-2.5 select-none">
      <div className="flex items-center space-x-2.5 w-full min-w-0">
        <ApexAvatar
          src={project.image}
          name={project.name}
          initials={(project.key || project.name).slice(0, 2)}
          color={project.color || '#16A34A'}
          size={36}
        />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[12px] truncate" title={project.key ? `${project.key} - ${project.name}` : project.name}>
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
  const { task, assignerUser, assigneeUser, statusColor, optionBadge, isVertical } = data as {
    task: TaskItem;
    assignerUser?: User;
    assigneeUser?: User;
    statusColor: string;
    optionBadge?: 'ND' | 'VA';
    isVertical: boolean;
  };
  const st = normalizeTaskStatus(task.status);
  const planH = Math.round((task.hoursPlanned ?? 0) * 100) / 100;
  const doneH = Math.round((task.hoursComplete ?? 0) * 100) / 100;
  const tooltipText = buildTaskTooltip(task);

  return (
    <div
      title={tooltipText}
      className="w-[264px] min-h-[90px] rounded-[6px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#2A2A2A] text-[#1F1F1F] dark:text-[#F3F3F3] shadow-sm p-2.5 space-y-1.5 select-none"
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
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: statusColor }} />
          <span className="font-bold text-[11px] truncate">{task.name}</span>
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

      {/* Row 2: Assigner (avatar + name) -> Assignee (avatar + name) */}
      <div className="flex items-center space-x-1 text-[10px] text-gray-700 dark:text-gray-200 min-w-0">
        <div className="flex items-center space-x-1 min-w-0 flex-1 bg-gray-100/80 dark:bg-[#333] rounded px-1 py-0.5">
          <ApexAvatar
            src={assignerUser?.avatar}
            name={assignerUser?.name || task.assignedByName}
            initials={assignerUser?.initials}
            color={assignerUser?.color || '#64748B'}
            size={18}
          />
          <span className="truncate">{task.assignedByName || '-'}</span>
        </div>
        <span className="text-gray-400 shrink-0 font-bold">→</span>
        <div className="flex items-center space-x-1 min-w-0 flex-1 bg-gray-100/80 dark:bg-[#333] rounded px-1 py-0.5">
          <ApexAvatar
            src={assigneeUser?.avatar || task.assignedToAvatar}
            name={assigneeUser?.name || task.assignedToName}
            initials={assigneeUser?.initials || task.assignedToInitials}
            color={assigneeUser?.color || task.assignedToColor || '#1E3A8A'}
            size={18}
          />
          <span className="truncate font-semibold">{task.assignedToName || '-'}</span>
        </div>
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

const edgeTypes = {
  signal: SignalEdge,
};

export const ProjectMindmap: React.FC<ProjectMindmapProps> = ({ projects: propProjects }) => {
  const { projects: storeProjects, tasks, users, statusColors, ensureTaskRangeLoaded } = useAppStore();
  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>(
    () => persistedProjectMindmap.orientation
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    () => persistedProjectMindmap.selectedProjectId
  );
  const [selectedTeam, setSelectedTeam] = useState<string>(
    () => persistedProjectMindmap.selectedTeam
  );
  const [selectedStatuses, setSelectedStatuses] = useState<number[]>(
    () => persistedProjectMindmap.selectedStatuses
  );
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [search, setSearch] = useState<string>(() => persistedProjectMindmap.search);
  const [filterToday, setFilterToday] = useState<boolean>(() => persistedProjectMindmap.filterToday);
  const [filterWeek, setFilterWeek] = useState<string>(() => persistedProjectMindmap.filterWeek);
  const [filterMonth, setFilterMonth] = useState<string>(() => persistedProjectMindmap.filterMonth);
  const [filterYear, setFilterYear] = useState<string>(() => persistedProjectMindmap.filterYear);
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const lastMiddleClickRef = useRef(0);

  const updateOrientation = (next: 'vertical' | 'horizontal') => {
    persistedProjectMindmap.orientation = next;
    setOrientation(next);
  };
  const updateSelectedProject = (next: string) => {
    persistedProjectMindmap.selectedProjectId = next;
    setSelectedProjectId(next);
  };
  const updateSelectedTeam = (next: string) => {
    persistedProjectMindmap.selectedTeam = next;
    setSelectedTeam(next);
  };
  const updateSelectedStatuses = (next: number[]) => {
    persistedProjectMindmap.selectedStatuses = next;
    setSelectedStatuses(next);
  };
  const updateSearch = (next: string) => {
    persistedProjectMindmap.search = next;
    setSearch(next);
  };
  const updateFilterToday = (next: boolean) => {
    persistedProjectMindmap.filterToday = next;
    setFilterToday(next);
  };
  const updateFilterWeek = (next: string) => {
    persistedProjectMindmap.filterWeek = next;
    setFilterWeek(next);
    ensureTaskRangeLoaded(next, filterMonth, filterYear).catch(() => {});
  };
  const updateFilterMonth = (next: string) => {
    persistedProjectMindmap.filterMonth = next;
    setFilterMonth(next);
    ensureTaskRangeLoaded(filterWeek, next, filterYear).catch(() => {});
  };
  const updateFilterYear = (next: string) => {
    persistedProjectMindmap.filterYear = next;
    setFilterYear(next);
    ensureTaskRangeLoaded(filterWeek, filterMonth, next).catch(() => {});
  };

  const teamOptions = useMemo(() => {
    const set = new Set<string>();
    users.forEach((u) => {
      if ((u.layout || '').toLowerCase() !== 'delete' && u.team?.trim()) {
        set.add(u.team.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [users]);

  const handleMiddleDoubleClick = (e: React.MouseEvent) => {
    if (e.button !== 1) return;
    e.preventDefault();
    const now = Date.now();
    if (now - lastMiddleClickRef.current < 420) {
      e.stopPropagation();
      lastMiddleClickRef.current = 0;
      requestAnimationFrame(() => {
        rfInstanceRef.current?.fitView({ padding: 0.12, duration: 280 });
      });
      return;
    }
    lastMiddleClickRef.current = now;
  };

  const userMap = useMemo(() => {
    const m = new Map<string, User>();
    users.forEach((u) => m.set(u.id, u));
    return m;
  }, [users]);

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

    // Apply exact same Task tab filter logic (status, today, week, month, year, search, project) + Team filter
    const matchedTasks = filterTasks(tasks, {
      searchTerm: '',
      selectedProjectId,
      selectedStatuses,
      canSeeAllTasks: true,
      seeDeleted: false,
      filterToday,
      filterWeek,
      filterMonth,
      filterYear,
    }).filter((t) => {
      if (selectedTeam !== 'all') {
        const assignee = t.assignedToId ? userMap.get(t.assignedToId) : undefined;
        if ((assignee?.team || '').trim().toLowerCase() !== selectedTeam.toLowerCase()) {
          return false;
        }
      }
      if (q) {
        const pName = (t.projectName || '').toLowerCase();
        const pKey = (t.projectKey || '').toLowerCase();
        const tName = (t.name || '').toLowerCase();
        const uName = (t.assignedToName || '').toLowerCase();
        if (!tName.includes(q) && !pName.includes(q) && !pKey.includes(q) && !uName.includes(q)) {
          return false;
        }
      }
      return true;
    });

    const activeTasks = matchedTasks;
    const projectIdsWithTasks = new Set(activeTasks.map((t) => t.projectId));
    const hasActiveFilters =
      selectedTeam !== 'all' ||
      selectedStatuses.length < 6 ||
      filterToday ||
      filterWeek.trim() !== '' ||
      q !== '';

    const filteredProjects = sourceProjects.filter((p) => {
      if (selectedProjectId !== 'all' && p.id !== selectedProjectId) return false;
      if (hasActiveFilters) {
        if (projectIdsWithTasks.has(p.id)) return true;
        if (q && (p.name.toLowerCase().includes(q) || (p.key || '').toLowerCase().includes(q)) && selectedTeam === 'all') {
          return true;
        }
        return false;
      }
      return true;
    });

    const outNodes: Node[] = [];
    const outEdges: Edge[] = [];

    const NODE_W = 264;
    const TASK_W = 264;
    const GAP_X = isVertical ? 286 : 310;
    const GAP_Y = isVertical ? 140 : 112;

    let cursorPrimary = 0;

    filteredProjects.forEach((proj) => {
      const projTasks = activeTasks.filter((t) => t.projectId === proj.id);
      const taskIdSet = new Set(projTasks.map((t) => t.id));
      const childrenMap = new Map<string, TaskItem[]>();
      const roots: TaskItem[] = [];

      const STATUS_SORT_ORDER: Record<number, number> = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 0: 5 };
      const compareByStatus = (a: TaskItem, b: TaskItem) => {
        const sa = STATUS_SORT_ORDER[normalizeTaskStatus(a.status)] ?? 99;
        const sb = STATUS_SORT_ORDER[normalizeTaskStatus(b.status)] ?? 99;
        if (sa !== sb) return sa - sb;
        return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
      };

      projTasks.forEach((t) => {
        if (t.parentId && taskIdSet.has(t.parentId)) {
          const arr = childrenMap.get(t.parentId) || [];
          arr.push(t);
          childrenMap.set(t.parentId, arr);
        } else {
          roots.push(t);
        }
      });

      roots.sort(compareByStatus);
      childrenMap.forEach((arr) => arr.sort(compareByStatus));

      const ndOpt = proj.options?.find((o) => o.optionType === 'new_design');
      const varOpt = proj.options?.find((o) => o.optionType === 'variation');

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
            assignerUser: task.assignedById ? userMap.get(task.assignedById) : undefined,
            assigneeUser: task.assignedToId ? userMap.get(task.assignedToId) : undefined,
            statusColor: stColor,
            optionBadge: optBadge,
            isVertical,
          },
          style: { width: TASK_W },
        });

        outEdges.push({
          id: `e-${parentNodeId}-${tNodeId}`,
          source: parentNodeId,
          target: tNodeId,
          type: 'signal',
          data: { isVertical, isActive: isInProgress },
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: stColor },
          style: { stroke: stColor },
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
  }, [sourceProjects, tasks, userMap, statusColors, orientation, selectedProjectId, selectedTeam, selectedStatuses, search, filterToday, filterWeek, filterMonth, filterYear]);

  return (
    <div
      onMouseDownCapture={handleMiddleDoubleClick}
      onAuxClickCapture={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      className="flex-1 w-full h-full relative bg-[#F8F9FA] dark:bg-[#1E1E1E]"
    >
      <ReactFlow
        key={orientation}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={(inst) => {
          rfInstanceRef.current = inst;
        }}
        defaultViewport={persistedProjectMindmap.viewport || undefined}
        fitView={!persistedProjectMindmap.viewport}
        onMoveEnd={(_ev, vp) => {
          persistedProjectMindmap.viewport = vp;
        }}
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
        <Panel position="top-left" className="flex items-center flex-wrap gap-1.5 bg-white/95 dark:bg-[#2A2A2A]/95 border border-[#D4D4D4] dark:border-[#555] rounded-[6px] p-1.5 shadow-sm text-[12px] max-w-[94vw]">
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => updateSearch(e.target.value)}
              placeholder="Search project / task..."
              className="h-[28px] w-[160px] pl-7 pr-2 rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#222] text-[11px] focus:outline-none"
            />
            <Search size={13} className="absolute left-2 top-2 text-gray-400 pointer-events-none" />
          </div>

          <select
            value={selectedProjectId}
            onChange={(e) => updateSelectedProject(e.target.value)}
            className="h-[28px] max-w-[190px] px-2 rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#222] text-[11px] focus:outline-none"
            title="Filter by Project"
          >
            <option value="all">All Projects ({sourceProjects.length})</option>
            {sourceProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key ? `${p.key} - ${p.name}` : p.name}
              </option>
            ))}
          </select>

          <select
            value={selectedTeam}
            onChange={(e) => updateSelectedTeam(e.target.value)}
            className="h-[28px] max-w-[140px] px-2 rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#222] text-[11px] focus:outline-none"
            title="Filter by Team"
          >
            <option value="all">All Teams</option>
            {teamOptions.map((tm) => (
              <option key={tm} value={tm}>
                {tm}
              </option>
            ))}
          </select>

          {/* Status Multi-Select Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsStatusOpen((v) => !v)}
              className="h-[28px] w-[118px] px-2 flex items-center justify-between rounded-[4px] border border-[#D4D4D4] dark:border-[#555] bg-white dark:bg-[#222] text-[11px]"
            >
              <span className="truncate">
                {selectedStatuses.length === 6 || selectedStatuses.length === 0
                  ? 'All Status'
                  : selectedStatuses.length === 1
                  ? MINDMAP_STATUS_OPTIONS.find((s) => s.id === selectedStatuses[0])?.name || 'Status'
                  : `Status (${selectedStatuses.length})`}
              </span>
              <ChevronDown size={13} className="text-gray-400 shrink-0 ml-1" />
            </button>
            {isStatusOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setIsStatusOpen(false)} />
                <div className="absolute left-0 mt-1 w-[150px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] py-1 z-40 shadow-md text-[11px]">
                  <label className="w-full px-2.5 py-1 hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-2 cursor-pointer border-b border-gray-100 dark:border-[#444]">
                    <input
                      type="checkbox"
                      checked={selectedStatuses.length === 6}
                      onChange={() =>
                        updateSelectedStatuses(selectedStatuses.length === 6 ? [] : [1, 2, 3, 4, 5, 0])
                      }
                      className="w-3.5 h-3.5"
                    />
                    <span className="font-semibold">All</span>
                  </label>
                  {MINDMAP_STATUS_OPTIONS.map((st) => (
                    <label
                      key={st.id}
                      className="w-full px-2.5 py-1 hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-2 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedStatuses.includes(st.id)}
                        onChange={() =>
                          updateSelectedStatuses(
                            selectedStatuses.includes(st.id)
                              ? selectedStatuses.filter((x) => x !== st.id)
                              : [...selectedStatuses, st.id]
                          )
                        }
                        className="w-3.5 h-3.5"
                      />
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                      <span>{st.name}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Time Filters (matching TaskFilterBar) */}
          <label className="flex items-center space-x-1 text-[11px] cursor-pointer px-1">
            <input
              type="checkbox"
              checked={filterToday}
              onChange={(e) => updateFilterToday(e.target.checked)}
              className="w-3.5 h-3.5 rounded"
            />
            <span>Today</span>
          </label>
          <ApexTextBox
            value={filterWeek}
            onChange={updateFilterWeek}
            hint="Week"
            align="center"
            className="w-[58px]"
          />
          <ApexTextBox
            value={filterMonth}
            onChange={updateFilterMonth}
            hint="Month"
            align="center"
            className="w-[58px]"
          />
          <ApexTextBox
            value={filterYear}
            onChange={updateFilterYear}
            hint="Year"
            align="center"
            className="w-[68px]"
          />

          <button
            type="button"
            onClick={() => updateOrientation(orientation === 'vertical' ? 'horizontal' : 'vertical')}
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
