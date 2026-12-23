import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  RotateCw,
  Search,
  Table as TableIcon,
  LayoutGrid,
  MoreVertical,
  X,
  Edit2,
  Trash2,
  Upload,
  ChevronDown,
  ChevronRight,
  Archive,
  RotateCcw,
  Network,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { projectService } from '@/services/projectService';
import { storageService, BUCKETS } from '@/services/storageService';
import { ProjectOption, ProjectStatus } from '@/types';
import { ProjectMindmap } from './ProjectMindmap';
import { ApexActionButton, ApexAvatar, ApexHoverTooltip, ApexProjectCard, ApexSelect, ApexTextBox, ApexUserCard } from '@/components/ui/ApexControls';

export const ProjectView: React.FC = () => {
  const {
    users,
    projects,
    tasks,
    currentUser,
    roles,
    userRoles,
    selectedRoleOverride,
    addProject,
    updateProject,
    updateProjectOption,
    archiveProject,
    restoreProject,
    deleteProject,
    purgeProject,
    initData,
    isLoadingData,
    projectViewMode,
    setProjectViewMode,
    can,
    isAdminApp,
    pushToast,
  } = useAppStore();

  const canSeeDeleted = can('see_deleted');
  const canPurge = can('can_purge');
  const canSeeProjectMap = can('project_map') || isAdminApp();
  const canArchiveRestore = useMemo(() => {
    if (isAdminApp() || can('can_setup')) return true;
    if (selectedRoleOverride) {
      const ov = roles.find((r) => r.id === selectedRoleOverride);
      return !!ov && /^admin(_app)?$/i.test(ov.name);
    }
    const assignedRoleIds = userRoles.filter((ur) => ur.user_id === currentUser.id).map((ur) => ur.role_id);
    const hasAdminRole = roles.some((r) => assignedRoleIds.includes(r.id) && /^admin(_app)?$/i.test(r.name));
    return hasAdminRole || /^admin(_app)?$/i.test(currentUser.role || '');
  }, [isAdminApp, can, selectedRoleOverride, roles, userRoles, currentUser.id, currentUser.role]);

  const [showArchived, setShowArchived] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Edit Option Modal state (for New Design / Variation child rows)
  const [editingOptionCtx, setEditingOptionCtx] = useState<{
    projectId: string;
    projectKey: string;
    option: ProjectOption;
  } | null>(null);
  const [optStatus, setOptStatus] = useState<'active' | 'deactivate'>('active');
  const [optBudget, setOptBudget] = useState('0');
  const [isSavingOption, setIsSavingOption] = useState(false);

  // Form states
  const [projName, setProjName] = useState('');
  const [projKey, setProjKey] = useState('');
  const [projNumber, setProjNumber] = useState('');
  const [revitVersion, setRevitVersion] = useState('');
  const [projStatus, setProjStatus] = useState<ProjectStatus>('active');
  const [projDesc, setProjDesc] = useState('');
  const [projImage, setProjImage] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const coverInputRef = useRef<HTMLInputElement>(null);
  const allMembersCheckRef = useRef<HTMLInputElement>(null);

  const revitVersionOptions = useMemo(() => {
    const set = new Set<string>(['2022', '2023', '2024', '2025', '2026']);
    projects.forEach((p) => {
      const v = (p.revitVersion || p.year || '').trim();
      if (v && v !== '-') set.add(v);
    });
    return Array.from(set)
      .sort((a, b) => a.localeCompare(b))
      .map((v) => ({ value: v, label: v }));
  }, [projects]);

  const archivedCount = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.layout !== 'timesheet' &&
          (canSeeDeleted || (p.layout || '').toLowerCase() !== 'delete') &&
          p.status === 'archive'
      ).length,
    [projects, canSeeDeleted]
  );

  const visibleProjects = useMemo(
    () =>
      projects
        .filter((p) => p.layout !== 'timesheet')
        .filter((p) => canSeeDeleted || (p.layout || '').toLowerCase() !== 'delete')
        .filter((p) => (showArchived ? p.status === 'archive' : p.status !== 'archive'))
        .filter((p) => {
          const q = searchTerm.trim().toLowerCase();
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) ||
            (p.key || '').toLowerCase().includes(q) ||
            (p.number || p.code || '').toLowerCase().includes(q) ||
            (p.revitVersion || p.year || '').toLowerCase().includes(q) ||
            (p.description || '').toLowerCase().includes(q)
          );
        }),
    [projects, searchTerm, canSeeDeleted, showArchived]
  );

  const getOptionDirectPlannedSum = (optionId: string) =>
    Math.round(
      tasks
        .filter((t) => !t.isDeleted && !t.parentId && t.optionId === optionId)
        .reduce((acc, t) => acc + (Number(t.hoursPlanned) || 0), 0) * 100
    ) / 100;

  const toggleExpandProject = (projId: string) => {
    setExpandedProjectIds((prev) => ({ ...prev, [projId]: !prev[projId] }));
  };

  const openEditOption = (projectId: string, projectKey: string, option: ProjectOption) => {
    setEditingOptionCtx({ projectId, projectKey, option });
    setOptStatus(option.status || 'active');
    setOptBudget(String(option.budgetHours ?? 0));
  };

  const handleSaveOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOptionCtx || isSavingOption) return;
    setIsSavingOption(true);
    try {
      let targetOptionId = editingOptionCtx.option.id;
      if (!targetOptionId) {
        const ensured = await projectService.ensureProjectOptions(editingOptionCtx.projectId);
        const found = ensured.find((o) => o.optionType === editingOptionCtx.option.optionType);
        if (!found) {
          pushToast('Migration Required', 'Table APEX_Project_Option is not yet created in Supabase.', 'error');
          return;
        }
        targetOptionId = found.id;
      }
      const parsedBudget = parseFloat(optBudget);
      await updateProjectOption(editingOptionCtx.projectId, targetOptionId, {
        status: optStatus,
        budgetHours:
          editingOptionCtx.option.optionType === 'new_design'
            ? isNaN(parsedBudget)
              ? 0
              : parsedBudget
            : undefined,
      });
      setEditingOptionCtx(null);
    } finally {
      setIsSavingOption(false);
    }
  };

  const groupedProjects = useMemo(() => {
    const groups: Record<string, typeof visibleProjects> = {};
    visibleProjects.forEach((p) => {
      const yr = p.revitVersion || p.year || '-';
      if (!groups[yr]) groups[yr] = [];
      groups[yr].push(p);
    });
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [visibleProjects]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return users.filter(
      (u) => (u.layout || '').toLowerCase() !== 'delete' && (!q || u.name.toLowerCase().includes(q) || (u.team || '').toLowerCase().includes(q))
    );
  }, [users, memberSearch]);

  const allFilteredMembersChecked =
    filteredMembers.length > 0 && filteredMembers.every((u) => selectedMembers.includes(u.id));
  const someFilteredMembersChecked =
    filteredMembers.some((u) => selectedMembers.includes(u.id)) && !allFilteredMembersChecked;

  useEffect(() => {
    if (allMembersCheckRef.current) {
      allMembersCheckRef.current.indeterminate = someFilteredMembersChecked;
    }
  }, [someFilteredMembersChecked]);

  const openNewProject = () => {
    setEditingProjectId(null);
    setProjName('');
    setProjKey('');
    setProjNumber('');
    setRevitVersion('');
    setProjStatus('active');
    setProjDesc('');
    setProjImage('');
    setSelectedMembers([]);
    setMemberSearch('');
    setIsModalOpen(true);
  };

  const openEditProject = (pjId: string) => {
    const found = projects.find((p) => p.id === pjId);
    if (!found) return;
    setEditingProjectId(found.id);
    setProjName(found.name);
    setProjKey(found.key || '');
    setProjNumber(found.number || found.code || '');
    setRevitVersion(found.revitVersion || found.year || '');
    setProjStatus(found.status || 'active');
    setProjDesc(found.description || '');
    setProjImage(found.image || '');
    setSelectedMembers(found.memberIds || []);
    setMemberSearch('');
    setIsModalOpen(true);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await storageService.uploadFile(BUCKETS.PROJECT, `projects/${editingProjectId || 'new'}/${Date.now()}_${file.name}`, file);
      setProjImage(url);
    } catch (err) {
      console.error('Upload project cover failed:', err);
    }
  };

  const handleSelectAllMembers = () => {
    const ids = filteredMembers.map((u) => u.id);
    const allSelected = ids.every((id) => selectedMembers.includes(id));
    if (allSelected) {
      setSelectedMembers((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedMembers((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projKey.trim() || isSaving) return;
    const upperKey = projKey.trim().toUpperCase();
    const dupKey = projects.some(
      (p) =>
        p.id !== editingProjectId &&
        p.layout !== 'timesheet' &&
        p.layout !== 'delete' &&
        (p.key || '').toUpperCase() === upperKey
    );
    const dupName = projects.some(
      (p) =>
        p.id !== editingProjectId &&
        p.layout !== 'timesheet' &&
        p.layout !== 'delete' &&
        p.name.trim().toLowerCase() === projName.trim().toLowerCase()
    );
    if (dupKey || dupName) {
      pushToast('Duplicate', dupKey ? 'Project key already exists.' : 'Project name already exists.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      if (editingProjectId) {
        await updateProject(
          editingProjectId,
          {
            name: projName.trim(),
            key: projKey.trim().toUpperCase(),
            number: projNumber.trim() || undefined,
            revitVersion,
            year: revitVersion,
            status: projStatus,
            description: projDesc.trim(),
            image: projImage || undefined,
            memberCount: selectedMembers.length,
            memberIds: selectedMembers,
          },
          selectedMembers
        );
      } else {
        await addProject(
          {
            name: projName.trim(),
            key: projKey.trim().toUpperCase(),
            number: projNumber.trim() || undefined,
            revitVersion,
            year: revitVersion,
            status: projStatus,
            color: '#16A34A',
            description: projDesc.trim(),
            image: projImage || undefined,
          },
          selectedMembers
        );
      }
      setIsModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  const deleteTarget = projects.find((p) => p.id === deleteTargetId);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-[#3A3A3A] select-none text-[#1F1F1F] dark:text-gray-100">
      <div className="flex items-center justify-between px-3 py-2 bg-[#F3F3F3] dark:bg-[#2A2A2A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[13px]">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => initData()}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} className={isLoadingData ? 'animate-spin' : ''} />
          </button>

          <div className="relative w-[260px] h-[30px]">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search"
              className="w-full h-full pl-7 pr-2 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px] placeholder-gray-400 focus:outline-none"
            />
            <Search size={14} className="absolute left-2 top-2 text-gray-500 pointer-events-none" />
          </div>

          {canArchiveRestore && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`h-[30px] px-3 rounded-[4px] border text-[12px] font-medium flex items-center space-x-1.5 transition-colors ${
                showArchived
                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] border-[var(--apex-theme-action-border)]'
                  : 'bg-white dark:bg-[#2A2A2A] border-[#D4D4D4] dark:border-[#6A6A6A] hover:bg-gray-100 dark:hover:bg-[#3A3A3A]'
              }`}
              title="View Archived Projects"
            >
              <Archive size={13} />
              <span>Archive ({archivedCount})</span>
            </button>
          )}
        </div>

        <div className="flex items-center space-x-2.5">
          {can('project_add') && (
            <button
              onClick={openNewProject}
              className="w-[100px] h-[30px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[12px] font-medium rounded-[4px] flex items-center justify-center transition-colors"
            >
              Add Project
            </button>
          )}
          <button
            onClick={() => {
              if (canSeeProjectMap) {
                setProjectViewMode(
                  projectViewMode === 'table' ? 'grid' : projectViewMode === 'grid' ? 'mindmap' : 'table'
                );
              } else {
                setProjectViewMode(projectViewMode === 'table' ? 'grid' : 'table');
              }
            }}
            className="apex-icon-btn"
            title={`Switch View (${projectViewMode})`}
          >
            {projectViewMode === 'table' ? (
              <LayoutGrid size={18} />
            ) : projectViewMode === 'grid' && canSeeProjectMap ? (
              <Network size={18} />
            ) : (
              <TableIcon size={18} />
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto flex flex-col">
        {projectViewMode === 'mindmap' && canSeeProjectMap ? (
          <ProjectMindmap projects={visibleProjects} />
        ) : projectViewMode === 'grid' ? (
          <div className="flex space-x-6 h-full p-4 overflow-x-auto bg-[#F3F3F3] dark:bg-[#3A3A3A]">
            {groupedProjects.map(([yr, list]) => (
              <div key={yr} className="w-[390px] shrink-0 flex flex-col max-h-full">
                <div className="pb-3 px-1 font-bold text-sm">
                  {yr} [ {list.length} ]
                </div>
                <div className="space-y-3 overflow-y-auto pr-1">
                  {list.map((p) => {
                    const pStatus = p.status || 'active';
                    const newDesignOpt: ProjectOption = p.options?.find((o) => o.optionType === 'new_design') || {
                      id: '',
                      projectId: p.id,
                      optionType: 'new_design',
                      status: 'active',
                      budgetHours: 0,
                      remainingHours: 0,
                    };
                    const variationOpt: ProjectOption = p.options?.find((o) => o.optionType === 'variation') || {
                      id: '',
                      projectId: p.id,
                      optionType: 'variation',
                      status: 'active',
                      budgetHours: 0,
                      remainingHours: 0,
                    };
                    const ndBudget = newDesignOpt.budgetHours ?? 0;
                    const ndUsed = newDesignOpt.id ? getOptionDirectPlannedSum(newDesignOpt.id) : 0;
                    const ndRemaining = Math.round((ndBudget - ndUsed) * 100) / 100;
                    const varBudget = variationOpt.id ? getOptionDirectPlannedSum(variationOpt.id) : 0;
                    const isDeleted = (p.layout || '').toLowerCase() === 'delete';
                    const showMenu = isDeleted ? canPurge : can('project_edit') || can('project_delete') || canArchiveRestore;

                    return (
                      <div
                        key={p.id}
                        className="w-[370px] bg-white dark:bg-[#2A2A2A] border border-[#E5E5E5] dark:border-[#4E4E4E] rounded-[4px] p-3 relative space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-3.5 min-w-0">
                            <ApexAvatar
                              src={p.image}
                              name={p.name}
                              initials={(p.key || p.name).slice(0, 2)}
                              color={p.color || '#16A34A'}
                              size={56}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center space-x-1.5">
                                <span className="font-semibold text-[13px] leading-tight truncate">
                                  {p.key ? `${p.key} - ${p.name}` : p.name}
                                </span>
                                <span
                                  className={`shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${
                                    pStatus === 'active'
                                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : pStatus === 'archive'
                                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                      : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                  }`}
                                >
                                  {pStatus === 'active' ? 'Active' : pStatus === 'archive' ? 'Archive' : 'Deactivate'}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#9A9A9A] mt-0.5 truncate">
                                {p.revitVersion || p.year || '-'} · {p.createdAt ? p.createdAt.slice(0, 10) : '-'}
                              </div>
                              <div className="text-[11px] text-[#9A9A9A] mt-0.5">
                                {p.key} {p.number ? `· #${p.number}` : ''} · {p.memberCount ?? p.memberIds?.length ?? 0} members
                              </div>
                            </div>
                          </div>
                          {showMenu && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(openMenuId === p.id ? null : p.id);
                              }}
                              className="p-1 text-gray-400 hover:text-black dark:hover:text-white shrink-0"
                            >
                              <MoreVertical size={16} />
                            </button>
                          )}
                        </div>

                        {/* Card Child Options: New Design & Variation */}
                        <div className="pt-2 border-t border-[#EDEDED] dark:border-[#444444] space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between px-2 py-1 rounded bg-[#F9FAFB] dark:bg-[#232323]">
                            <div className="flex items-center space-x-1.5 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  newDesignOpt.status === 'active' ? 'bg-emerald-500' : 'bg-gray-400'
                                }`}
                              />
                              <span className="font-medium text-blue-700 dark:text-blue-400">New Design</span>
                            </div>
                            <div className="flex items-center space-x-2 shrink-0">
                              <span className="text-gray-600 dark:text-gray-300">
                                Budget: <b>{ndBudget}h</b>
                              </span>
                              <span className={ndRemaining < 0 ? 'text-red-600 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                                Left: {ndRemaining}h
                              </span>
                              {can('project_edit') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditOption(p.id, p.key, newDesignOpt);
                                  }}
                                  className="p-1 rounded hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] text-gray-600 dark:text-gray-300"
                                  title="Edit New Design"
                                >
                                  <Edit2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between px-2 py-1 rounded bg-[#F9FAFB] dark:bg-[#232323]">
                            <div className="flex items-center space-x-1.5 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  variationOpt.status === 'active' ? 'bg-emerald-500' : 'bg-gray-400'
                                }`}
                              />
                              <span className="font-medium text-purple-700 dark:text-purple-400">Variation</span>
                            </div>
                            <div className="flex items-center space-x-2 shrink-0">
                              <span className="text-gray-600 dark:text-gray-300">
                                Total: <b>{varBudget}h</b>
                              </span>
                              {can('project_edit') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditOption(p.id, p.key, variationOpt);
                                  }}
                                  className="p-1 rounded hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] text-gray-600 dark:text-gray-300"
                                  title="Edit Variation"
                                >
                                  <Edit2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {openMenuId === p.id && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(null);
                              }}
                            />
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-4 top-10 z-30 w-40 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] py-1 text-xs shadow-md"
                            >
                              {!isDeleted && can('project_edit') && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    openEditProject(p.id);
                                  }}
                                  className="w-full px-3 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center space-x-1.5"
                                >
                                  <Edit2 size={12} />
                                  <span>Edit</span>
                                </button>
                              )}
                              {!isDeleted && canArchiveRestore && (
                                pStatus === 'archive' ? (
                                  <button
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      restoreProject(p.id);
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center space-x-1.5"
                                  >
                                    <RotateCcw size={12} />
                                    <span>Restore</span>
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      archiveProject(p.id);
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center space-x-1.5"
                                  >
                                    <Archive size={12} />
                                    <span>Archive</span>
                                  </button>
                                )
                              )}
                              {(isDeleted ? canPurge : can('project_delete')) && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setDeleteTargetId(p.id);
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center space-x-1.5"
                                >
                                  <Trash2 size={12} />
                                  <span>{isDeleted ? 'Delete Permanently' : 'Delete'}</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <table className="w-full text-left border-collapse border border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px]">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3] font-semibold h-[30px] bg-white dark:bg-[#2A2A2A]">
                <th className="pl-3 py-1.5 font-semibold">Name</th>
                <th className="px-3 py-1.5 font-semibold">Key</th>
                <th className="px-3 py-1.5 font-semibold">Status</th>
                <th className="px-3 py-1.5 font-semibold">Budget / Variation</th>
                <th className="px-3 py-1.5 font-semibold">Remaining</th>
                <th className="px-3 py-1.5 font-semibold">Members</th>
                <th className="px-3 py-1.5 font-semibold">Number</th>
                <th className="px-3 py-1.5 font-semibold">Revit</th>
                <th className="px-3 py-1.5 font-semibold">Created</th>
                <th className="px-4 py-1.5 w-12" />
              </tr>
            </thead>
            <tbody>
              {groupedProjects.map(([yr, list]) => (
                <React.Fragment key={yr}>
                  <tr className="bg-transparent border-b border-[#E5E5E5] dark:border-[#4E4E4E] h-[30px]">
                    <td colSpan={10} className="pl-2 py-1 font-semibold text-[16px] text-[#1F1F1F] dark:text-[#F3F3F3]">
                      {yr} [ {list.length} ]
                    </td>
                  </tr>
                  {list.map((p) => {
                    const isExpanded = Boolean(expandedProjectIds[p.id]);
                    const pStatus = p.status || 'active';
                    const newDesignOpt = p.options?.find((o) => o.optionType === 'new_design');
                    const variationOpt = p.options?.find((o) => o.optionType === 'variation');
                    const ndBudget = newDesignOpt?.budgetHours ?? 0;
                    const ndUsed = newDesignOpt ? getOptionDirectPlannedSum(newDesignOpt.id) : 0;
                    const ndRemaining = Math.round((ndBudget - ndUsed) * 100) / 100;
                    const varBudget = variationOpt ? getOptionDirectPlannedSum(variationOpt.id) : 0;

                    const renderStatusBadge = (st: string) => (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          st === 'active'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : st === 'archive'
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {st === 'active' ? 'Active' : st === 'archive' ? 'Archive' : 'Deactivate'}
                      </span>
                    );

                    return (
                      <React.Fragment key={p.id}>
                        <tr
                          onClick={() => toggleExpandProject(p.id)}
                          className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] bg-white dark:bg-[#2A2A2A] h-[40px] cursor-pointer hover:bg-gray-50 dark:hover:bg-[#323232]"
                        >
                          <td className="pl-3 py-1.5">
                            <div className="flex items-center space-x-1.5">
                              <span className="w-5 h-5 rounded flex items-center justify-center text-gray-500 shrink-0">
                                {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                              </span>
                              <ApexProjectCard
                                size="sm"
                                image={p.image}
                                name={p.name}
                                initials={(p.key || p.name).slice(0, 2)}
                                color={p.color || '#16A34A'}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-1.5 font-mono">{p.key}</td>
                          <td className="px-3 py-1.5">{renderStatusBadge(pStatus)}</td>
                          <td className="px-3 py-1.5 font-medium">
                            {ndBudget > 0 ? `${ndBudget} h` : '-'}
                          </td>
                          <td className={`px-3 py-1.5 font-medium ${ndRemaining < 0 ? 'text-red-600' : ''}`}>
                            {ndBudget > 0 ? `${ndRemaining} h` : '-'}
                          </td>
                          <td className="px-3 py-1.5">
                            {(() => {
                              const memberUsers = (p.memberIds || [])
                                .map((uid) => users.find((u) => u.id === uid))
                                .filter((u): u is NonNullable<typeof u> => Boolean(u) && (u!.layout || '').toLowerCase() !== 'delete');
                              return (
                                <ApexHoverTooltip
                                  enabled={memberUsers.length > 0}
                                  content={
                                    <div className="space-y-1">
                                      {memberUsers.map((u) => (
                                        <div key={u.id} className="flex items-center space-x-2 py-0.5 text-[12px]">
                                          <ApexAvatar
                                            src={u.avatar}
                                            name={u.name}
                                            initials={u.initials}
                                            color={u.color}
                                            size={30}
                                          />
                                          <span className="truncate">{u.name}</span>
                                        </div>
                                      ))}
                                    </div>
                                  }
                                >
                                  <span>{p.memberCount ?? p.memberIds?.length ?? 0}</span>
                                </ApexHoverTooltip>
                              );
                            })()}
                          </td>
                          <td className="px-3 py-1.5">{p.number || p.code || '-'}</td>
                          <td className="px-3 py-1.5">{p.revitVersion || p.year || '-'}</td>
                          <td className="px-3 py-1.5">{p.createdAt ? p.createdAt.slice(0, 10) : '-'}</td>
                          <td className="px-4 py-1.5 relative">
                            {(() => {
                              const isDeleted = (p.layout || '').toLowerCase() === 'delete';
                              const showMenu = isDeleted ? canPurge : can('project_edit') || can('project_delete');
                              return showMenu ? (
                                <>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId(openMenuId === p.id ? null : p.id);
                                    }}
                                    className="text-gray-500 hover:text-black dark:hover:text-white"
                                  >
                                    <MoreVertical size={16} />
                                  </button>
                                  {openMenuId === p.id && (
                                    <>
                                      <div
                                        className="fixed inset-0 z-20"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMenuId(null);
                                        }}
                                      />
                                      <div
                                        onClick={(e) => e.stopPropagation()}
                                        className="absolute right-6 top-8 z-30 w-40 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] py-1 text-xs shadow-md"
                                      >
                                        {!isDeleted && can('project_edit') && (
                                          <button
                                            onClick={() => {
                                              setOpenMenuId(null);
                                              openEditProject(p.id);
                                            }}
                                            className="w-full px-3 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center space-x-1.5"
                                          >
                                            <Edit2 size={12} />
                                            <span>Edit</span>
                                          </button>
                                        )}
                                        {!isDeleted && canArchiveRestore && (
                                          pStatus === 'archive' ? (
                                            <button
                                              onClick={() => {
                                                setOpenMenuId(null);
                                                restoreProject(p.id);
                                              }}
                                              className="w-full px-3 py-1.5 text-left text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center space-x-1.5"
                                            >
                                              <RotateCcw size={12} />
                                              <span>Restore</span>
                                            </button>
                                          ) : (
                                            <button
                                              onClick={() => {
                                                setOpenMenuId(null);
                                                archiveProject(p.id);
                                              }}
                                              className="w-full px-3 py-1.5 text-left text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center space-x-1.5"
                                            >
                                              <Archive size={12} />
                                              <span>Archive</span>
                                            </button>
                                          )
                                        )}
                                        {(isDeleted ? canPurge : can('project_delete')) && (
                                          <button
                                            onClick={() => {
                                              setOpenMenuId(null);
                                              setDeleteTargetId(p.id);
                                            }}
                                            className="w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center space-x-1.5"
                                          >
                                            <Trash2 size={12} />
                                            <span>{isDeleted ? 'Delete Permanently' : 'Delete'}</span>
                                          </button>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </>
                              ) : null;
                            })()}
                          </td>
                        </tr>

                        {/* 2 Expandable Child Option Rows: New Design & Variation */}
                        {isExpanded && (() => {
                          const ndOptionObj: ProjectOption = newDesignOpt || {
                            id: '',
                            projectId: p.id,
                            optionType: 'new_design',
                            status: 'active',
                            budgetHours: 0,
                            remainingHours: 0,
                          };
                          const varOptionObj: ProjectOption = variationOpt || {
                            id: '',
                            projectId: p.id,
                            optionType: 'variation',
                            status: 'active',
                            budgetHours: 0,
                            remainingHours: 0,
                          };
                          return (
                            <>
                              <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] bg-[#F9FAFB] dark:bg-[#232323] h-[36px]">
                                <td className="pl-3 py-1 text-[12px] font-medium text-blue-700 dark:text-blue-400">
                                  <div className="flex items-center space-x-1.5">
                                    <span className="w-5 h-5 shrink-0" />
                                    <span className="w-[30px] h-[22px] rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                                      ND
                                    </span>
                                    <span className="pl-0.5 truncate">{p.key} - New Design</span>
                                  </div>
                                </td>
                                <td className="px-3 py-1 text-[11px] text-[#9A9A9A]">New Design</td>
                                <td className="px-3 py-1">{renderStatusBadge(ndOptionObj.status || 'active')}</td>
                                <td className="px-3 py-1 font-semibold">{ndBudget} h</td>
                                <td className={`px-3 py-1 font-semibold ${ndRemaining < 0 ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                  {ndRemaining} h
                                </td>
                                <td colSpan={4} className="px-3 py-1 text-[11px] text-[#9A9A9A]">
                                  Used by top-level tasks: {ndUsed} h
                                </td>
                                <td className="px-4 py-1">
                                  {can('project_edit') && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEditOption(p.id, p.key, ndOptionObj);
                                      }}
                                      className="p-1 rounded hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] text-gray-600 dark:text-gray-300"
                                      title="Edit New Design"
                                    >
                                      <Edit2 size={14} />
                                    </button>
                                  )}
                                </td>
                              </tr>
                              <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] bg-[#F9FAFB] dark:bg-[#232323] h-[36px]">
                                <td className="pl-3 py-1 text-[12px] font-medium text-purple-700 dark:text-purple-400">
                                  <div className="flex items-center space-x-1.5">
                                    <span className="w-5 h-5 shrink-0" />
                                    <span className="w-[30px] h-[22px] rounded bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                                      VA
                                    </span>
                                    <span className="pl-0.5 truncate">{p.key} - Variation</span>
                                  </div>
                                </td>
                                <td className="px-3 py-1 text-[11px] text-[#9A9A9A]">Variation</td>
                                <td className="px-3 py-1">{renderStatusBadge(varOptionObj.status || 'active')}</td>
                                <td className="px-3 py-1 font-semibold">{varBudget} h</td>
                                <td className="px-3 py-1 text-[#9A9A9A]">-</td>
                                <td colSpan={4} className="px-3 py-1 text-[11px] text-[#9A9A9A]">
                                  Auto-summed from top-level tasks
                                </td>
                                <td className="px-4 py-1">
                                  {can('project_edit') && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEditOption(p.id, p.key, varOptionObj);
                                      }}
                                      className="p-1 rounded hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] text-gray-600 dark:text-gray-300"
                                      title="Edit Variation"
                                    >
                                      <Edit2 size={14} />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            </>
                          );
                        })()}
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Project Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
          <div className="bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-6 w-[804px] max-w-[95vw] max-h-[92vh] overflow-y-auto relative">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => { if (!isSaving) setIsModalOpen(false); }}
              className="absolute top-3 right-3 text-gray-500 hover:text-black dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <X size={18} />
            </button>
            <form onSubmit={handleSubmit} className="grid grid-cols-[380px,360px] gap-4 items-stretch">
              <div className="flex flex-col space-y-3">
                <h2 className="font-semibold text-[16px] text-[#1F1F1F] dark:text-[#F3F3F3] mb-1">
                  {editingProjectId ? 'Edit Project' : 'Add Project'}
                </h2>

                <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
                <ApexProjectCard
                  size="lg"
                  image={projImage}
                  name={projName.trim() || '-'}
                  projectKey={projKey.trim().toUpperCase() || undefined}
                  color="#16A34A"
                  revitVersion={revitVersion.trim() || '-'}
                  createdAt={
                    (editingProjectId
                      ? projects.find((p) => p.id === editingProjectId)?.createdAt
                      : new Date().toISOString()) || undefined
                  }
                  onAvatarClick={() => coverInputRef.current?.click()}
                  avatarOverlay={
                    <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Upload size={11} />
                    </span>
                  }
                />

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Name</label>
                  <ApexTextBox
                    value={projName}
                    onChange={setProjName}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Key</label>
                  <ApexTextBox
                    value={projKey}
                    onChange={(v) => setProjKey(v.toUpperCase())}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Project Number</label>
                  <ApexTextBox
                    value={projNumber}
                    onChange={setProjNumber}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Revit Version</label>
                  <ApexSelect
                    value={revitVersion}
                    onChange={setRevitVersion}
                    editable
                    options={revitVersionOptions}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Status</label>
                  <ApexSelect
                    value={projStatus === 'archive' ? 'active' : projStatus}
                    onChange={(v) => setProjStatus(v as ProjectStatus)}
                    options={[
                      { value: 'active', label: 'Active' },
                      { value: 'deactivate', label: 'Deactivate' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={projDesc}
                    onChange={(e) => setProjDesc(e.target.value)}
                    className="w-full p-2 border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] rounded-[4px] text-[12px] focus:outline-none focus:border-[var(--apex-control-hover-border)]"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-1">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => { if (!isSaving) setIsModalOpen(false); }}
                    className="px-4 h-[30px] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] text-[12px] hover:bg-[#EAEAEA] dark:hover:bg-[#3A3A3A] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Cancel
                  </button>
                  <ApexActionButton
                    type="submit"
                    loading={isSaving}
                    disabled={!projName.trim() || !projKey.trim()}
                    className="px-5 h-[30px] text-[12px]"
                  >
                    Save
                  </ApexActionButton>
                </div>
              </div>

              <div className="flex flex-col h-full min-h-0">
                <label className="flex items-center space-x-2 mb-2 cursor-pointer">
                  <input
                    ref={allMembersCheckRef}
                    type="checkbox"
                    checked={allFilteredMembersChecked}
                    onChange={handleSelectAllMembers}
                    className="w-4 h-4 rounded border-gray-400 cursor-pointer"
                  />
                  <span className="text-[11px] font-medium text-[#9A9A9A]">Members</span>
                </label>
                <div className="mb-2">
                  <ApexTextBox
                    value={memberSearch}
                    onChange={setMemberSearch}
                    isSearch
                    hint="Search"
                    className="w-full"
                  />
                </div>
                <div className="flex-1 overflow-y-auto max-h-[450px] space-y-2">
                  {Array.from(
                    filteredMembers.reduce((m, u) => {
                      const t = (u.team || '-').trim() || '-';
                      const arr = m.get(t) || [];
                      arr.push(u);
                      m.set(t, arr);
                      return m;
                    }, new Map<string, typeof filteredMembers>())
                  )
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([teamName, teamUsers]) => {
                      const allTeamChecked = teamUsers.every((u) => selectedMembers.includes(u.id));
                      const someTeamChecked = teamUsers.some((u) => selectedMembers.includes(u.id)) && !allTeamChecked;
                      return (
                        <div key={teamName} className="space-y-1">
                          <label className="flex items-center space-x-2.5 text-[12px] font-semibold text-[#1F1F1F] dark:text-[#F3F3F3] mt-2 mb-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allTeamChecked}
                              ref={(el) => {
                                if (el) el.indeterminate = someTeamChecked;
                              }}
                              onChange={(e) => {
                                const ids = teamUsers.map((u) => u.id);
                                setSelectedMembers((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, ...ids]))
                                    : prev.filter((id) => !ids.includes(id))
                                );
                              }}
                              className="w-4 h-4 shrink-0"
                            />
                            <span>{teamName}</span>
                          </label>
                          <div className="ml-[22px] space-y-1">
                            {teamUsers.map((u) => (
                              <label key={u.id} className="flex items-center space-x-2.5 text-[12px] py-0.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedMembers.includes(u.id)}
                                  onChange={(e) =>
                                    setSelectedMembers((prev) =>
                                      e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                                    )
                                  }
                                  className="w-4 h-4 shrink-0"
                                />
                                <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={30} />
                                <span className="truncate">{u.name}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Project Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-5 w-[380px] space-y-3">
            <h3 className="font-semibold text-[16px]">
              {(deleteTarget.layout || '').toLowerCase() === 'delete' ? 'Delete Permanently' : 'Delete Project'}
            </h3>
            <p className="text-[12px] text-gray-600 dark:text-gray-300">
              {(deleteTarget.layout || '').toLowerCase() === 'delete'
                ? 'Permanently delete this project?'
                : 'Remove this project?'}
            </p>
            <div className="flex items-center space-x-2.5 py-1">
              <ApexAvatar
                src={deleteTarget.image}
                name={deleteTarget.name}
                initials={(deleteTarget.key || deleteTarget.name).slice(0, 2)}
                color={deleteTarget.color || '#16A34A'}
                size={30}
              />
              <span className="text-[12px] font-medium truncate">
                {deleteTarget.key ? `${deleteTarget.key} - ${deleteTarget.name}` : deleteTarget.name}
              </span>
            </div>
            <div className="flex justify-end space-x-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => { if (!isDeleting) setDeleteTargetId(null); }}
                className="px-3 h-[30px] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              {(deleteTarget.layout || '').toLowerCase() !== 'delete' && (
                <ApexActionButton
                  type="button"
                  variant="danger"
                  loading={isDeleting}
                  onClick={async () => {
                    if (isDeleting) return;
                    setIsDeleting(true);
                    try {
                      await deleteProject(deleteTarget.id);
                      setDeleteTargetId(null);
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  className="px-3 h-[30px] text-[12px]"
                >
                  Delete
                </ApexActionButton>
              )}
              {(deleteTarget.layout || '').toLowerCase() === 'delete' && canPurge && (
                <ApexActionButton
                  type="button"
                  variant="danger"
                  loading={isDeleting}
                  onClick={async () => {
                    if (isDeleting) return;
                    setIsDeleting(true);
                    try {
                      await purgeProject(deleteTarget.id);
                      setDeleteTargetId(null);
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  className="px-3 h-[30px] text-[12px]"
                >
                  Delete Permanently
                </ApexActionButton>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Project Option Modal (New Design / Variation) */}
      {editingOptionCtx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
          <form
            onSubmit={handleSaveOption}
            className="bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-5 w-[360px] space-y-3.5 text-[#1F1F1F] dark:text-[#F3F3F3]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold">
                {editingOptionCtx.projectKey} —{' '}
                {editingOptionCtx.option.optionType === 'new_design' ? 'New Design' : 'Variation'}
              </h3>
              <button
                type="button"
                disabled={isSavingOption}
                onClick={() => { if (!isSavingOption) setEditingOptionCtx(null); }}
                className="text-gray-500 hover:text-black dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Status</label>
              <ApexSelect
                value={optStatus}
                onChange={(v) => setOptStatus(v as 'active' | 'deactivate')}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'deactivate', label: 'Deactivate' },
                ]}
              />
            </div>

            {editingOptionCtx.option.optionType === 'new_design' ? (
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">
                  Budget Hours (New Design)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={optBudget}
                  onChange={(e) => setOptBudget(e.target.value)}
                  className="w-full h-[30px] px-2.5 border border-[#D4D4D4] dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A] rounded-[4px] text-[12px] focus:outline-none"
                />
                <div className="text-[11px] text-[#9A9A9A] mt-1">
                  Used by direct top-level tasks: {getOptionDirectPlannedSum(editingOptionCtx.option.id)} h ·
                  Remaining:{' '}
                  <span className="font-semibold text-[var(--apex-base-fg)]">
                    {Math.round(((parseFloat(optBudget) || 0) - getOptionDirectPlannedSum(editingOptionCtx.option.id)) * 100) / 100} h
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-[#9A9A9A] bg-gray-50 dark:bg-[#232323] p-2.5 rounded border border-[#E5E5E5] dark:border-[#4E4E4E]">
                Variation budget is auto-accumulated from direct top-level tasks:{' '}
                <span className="font-semibold text-[var(--apex-base-fg)]">
                  {getOptionDirectPlannedSum(editingOptionCtx.option.id)} h
                </span>
              </div>
            )}

            <div className="flex justify-end space-x-2 pt-1">
              <button
                type="button"
                disabled={isSavingOption}
                onClick={() => { if (!isSavingOption) setEditingOptionCtx(null); }}
                className="px-4 h-[30px] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] text-[12px] hover:bg-[#EAEAEA] dark:hover:bg-[#3A3A3A] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <ApexActionButton
                type="submit"
                loading={isSavingOption}
                className="px-5 h-[30px] text-[12px]"
              >
                Save
              </ApexActionButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
