import React, { useState } from 'react';
import {
  RotateCw,
  Search,
  ChevronDown,
  Table as TableIcon,
  LayoutGrid,
  Network,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { TASK_STATUS_META } from '@/utils/statusConstants';
import { isEngineerTeam } from '@/utils/permissionUtils';
import { ApexAvatar, ApexSegmentedToggle, ApexTextBox } from '@/components/ui/ApexControls';

interface TaskFilterBarProps {
  onOpenNewTask: () => void;
}

export const TaskFilterBar: React.FC<TaskFilterBarProps> = ({ onOpenNewTask }) => {
  const {
    searchTerm,
    setSearchTerm,
    selectedProjectId,
    setSelectedProjectId,
    selectedStatuses,
    setSelectedStatuses,
    isAssignedToMe,
    setIsAssignedToMe,
    filterToday,
    setFilterToday,
    filterWeek,
    setFilterWeek,
    filterMonth,
    setFilterMonth,
    filterYear,
    setFilterYear,
    viewMode,
    cycleViewMode,
    projects,
    initData,
    isLoadingData,
    can,
    currentUser,
  } = useAppStore();
  const canAssignTask = can('can_assign') || isEngineerTeam(currentUser.team);

  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');

  const statusOptions = [
    { id: 1, name: TASK_STATUS_META[1].name, color: TASK_STATUS_META[1].color },
    { id: 2, name: TASK_STATUS_META[2].name, color: TASK_STATUS_META[2].color },
    { id: 3, name: TASK_STATUS_META[3].name, color: TASK_STATUS_META[3].color },
    { id: 4, name: TASK_STATUS_META[4].name, color: TASK_STATUS_META[4].color },
    { id: 5, name: TASK_STATUS_META[5].name, color: TASK_STATUS_META[5].color },
    { id: 0, name: TASK_STATUS_META[0].name, color: TASK_STATUS_META[0].color },
  ];

  const assignableProjects = projects
    .filter((p) => (p.layout || '').toLowerCase() !== 'timesheet')
    .sort((a, b) => (a.key || '').localeCompare(b.key || ''));
  const filteredProjectsList = assignableProjects.filter((p) => {
    const q = projectSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q);
  });
  const currentProject = assignableProjects.find((p) => p.id === selectedProjectId);

  const toggleStatus = (id: number) => {
    if (selectedStatuses.includes(id)) {
      setSelectedStatuses(selectedStatuses.filter((s) => s !== id));
    } else {
      setSelectedStatuses([...selectedStatuses, id]);
    }
  };

  return (
    <div className="flex items-center justify-between px-3 py-2 bg-[#F3F3F3] dark:bg-[#3A3A3A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] select-none text-[12px] text-[#1F1F1F] dark:text-[#F3F3F3]">
      {/* Left Dock: Refresh + Search + Assign Toggle + Today + Week/Month/Year */}
      <div className="flex items-center space-x-2.5">
        {/* Refresh button */}
        <button
          onClick={() => initData()}
          className="apex-icon-btn"
          title="Refresh"
        >
          <RotateCw size={17} className={isLoadingData ? 'animate-spin' : ''} />
        </button>

        {/* Search TextBox */}
        <ApexTextBox
          value={searchTerm}
          onChange={setSearchTerm}
          hint="Search"
          isSearch
          className="w-[220px]"
        />

        {/* AssignedByMe / AssignedToMe Toggle (visible when CanAssign or Engineer team) */}
        {canAssignTask && (
          <ApexSegmentedToggle
            leftLabel="AssignedByMe"
            rightLabel="AssignedToMe"
            isRightActive={isAssignedToMe}
            onChange={setIsAssignedToMe}
          />
        )}

        {/* Today Checkbox */}
        <label className="flex items-center space-x-1.5 cursor-pointer ml-1">
          <input
            type="checkbox"
            checked={filterToday}
            onChange={(e) => setFilterToday(e.target.checked)}
            className="w-4 h-4 rounded border-[#EDEDED] dark:border-[#4E4E4E] text-[#1A1A1A] focus:ring-0 cursor-pointer"
          />
          <span className="text-[12px]">Today</span>
        </label>

        {/* Week Outline Input */}
        <ApexTextBox
          value={filterWeek}
          onChange={setFilterWeek}
          hint="Week"
          align="center"
          className="w-[72px]"
        />

        {/* Month Outline Input */}
        <ApexTextBox
          value={filterMonth}
          onChange={setFilterMonth}
          hint="Month"
          align="center"
          className="w-[72px]"
        />

        {/* Year Outline Input */}
        <ApexTextBox
          value={filterYear}
          onChange={setFilterYear}
          hint="Year"
          align="center"
          className="w-[80px]"
        />
      </div>

      {/* Right Dock: Status + Project + New Task + View Switcher */}
      <div className="flex items-center space-x-2.5">
        {/* Multi-Select Status Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setIsStatusDropdownOpen(!isStatusDropdownOpen);
              setIsProjectDropdownOpen(false);
            }}
            className="w-[140px] h-[30px] px-2.5 flex items-center justify-between bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#4E4E4E] rounded-[4px] hover:border-gray-500 dark:hover:border-[#7A7A7A] text-[12px] text-[#1F1F1F] dark:text-[#F3F3F3]"
          >
            <span className="truncate text-gray-700 dark:text-gray-200">
              {selectedStatuses.length === 6 || selectedStatuses.length === 0
                ? 'All Status'
                : selectedStatuses.length === 1
                ? statusOptions.find((s) => s.id === selectedStatuses[0])?.name || 'Status'
                : `Status (${selectedStatuses.length})`}
            </span>
            <ChevronDown size={14} className="text-gray-500 dark:text-gray-400 ml-1 shrink-0" />
          </button>

          {isStatusDropdownOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setIsStatusDropdownOpen(false)} />
              <div className="absolute right-0 mt-1 w-[160px] bg-white dark:bg-[#2A2A2A] border border-gray-300 dark:border-[#6A6A6A] text-[#1F1F1F] dark:text-[#F3F3F3] rounded-[4px] py-1 z-40 shadow-md">
                <label className="w-full px-3 py-1.5 text-left text-xs hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-2 cursor-pointer border-b border-gray-100 dark:border-[#444]">
                  <input
                    type="checkbox"
                    checked={selectedStatuses.length === 6}
                    onChange={() =>
                      setSelectedStatuses(selectedStatuses.length === 6 ? [] : [0, 1, 2, 3, 4, 5])
                    }
                    className="w-3.5 h-3.5 rounded border-gray-400 dark:border-[#6A6A6A]"
                  />
                  <span className="font-semibold">All</span>
                </label>
                {statusOptions.map((st) => (
                  <label
                    key={st.id}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedStatuses.includes(st.id)}
                      onChange={() => toggleStatus(st.id)}
                      className="w-3.5 h-3.5 rounded border-gray-400 dark:border-[#6A6A6A]"
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: st.color }}
                    />
                    <span>{st.name}</span>
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Project Dropdown with Search */}
        <div className="relative">
          <button
            onClick={() => {
              setIsProjectDropdownOpen(!isProjectDropdownOpen);
              setIsStatusDropdownOpen(false);
            }}
            className="w-[180px] h-[30px] px-2.5 flex items-center justify-between bg-white dark:bg-[#2A2A2A] border border-[#E5E5E5] dark:border-[#4E4E4E] rounded-[4px] hover:border-[#A8A8A8] text-[12px]"
          >
            <span className="truncate text-[#1F1F1F] dark:text-[#F3F3F3]">
              {selectedProjectId === 'all'
                ? 'Project'
                : currentProject
                ? `${currentProject.key} - ${currentProject.name}`
                : 'Project'}
            </span>
            <ChevronDown size={14} className="text-[#9A9A9A] ml-1 shrink-0" />
          </button>

          {isProjectDropdownOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setIsProjectDropdownOpen(false)} />
              <div className="absolute right-0 mt-1 w-[270px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-1 z-40">
                <div className="px-1 pb-1 border-b border-[#E5E5E5] dark:border-[#4E4E4E]">
                  <input
                    type="text"
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="Filter projects..."
                    className="w-full h-[28px] px-2 bg-white dark:bg-[#2A2A2A] border border-[#EDEDED] dark:border-[#1F1F1F] rounded-[4px] text-[11px] focus:outline-none"
                  />
                </div>
                <div className="max-h-60 overflow-y-auto pt-1">
                  <button
                    onClick={() => {
                      setSelectedProjectId('all');
                      setIsProjectDropdownOpen(false);
                    }}
                    className="w-full h-[30px] px-2 text-left text-xs rounded-[4px] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E]"
                  >
                    All Projects
                  </button>
                  {filteredProjectsList.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSelectedProjectId(p.id);
                        setIsProjectDropdownOpen(false);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] flex items-center space-x-2 truncate"
                    >
                      <ApexAvatar
                        src={p.image}
                        name={p.name}
                        initials={p.badge || p.key?.slice(0, 2)}
                        color={p.color || '#16A34A'}
                        size={30}
                      />
                      <span className="truncate">{p.key} - {p.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* New Task Button (visible when CanAssign or Engineer team) */}
        {canAssignTask && (
          <button
            onClick={onOpenNewTask}
            className="w-[100px] h-[30px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[12px] font-medium rounded-[4px] flex items-center justify-center transition-colors"
          >
            New Task
          </button>
        )}

        {/* View Mode Switcher */}
        <button
          onClick={cycleViewMode}
          className="apex-icon-btn"
          title={`Switch View (Currently: ${viewMode})`}
        >
          {viewMode === 'table' ? (
            <LayoutGrid size={18} />
          ) : viewMode === 'grid' ? (
            <Network size={18} />
          ) : (
            <TableIcon size={18} />
          )}
        </button>
      </div>
    </div>
  );
};
