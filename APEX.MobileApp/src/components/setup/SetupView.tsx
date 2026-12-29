import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Trash2, ChevronDown, X, Plus, Users, Shield } from 'lucide-react';
import { setupService, SetupTeam } from '@/services/setupService';
import { timesheetService, TimeSheetTypeOption, sortTimeSheetTypes } from '@/services/timesheetService';
import { rdService, RdOption, RdOptionKind } from '@/services/rdService';
import { getSupabase } from '@/services/supabase';
import { useAppStore } from '@/store/useAppStore';
import { RoleGrant, PermissionFlag } from '@/utils/permissionUtils';
import { ApexAvatar, ApexSelect, ApexTextBox } from '@/components/ui/ApexControls';

const PERMISSION_FLAGS: { key: PermissionFlag; label: string }[] = [
  { key: 'see_all', label: 'See all' },
  { key: 'see_tasks', label: 'See tasks' },
  { key: 'interact', label: 'Interact' },
  { key: 'can_assign', label: 'Can assign' },
  { key: 'can_be_borrowed', label: 'Can be borrowed' },
  { key: 'can_approve_borrow', label: 'Approve borrow' },
  { key: 'can_write', label: 'Can write' },
  { key: 'can_delete', label: 'Can delete' },
  { key: 'can_edit_task_20m', label: 'Edit task (≤20m)' },
  { key: 'can_setup', label: 'Can setup' },
  { key: 'see_deleted', label: 'See deleted' },
  { key: 'can_purge', label: 'Can purge' },
  { key: 'can_manage_admins', label: 'Manage admins' },
  { key: 'can_approve', label: 'Can approve' },
  { key: 'can_cc', label: 'Can CC' },
  { key: 'show_approved', label: 'Show approved' },
  { key: 'show_quota', label: 'Show quota' },
  { key: 'leave_view_all', label: 'View all leaves' },
  { key: 'project_add', label: 'Project add' },
  { key: 'project_edit', label: 'Project edit' },
  { key: 'project_delete', label: 'Project delete' },
  { key: 'project_archive', label: 'Project archive/restore' },
  { key: 'project_map', label: 'Project map' },
  { key: 'timesheet_edit_type', label: 'Edit TimeSheet type' },
  { key: 'timesheet_view_all', label: 'View all timesheets' },
  { key: 'timesheet_export', label: 'Export Excel' },
  { key: 'notify_task_edit', label: 'Receive task edit notify' },
  { key: 'can_view_points', label: 'View Points tab' },
  { key: 'user_add', label: 'User add' },
  { key: 'user_edit', label: 'User edit' },
  { key: 'user_delete', label: 'User delete' },
];

export const SetupView: React.FC = () => {
  const {
    appSettings,
    roles: storeRoles,
    statusColors: storeStatusColors,
    projects,
    users,
    userRoles,
    addProject,
    updateProject,
    purgeProject,
    isAdminApp,
    initData,
    pushToast,
  } = useAppStore();

  const adminApp = isAdminApp();
  const availableTabs: ('Default' | 'Team' | 'Role' | 'TimeSheet' | 'R&D' | 'Status')[] = adminApp
    ? ['Default', 'Team', 'Role', 'TimeSheet', 'R&D', 'Status']
    : ['Default', 'Team', 'Role'];

  const [activeSetupTab, setActiveSetupTab] = useState<'Default' | 'Team' | 'Role' | 'TimeSheet' | 'R&D' | 'Status'>('Default');

  // R&D tab options (Target App, Type/Category, Priority)
  const [rdOptions, setRdOptions] = useState<RdOption[]>([]);
  const [newRdApp, setNewRdApp] = useState('');
  const [newRdType, setNewRdType] = useState('');
  const [newRdTypeColor, setNewRdTypeColor] = useState('#2563EB');
  const [newRdPriority, setNewRdPriority] = useState('');
  const [newRdPriorityColor, setNewRdPriorityColor] = useState('#D97706');

  useEffect(() => {
    rdService
      .fetchOptions()
      .then((opts) => setRdOptions(opts))
      .catch(() => {});
  }, []);

  const handleAddRdOption = async (kind: RdOptionKind, rawLabel: string, color?: string) => {
    const label = rawLabel.trim();
    if (!label) return;
    const value = kind === 'target_app' ? label : label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || label.toLowerCase();
    const existing = rdOptions.filter((o) => o.kind === kind);
    if (existing.some((o) => o.value.toLowerCase() === value.toLowerCase() || o.label.toLowerCase() === label.toLowerCase())) {
      pushToast('Duplicate', `"${label}" already exists.`, 'error');
      return;
    }
    try {
      const created = await rdService.upsertOption({
        kind,
        value,
        label,
        color: kind === 'target_app' ? undefined : color,
        sortOrder: existing.reduce((m, o) => Math.max(m, o.sortOrder), 0) + 1,
      });
      setRdOptions((prev) => [...prev, created]);
      if (kind === 'target_app') setNewRdApp('');
      if (kind === 'category') setNewRdType('');
      if (kind === 'priority') setNewRdPriority('');
      pushToast('Added', `Added "${created.label}".`, 'success');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not add option.', 'error');
    }
  };

  const handleUpdateRdOption = async (opt: RdOption, patch: Partial<Pick<RdOption, 'label' | 'color'>>) => {
    const updated: RdOption = { ...opt, ...patch };
    setRdOptions((prev) => prev.map((o) => (o.id === opt.id ? updated : o)));
    try {
      await rdService.upsertOption(updated);
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not update option.', 'error');
    }
  };

  const handleDeleteRdOption = async (opt: RdOption) => {
    setRdOptions((prev) => prev.filter((o) => o.id !== opt.id));
    try {
      await rdService.deleteOption(opt.id);
      pushToast('Deleted', `Removed "${opt.label}".`, 'info');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not delete option.', 'error');
    }
  };

  // Default tab
  const [mailChecked, setMailChecked] = useState(appSettings.mail);
  const [nasChecked, setNasChecked] = useState(appSettings.nas);
  const [editTsTypeChecked, setEditTsTypeChecked] = useState(Boolean(appSettings.edit_timesheet_type));
  const [emailDomain, setEmailDomain] = useState(appSettings.email_domain);

  // Team tab
  const [teams, setTeams] = useState<SetupTeam[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [teamName, setTeamName] = useState('');
  const [nasPath, setNasPath] = useState('X:\\');
  const [newTeamInput, setNewTeamInput] = useState('');
  const [taskTypesText, setTaskTypesText] = useState('');
  const [isDeleteTeamOpen, setIsDeleteTeamOpen] = useState(false);

  // Role tab
  const [rolesList, setRolesList] = useState<RoleGrant[]>(storeRoles);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(storeRoles[0]?.id || '');
  const [editRoleName, setEditRoleName] = useState<string>('');
  const [newRoleName, setNewRoleName] = useState('');
  const [roleViewMode, setRoleViewMode] = useState<'roles' | 'by_user'>('roles');
  const [roleUserPickId, setRoleUserPickId] = useState<string>('');
  const [byUserSearch, setByUserSearch] = useState<string>('');
  const [byUserRoleFilter, setByUserRoleFilter] = useState<string>('all');
  const [savingRoleUserKey, setSavingRoleUserKey] = useState<string | null>(null);

  // TimeSheet tab (staged Types draft: Add/Edit/Delete only persisted on Save)
  const [tsTypes, setTsTypes] = useState<TimeSheetTypeOption[]>([]);
  const [tsTypesDraft, setTsTypesDraft] = useState<TimeSheetTypeOption[]>([]);
  const [tsTypesDeletedIds, setTsTypesDeletedIds] = useState<string[]>([]);
  const [tsTypesDirty, setTsTypesDirty] = useState(false);
  const [isSavingTsTypes, setIsSavingTsTypes] = useState(false);
  const [newTsTypeInput, setNewTsTypeInput] = useState('');
  const [newTsProjectName, setNewTsProjectName] = useState('');
  const [tsProjectDrafts, setTsProjectDrafts] = useState<Record<string, string>>({});

  // Status tab
  const [taskStatusColors, setTaskStatusColors] = useState([
    { code: '0', name: 'Complete', color: '#15803D', order: 0 },
    { code: '1', name: 'New', color: '#22C55E', order: 1 },
    { code: '2', name: 'Start', color: '#7E22CE', order: 2 },
    { code: '3', name: 'Checked', color: '#C2410C', order: 3 },
    { code: '4', name: 'ReChecked', color: '#1D4ED8', order: 4 },
    { code: '5', name: 'Hold', color: '#DC2626', order: 5 },
  ]);
  const [userStatusColors, setUserStatusColors] = useState([
    { code: 'Free', name: 'Free', color: '#2E7D32', order: 0 },
    { code: 'Busy', name: 'Busy', color: '#C62828', order: 1 },
    { code: 'Leave', name: 'Leave', color: '#FB8C00', order: 2 },
    { code: 'Offline', name: 'Offline', color: '#607D8B', order: 3 },
    { code: 'Delete', name: 'Delete', color: '#616161', order: 4 },
  ]);

  const colorInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const timesheetProjects = useMemo(() => projects.filter((p) => p.layout === 'timesheet'), [projects]);

  useEffect(() => {
    const next: Record<string, string> = {};
    timesheetProjects.forEach((p) => {
      next[p.id] = p.name;
    });
    setTsProjectDrafts(next);
  }, [timesheetProjects]);

  useEffect(() => {
    setMailChecked(appSettings.mail);
    setNasChecked(appSettings.nas);
    setEditTsTypeChecked(Boolean(appSettings.edit_timesheet_type));
    setEmailDomain(appSettings.email_domain);
  }, [appSettings]);

  useEffect(() => {
    if (storeRoles.length > 0) {
      setRolesList(storeRoles);
      if (!selectedRoleId || !storeRoles.some((r) => r.id === selectedRoleId)) {
        setSelectedRoleId(storeRoles[0].id);
      }
    }
  }, [storeRoles, selectedRoleId]);

  useEffect(() => {
    if (storeStatusColors.length > 0) {
      setTaskStatusColors((prev) =>
        prev.map((item) => {
          const found = storeStatusColors.find(
            (c) => (c.category === 'task' && c.code === item.code) || c.status.toLowerCase() === item.name.toLowerCase()
          );
          return found ? { ...item, color: found.hex } : item;
        })
      );
      setUserStatusColors((prev) =>
        prev.map((item) => {
          const found = storeStatusColors.find(
            (c) => (c.category === 'user' && c.code === item.code) || c.status.toLowerCase() === item.name.toLowerCase()
          );
          return found ? { ...item, color: found.hex } : item;
        })
      );
    }
  }, [storeStatusColors]);

  const loadTeams = async () => {
    const data = await setupService.fetchTeams();
    setTeams(data);
    if (data.length > 0 && !selectedTeamId) {
      setSelectedTeamId(data[0].id || '');
      setTeamName(data[0].name);
      setNasPath(data[0].nasPath || 'X:\\');
      setTaskTypesText((data[0].taskTypes || []).join('\n'));
    }
  };

  useEffect(() => {
    if (!tsTypesDirty) {
      setTsTypesDraft(sortTimeSheetTypes(tsTypes));
      setTsTypesDeletedIds([]);
    }
  }, [tsTypes, tsTypesDirty]);

  const [openTsTypeTeamsId, setOpenTsTypeTeamsId] = useState<string | null>(null);

  const allTeamNames = useMemo(() => {
    const set = new Set<string>();
    teams.forEach((tm) => {
      if (tm.name?.trim()) set.add(tm.name.trim());
    });
    users.forEach((u) => {
      if ((u.layout || '').toLowerCase() !== 'delete' && u.team?.trim()) {
        set.add(u.team.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [teams, users]);

  const handleAddDraftTsType = () => {
    const val = newTsTypeInput.trim();
    if (!val) return;
    if (tsTypesDraft.some((t) => t.type.trim().toLowerCase() === val.toLowerCase())) {
      pushToast('Duplicate', `Type "${val}" already exists.`, 'info');
      return;
    }
    setTsTypesDraft((prev) =>
      sortTimeSheetTypes([
        ...prev,
        { id: `tmp-${crypto.randomUUID()}`, type: val, teams: [], showInTask: !/leave|holiday/i.test(val) },
      ])
    );
    setNewTsTypeInput('');
    setTsTypesDirty(true);
  };

  const handleToggleTsTypeTeam = (typeId: string, teamName: string) => {
    setTsTypesDraft((prev) =>
      prev.map((x) => {
        if (x.id !== typeId) return x;
        const cur = x.teams || [];
        const exists = cur.some((tm) => tm.toLowerCase() === teamName.toLowerCase());
        const next = exists
          ? cur.filter((tm) => tm.toLowerCase() !== teamName.toLowerCase())
          : [...cur, teamName];
        return { ...x, teams: next };
      })
    );
    setTsTypesDirty(true);
  };

  const handleSaveTsTypes = async () => {
    if (!tsTypesDirty || isSavingTsTypes) return;
    setIsSavingTsTypes(true);
    try {
      const supabase = getSupabase();
      // 1. Delete removed existing types by id
      for (const delId of tsTypesDeletedIds) {
        await supabase.from('APEX_TimeSheetType').delete().eq('id', delId);
      }
      // 2. Insert new types & update renamed/re-teamed existing types (preserving UUID!)
      const origMap = new Map(tsTypes.map((t) => [t.id, t]));
      for (const item of tsTypesDraft) {
        const clean = item.type.trim();
        if (!clean) continue;
        const cleanTeams = Array.from(new Set((item.teams || []).map((x) => x.trim()).filter(Boolean)));
        if (item.id.startsWith('tmp-')) {
          await supabase
            .from('APEX_TimeSheetType')
            .insert([{ id: crypto.randomUUID(), type: clean, teams: cleanTeams, show_in_task: Boolean(item.showInTask) }]);
        } else {
          const orig = origMap.get(item.id);
          const origTeamsKey = [...(orig?.teams || [])].sort().join('|');
          const nextTeamsKey = [...cleanTeams].sort().join('|');
          if (!orig || orig.type !== clean || origTeamsKey !== nextTeamsKey || Boolean(orig.showInTask) !== Boolean(item.showInTask)) {
            await supabase
              .from('APEX_TimeSheetType')
              .update({ type: clean, teams: cleanTeams, show_in_task: Boolean(item.showInTask) })
              .eq('id', item.id);
          }
        }
      }
      const fresh = await timesheetService.fetchTimeSheetTypes();
      setTsTypes(fresh);
      setTsTypesDraft(fresh);
      setTsTypesDeletedIds([]);
      setTsTypesDirty(false);
      pushToast('Saved', 'TimeSheet types saved.', 'success');
    } catch (err) {
      console.error('Save TimeSheet types failed:', err);
      pushToast('Error', 'Could not save TimeSheet types.', 'error');
    } finally {
      setIsSavingTsTypes(false);
    }
  };

  useEffect(() => {
    loadTeams().catch(console.error);
    timesheetService.fetchTimeSheetTypes().then(setTsTypes).catch(console.error);

    const supabase = getSupabase();
    const ch = supabase
      .channel('setup-view-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_TimeSheetType' }, () => {
        timesheetService.fetchTimeSheetTypes().then(setTsTypes).catch(console.error);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Team' }, () => {
        loadTeams().catch(console.error);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Type' }, () => {
        loadTeams().catch(console.error);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Role' }, () => {
        setupService.fetchRoles().then((r) => {
          setRolesList(r);
          useAppStore.setState({ roles: r });
        }).catch(console.error);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_User_Role' }, () => {
        setupService.fetchUserRoles().then((ur) => {
          useAppStore.setState({ userRoles: ur });
        }).catch(console.error);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  const handleToggleDefault = async (key: 'mail' | 'nas' | 'edit_timesheet_type', val: boolean) => {
    if (key === 'mail') setMailChecked(val);
    else if (key === 'nas') setNasChecked(val);
    else setEditTsTypeChecked(val);
    useAppStore.setState((s) => ({ appSettings: { ...s.appSettings, [key]: val } }));
    await setupService.saveAppSetting(key, val ? 'true' : 'false');
  };

  const handleSaveDefault = async () => {
    const oldDomain = (appSettings.email_domain || '').trim().replace(/^@/, '');
    const newDomain = emailDomain.trim().replace(/^@/, '');
    await Promise.all([
      setupService.saveAppSetting('mail', mailChecked ? 'true' : 'false'),
      setupService.saveAppSetting('nas', nasChecked ? 'true' : 'false'),
      setupService.saveAppSetting('edit_timesheet_type', editTsTypeChecked ? 'true' : 'false'),
      setupService.saveAppSetting('email_domain', emailDomain.trim()),
    ]);
    if (oldDomain && newDomain && oldDomain.toLowerCase() !== newDomain.toLowerCase()) {
      const matchingUsers = users.filter((u) => (u.email || '').toLowerCase().endsWith(`@${oldDomain.toLowerCase()}`));
      if (
        matchingUsers.length > 0 &&
        confirm(`Email domain changed from "@${oldDomain}" to "@${newDomain}". Update ${matchingUsers.length} matching user email(s)?`)
      ) {
        const supabase = getSupabase();
        for (const u of matchingUsers) {
          const localPart = u.email.split('@')[0];
          const updatedEmail = `${localPart}@${newDomain}`;
          await supabase.from('APEX_User').update({ email: updatedEmail }).eq('id', u.id);
        }
      }
    }
    const freshSettings = await setupService.fetchAppSettings().catch(() => null);
    if (freshSettings) useAppStore.setState({ appSettings: freshSettings });
    pushToast('Saved', 'Default settings saved.', 'success');
  };

  const handleAddTeam = async () => {
    if (!newTeamInput.trim()) return;
    await setupService.upsertTeam({ name: newTeamInput.trim().toUpperCase(), nasPath: 'X:\\', taskTypes: [] });
    setNewTeamInput('');
    await loadTeams();
  };

  const handleSaveTeam = async () => {
    if (!teamName.trim()) return;
    const types = taskTypesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    await setupService.upsertTeam({
      id: selectedTeamId || undefined,
      name: teamName.trim().toUpperCase(),
      nasPath: nasPath.trim(),
      taskTypes: types,
    });
    await loadTeams();
    pushToast('Saved', `Team "${teamName.trim().toUpperCase()}" saved.`, 'success');
  };

  const selectedTeam = teams.find((t) => t.id === selectedTeamId) || null;

  const confirmDeleteTeam = async () => {
    if (!selectedTeam?.id) {
      setIsDeleteTeamOpen(false);
      return;
    }
    await setupService.deleteTeam(selectedTeam.id);
    setSelectedTeamId('');
    setTeamName('');
    setNasPath('X:\\');
    setTaskTypesText('');
    setIsDeleteTeamOpen(false);
    await loadTeams();
    pushToast('Deleted', `Team "${selectedTeam.name}" deleted.`, 'info');
  };

  const selectedRole = rolesList.find((r) => r.id === selectedRoleId);

  const activeUsers = useMemo(
    () =>
      users
        .filter((u) => (u.layout || '').toLowerCase() !== 'delete')
        .sort((a, b) => (a.team || '').localeCompare(b.team || '') || a.name.localeCompare(b.name)),
    [users]
  );

  const userMapById = useMemo(() => {
    const map = new Map<string, (typeof users)[number]>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  const roleIdsByUserId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    userRoles.forEach((ur) => {
      if (!ur.user_id || !ur.role_id) return;
      let set = map.get(ur.user_id);
      if (!set) {
        set = new Set<string>();
        map.set(ur.user_id, set);
      }
      set.add(ur.role_id);
    });
    return map;
  }, [userRoles]);

  const userCountByRoleId = useMemo(() => {
    const map = new Map<string, number>();
    userRoles.forEach((ur) => {
      if (!ur.user_id || !ur.role_id) return;
      const u = userMapById.get(ur.user_id);
      if (!u || (u.layout || '').toLowerCase() === 'delete') return;
      map.set(ur.role_id, (map.get(ur.role_id) || 0) + 1);
    });
    return map;
  }, [userRoles, userMapById]);

  const selectedRoleGroupedUsers = useMemo(() => {
    if (!selectedRole) return [] as { team: string; members: (typeof users)[number][] }[];
    const ids = new Set(
      userRoles.filter((ur) => ur.role_id === selectedRole.id).map((ur) => ur.user_id)
    );
    const groups = new Map<string, (typeof users)[number][]>();
    activeUsers
      .filter((u) => ids.has(u.id))
      .forEach((u) => {
        const tm = (u.team || '').trim() || 'No Team';
        const list = groups.get(tm) || [];
        list.push(u);
        groups.set(tm, list);
      });
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([team, members]) => ({ team, members }));
  }, [selectedRole, userRoles, activeUsers]);

  const selectedRoleCandidates = useMemo(() => {
    if (!selectedRole) return [];
    const assigned = new Set(
      userRoles.filter((ur) => ur.role_id === selectedRole.id).map((ur) => ur.user_id)
    );
    return activeUsers.filter((u) => !assigned.has(u.id));
  }, [selectedRole, userRoles, activeUsers]);

  const byUserGroupedList = useMemo(() => {
    const q = byUserSearch.trim().toLowerCase();
    const groups = new Map<string, (typeof users)[number][]>();
    activeUsers.forEach((u) => {
      const assigned = roleIdsByUserId.get(u.id);
      if (byUserRoleFilter !== 'all' && !assigned?.has(byUserRoleFilter)) return;
      if (q) {
        const hay = `${u.name} ${u.team || ''} ${u.position || ''} ${u.email || ''}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      const tm = (u.team || '').trim() || 'No Team';
      const list = groups.get(tm) || [];
      list.push(u);
      groups.set(tm, list);
    });
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([team, members]) => ({ team, members }));
  }, [activeUsers, roleIdsByUserId, byUserSearch, byUserRoleFilter]);

  const handleAddUserToRole = async (userId: string, roleId: string) => {
    if (!userId || !roleId) return;
    if (userRoles.some((ur) => ur.user_id === userId && ur.role_id === roleId)) return;
    const key = `${userId}:${roleId}`;
    setSavingRoleUserKey(key);
    const prev = userRoles;
    useAppStore.setState({ userRoles: [...prev, { user_id: userId, role_id: roleId }] });
    try {
      await setupService.addUserToRole(userId, roleId);
      setRoleUserPickId('');
    } catch (err: any) {
      useAppStore.setState({ userRoles: prev });
      pushToast('Error', err?.message || 'Could not assign user to role.', 'error');
    } finally {
      setSavingRoleUserKey(null);
    }
  };

  const handleRemoveUserFromRole = async (userId: string, roleId: string) => {
    if (!userId || !roleId) return;
    const key = `${userId}:${roleId}`;
    setSavingRoleUserKey(key);
    const prev = userRoles;
    useAppStore.setState({
      userRoles: prev.filter((ur) => !(ur.user_id === userId && ur.role_id === roleId)),
    });
    try {
      await setupService.removeUserFromRole(userId, roleId);
    } catch (err: any) {
      useAppStore.setState({ userRoles: prev });
      pushToast('Error', err?.message || 'Could not remove user from role.', 'error');
    } finally {
      setSavingRoleUserKey(null);
    }
  };

  const handleToggleUserRole = async (userId: string, roleId: string) => {
    const has = userRoles.some((ur) => ur.user_id === userId && ur.role_id === roleId);
    if (has) await handleRemoveUserFromRole(userId, roleId);
    else await handleAddUserToRole(userId, roleId);
  };

  useEffect(() => {
    setEditRoleName(selectedRole?.name || '');
  }, [selectedRole?.id, selectedRole?.name]);

  const handleSaveRole = async () => {
    if (!selectedRole || !editRoleName.trim()) return;
    const isProtected = ['user', 'admin_app'].includes((selectedRole.code || selectedRole.name).toLowerCase());
    const updated: RoleGrant = isProtected
      ? selectedRole
      : {
          ...selectedRole,
          name: editRoleName.trim(),
          code: editRoleName.trim().toLowerCase().replace(/\s+/g, '_'),
        };
    setRolesList((prev) => {
      const next = prev
        .map((r) => (r.id === selectedRole.id ? updated : r))
        .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || a.name.localeCompare(b.name));
      useAppStore.setState({ roles: next });
      return next;
    });
    await setupService.upsertRole(updated);
    pushToast('Saved', `Role "${updated.name}" saved.`, 'success');
  };

  const handleToggleRoleFlag = async (flag: PermissionFlag) => {
    if (!selectedRole) return;
    const updated: RoleGrant = { ...selectedRole, [flag]: !selectedRole[flag] };
    setRolesList((prev) => {
      const next = prev
        .map((r) => (r.id === selectedRole.id ? updated : r))
        .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || a.name.localeCompare(b.name));
      useAppStore.setState({ roles: next });
      return next;
    });
    await setupService.upsertRole(updated);
  };

  const handleDuplicateRole = async (source: RoleGrant) => {
    const existingNames = new Set(rolesList.map((r) => r.name.toLowerCase()));
    let copyName = `${source.name} Copy`;
    let idx = 2;
    while (existingNames.has(copyName.toLowerCase())) {
      copyName = `${source.name} Copy ${idx++}`;
    }
    const newId = crypto.randomUUID();
    const nextOrder = rolesList.reduce((max, r) => Math.max(max, r.sort_order ?? 0), 0) + 1;
    const duplicated: RoleGrant = {
      ...source,
      id: newId,
      name: copyName,
      code: copyName.toLowerCase().replace(/\s+/g, '_'),
      sort_order: nextOrder,
    };
    await setupService.upsertRole(duplicated);
    setRolesList((prev) => {
      const next = [...prev, duplicated].sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || a.name.localeCompare(b.name));
      useAppStore.setState({ roles: next });
      return next;
    });
    setSelectedRoleId(newId);
    setEditRoleName(copyName);
    pushToast('Duplicated', `Created role "${copyName}" from "${source.name}".`, 'success');
  };

  const handleCreateRole = async () => {
    if (!newRoleName.trim()) return;
    const newId = crypto.randomUUID();
    const nextOrder = rolesList.reduce((max, r) => Math.max(max, r.sort_order ?? 0), 0) + 1;
    await setupService.upsertRole({
      id: newId,
      name: newRoleName.trim(),
      code: newRoleName.trim().toLowerCase().replace(/\s+/g, '_'),
      sort_order: nextOrder,
      rank: 10,
      interact: true,
      can_be_borrowed: true,
    });
    setNewRoleName('');
    const freshRoles = await setupService.fetchRoles().catch(() => null);
    if (freshRoles) {
      setRolesList(freshRoles);
      useAppStore.setState({ roles: freshRoles });
    }
    setSelectedRoleId(newId);
  };

  const handleDeleteRole = async (role: RoleGrant) => {
    const roleCode = (role.code || role.name).toLowerCase();
    const isUsedInUserRoles = userRoles.some((ur) => ur.role_id === role.id);
    const isUsedInUserField = users.some(
      (u) => (u.role || '').toLowerCase() === roleCode || (u.role || '').toLowerCase() === role.name.toLowerCase()
    );
    if (isUsedInUserRoles || isUsedInUserField) {
      pushToast('Cannot Delete', `Role "${role.name}" is still assigned to users.`, 'error');
      return;
    }
    await setupService.deleteRole(role.id);
    setRolesList((prev) => {
      const next = prev.filter((r) => r.id !== role.id);
      useAppStore.setState({ roles: next });
      return next;
    });
    pushToast('Deleted', `Role "${role.name}" deleted.`, 'info');
  };

  const handleSaveSheet = async () => {
    for (const p of timesheetProjects) {
      const draft = (tsProjectDrafts[p.id] ?? p.name).trim();
      if (draft && draft !== p.name) {
        await updateProject(p.id, { name: draft }, p.memberIds || []);
      }
    }
    pushToast('Saved', 'TimeSheet setup saved.', 'success');
  };

  const handleSaveStatusColors = async () => {
    await setupService.saveStatusColors([
      ...taskStatusColors.map((item) => ({
        category: 'task' as const,
        code: item.code,
        status: item.name,
        hex: item.color,
        order_num: item.order,
      })),
      ...userStatusColors.map((item) => ({
        category: 'user' as const,
        code: item.code,
        status: item.name,
        hex: item.color,
        order_num: item.order,
      })),
    ]);
    const freshColors = await setupService.fetchStatusColors().catch(() => null);
    if (freshColors) useAppStore.setState({ statusColors: freshColors });
    pushToast('Saved', 'Status colors saved.', 'success');
  };

  const btnDefaultCls =
    'h-[30px] px-3 rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:bg-[var(--apex-control-hover-bg)] hover:border-[var(--apex-control-hover-border)] text-[12px] font-medium transition-colors';
  const btnMainCls =
    'h-[30px] px-4 rounded-[4px] border border-[var(--apex-theme-action-border)] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] hover:opacity-90 text-[12px] font-medium transition-opacity';
  const btnRedCls =
    'h-[30px] px-4 rounded-[4px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[12px] font-medium transition-colors disabled:opacity-40';

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-[#2A2A2A] select-none text-[#1F1F1F] dark:text-[#F3F3F3] p-4">
      {/* Top Tabs (ToogleButtonTab) */}
      <div className="flex items-center space-x-2 mb-4 shrink-0">
        {availableTabs.map((tab) => {
          const isActive = activeSetupTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveSetupTab(tab)}
              className={`h-[30px] px-3.5 rounded-[4px] border text-[12px] font-medium transition-colors ${
                isActive
                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] border-[var(--apex-theme-action-border)]'
                  : 'bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] border-[var(--apex-control-border)] hover:bg-[var(--apex-control-hover-bg)]'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeSetupTab === 'Default' && (
          <div className="max-w-[520px] flex flex-col overflow-y-auto">
            <label className="flex items-center space-x-2 text-[12px] mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mailChecked}
                onChange={(e) => handleToggleDefault('mail', e.target.checked)}
                className="w-4 h-4"
              />
              <span>Mail</span>
            </label>
            <label className="flex items-center space-x-2 text-[12px] mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={nasChecked}
                onChange={(e) => handleToggleDefault('nas', e.target.checked)}
                className="w-4 h-4"
              />
              <span>NAS</span>
            </label>
            <label className="flex items-center space-x-2 text-[12px] mb-4 cursor-pointer">
              <input
                type="checkbox"
                checked={editTsTypeChecked}
                onChange={(e) => handleToggleDefault('edit_timesheet_type', e.target.checked)}
                className="w-4 h-4"
              />
              <span>Edit TimeSheet type</span>
            </label>
            <label className="block text-[12px] mb-1.5">Email Domain</label>
            <ApexTextBox value={emailDomain} onChange={setEmailDomain} className="w-full mb-4" />
            <div>
              <button type="button" onClick={handleSaveDefault} className={btnMainCls}>
                Save
              </button>
            </div>
          </div>
        )}

        {activeSetupTab === 'Team' && (
          <div className="flex flex-col h-full min-h-0">
            <div className="flex items-center space-x-2 mb-3 shrink-0">
              <ApexTextBox
                value={newTeamInput}
                onChange={setNewTeamInput}
                hint="New Team"
                className="flex-1"
              />
              <button type="button" onClick={handleAddTeam} className={btnDefaultCls}>
                Add Team
              </button>
            </div>

            <div className="flex flex-1 min-h-0 space-x-4">
              {/* Left 220px Team List */}
              <div className="w-[220px] shrink-0 overflow-y-auto space-y-0.5">
                {teams.map((t) => {
                  const selected = selectedTeamId === t.id;
                  return (
                    <button
                      key={t.id || t.name}
                      type="button"
                      onClick={() => {
                        setSelectedTeamId(t.id || '');
                        setTeamName(t.name);
                        setNasPath(t.nasPath || 'X:\\');
                        setTaskTypesText((t.taskTypes || []).join('\n'));
                      }}
                      className={`w-full text-left px-3 h-[30px] rounded-[4px] text-[12px] truncate transition-colors ${
                        selected
                          ? 'bg-[var(--apex-control-hover-bg)] text-[var(--apex-control-hover-fg)] font-medium'
                          : 'hover:bg-[var(--apex-control-hover-bg)]/60'
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>

              {/* Right Team Editor */}
              <div className="flex-1 flex flex-col min-w-0 min-h-0">
                <label className="block text-[12px] mb-1.5">Team Name</label>
                <ApexTextBox value={teamName} onChange={setTeamName} className="w-full mb-3" />

                <label className="block text-[12px] mb-1.5">NAS Path</label>
                <ApexTextBox value={nasPath} onChange={setNasPath} className="w-full mb-3" />

                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12px]">One per line</span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      disabled={!selectedTeam?.id}
                      onClick={() => setIsDeleteTeamOpen(true)}
                      className={btnRedCls}
                    >
                      Delete Team
                    </button>
                    <button type="button" onClick={handleSaveTeam} className={btnMainCls}>
                      Save
                    </button>
                  </div>
                </div>

                <textarea
                  value={taskTypesText}
                  onChange={(e) => setTaskTypesText(e.target.value)}
                  className="flex-1 min-h-[360px] w-full p-2.5 border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] rounded-[4px] text-[12px] whitespace-pre overflow-auto focus:outline-none focus:border-[var(--apex-control-hover-border)]"
                />
              </div>
            </div>
          </div>
        )}

        {activeSetupTab === 'Role' && (
          <div className="flex flex-col h-full min-h-0">
            <div className="flex items-center space-x-2 mb-3 shrink-0">
              <div className="flex items-center rounded-[4px] border border-[var(--apex-control-border)] overflow-hidden text-[12px] shrink-0">
                <button
                  type="button"
                  onClick={() => setRoleViewMode('roles')}
                  className={`h-[28px] px-3 flex items-center gap-1.5 transition-colors ${
                    roleViewMode === 'roles'
                      ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-medium'
                      : 'bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)]'
                  }`}
                >
                  <Shield size={13} />
                  <span>By Role</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoleViewMode('by_user')}
                  className={`h-[28px] px-3 flex items-center gap-1.5 transition-colors ${
                    roleViewMode === 'by_user'
                      ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-medium'
                      : 'bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)]'
                  }`}
                >
                  <Users size={13} />
                  <span>By User</span>
                </button>
              </div>

              {roleViewMode === 'roles' ? (
                <>
                  <ApexTextBox
                    value={newRoleName}
                    onChange={setNewRoleName}
                    hint="Role Name"
                    className="flex-1"
                  />
                  <button type="button" onClick={handleCreateRole} className={btnDefaultCls}>
                    Add Role
                  </button>
                </>
              ) : (
                <>
                  <ApexTextBox
                    value={byUserSearch}
                    onChange={setByUserSearch}
                    hint="Search user, team, position..."
                    isSearch
                    className="flex-1"
                  />
                  <ApexSelect
                    value={byUserRoleFilter}
                    onChange={setByUserRoleFilter}
                    className="w-[180px]"
                    options={[
                      { value: 'all', label: 'All Roles' },
                      ...rolesList.map((r) => ({
                        value: r.id,
                        label: `${r.name} (${userCountByRoleId.get(r.id) || 0})`,
                      })),
                    ]}
                  />
                </>
              )}
            </div>

            {roleViewMode === 'roles' ? (
            <div className="flex flex-1 min-h-0 space-x-4">
              {/* Left 220px Role List */}
              <div className="w-[220px] shrink-0 overflow-y-auto space-y-0.5">
                {rolesList.map((r) => {
                  const selected = selectedRoleId === r.id;
                  const count = userCountByRoleId.get(r.id) || 0;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedRoleId(r.id);
                        setRoleUserPickId('');
                      }}
                      className={`w-full flex items-center justify-between gap-2 text-left px-3 h-[30px] rounded-[4px] text-[12px] transition-colors ${
                        selected
                          ? 'bg-[var(--apex-control-hover-bg)] text-[var(--apex-control-hover-fg)] font-medium'
                          : 'hover:bg-[var(--apex-control-hover-bg)]/60'
                      }`}
                    >
                      <span className="truncate">{r.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--apex-control-bg)] border border-[var(--apex-control-border)] text-[#9A9A9A] shrink-0">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Role Editor + Users in Role */}
              {selectedRole && (
                <div className="flex-1 flex min-w-0 min-h-0 gap-4">
                  <div className="flex-1 flex flex-col min-w-0 min-h-0">
                  <div className="flex items-end gap-2.5 mb-3">
                    <div className="flex-1 min-w-0">
                      <label className="block text-[10px] text-[#9A9A9A] mb-1">Role Name</label>
                      <ApexTextBox
                        value={editRoleName}
                        onChange={setEditRoleName}
                        hint="Role Name"
                        disabled={['user', 'admin_app'].includes((selectedRole.code || selectedRole.name).toLowerCase())}
                        className="w-full"
                      />
                    </div>
                    <div className="w-[88px] shrink-0">
                      <label className="block text-[10px] text-[#9A9A9A] mb-1" title="Higher rank takes priority for Borrow approver & primary role label">
                        Rank
                      </label>
                      <input
                        type="number"
                        value={selectedRole.rank ?? 10}
                        onChange={(e) => {
                          const nextRank = parseInt(e.target.value, 10) || 0;
                          setRolesList((prev) =>
                            prev.map((r) => (r.id === selectedRole.id ? { ...r, rank: nextRank } : r))
                          );
                        }}
                        className="w-full h-[30px] px-2 text-center rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[12px]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 mb-3">
                    <button type="button" onClick={handleSaveRole} className={btnMainCls}>
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateRole(selectedRole)}
                      className="px-4 h-[30px] rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)] text-[12px] font-medium transition-colors"
                    >
                      Duplicate
                    </button>
                    {!['user', 'admin_app'].includes((selectedRole.code || selectedRole.name).toLowerCase()) && (
                      <button type="button" onClick={() => handleDeleteRole(selectedRole)} className={btnRedCls}>
                        Delete
                      </button>
                    )}
                  </div>

                  {/* CommonGrants row */}
                  <div className="flex flex-wrap mb-2">
                    {(['interact'] as PermissionFlag[]).map((flagKey) => {
                      const f = PERMISSION_FLAGS.find((p) => p.key === flagKey);
                      if (!f) return null;
                      return (
                        <label key={f.key} className="flex items-center space-x-2 text-[12px] mr-4 mb-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!selectedRole[f.key]}
                            onChange={() => handleToggleRoleFlag(f.key)}
                            className="w-4 h-4"
                          />
                          <span>{f.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  {/* GrantGroups WrapPanel */}
                  <div className="flex-1 overflow-y-auto">
                    <div className="flex flex-wrap">
                      {[
                        {
                          group: 'Setup',
                          keys: ['can_setup', 'see_all', 'see_deleted', 'can_purge', 'can_manage_admins'] as PermissionFlag[],
                        },
                        {
                          group: 'Task',
                          keys: ['see_tasks', 'can_assign', 'can_write', 'can_delete', 'can_edit_task_20m', 'notify_task_edit', 'can_view_points'] as PermissionFlag[],
                        },
                        {
                          group: 'Borrow',
                          keys: ['can_be_borrowed', 'can_approve_borrow'] as PermissionFlag[],
                        },
                        {
                          group: 'Project',
                          keys: ['project_add', 'project_edit', 'project_delete', 'project_archive', 'project_map'] as PermissionFlag[],
                        },
                        {
                          group: 'User',
                          keys: ['user_add', 'user_edit', 'user_delete'] as PermissionFlag[],
                        },
                        {
                          group: 'Leave',
                          keys: ['can_approve', 'can_cc', 'show_approved', 'show_quota', 'leave_view_all'] as PermissionFlag[],
                        },
                        {
                          group: 'TimeSheet',
                          keys: ['timesheet_view_all', 'timesheet_export', 'timesheet_edit_type'] as PermissionFlag[],
                        },
                      ].map((grp) => (
                        <div key={grp.group} className="w-[210px] mr-5 mb-4">
                          <div className="text-[12px] font-semibold mb-2">{grp.group}</div>
                          <div className="space-y-1.5">
                            {grp.keys.map((flagKey) => {
                              const f = PERMISSION_FLAGS.find((p) => p.key === flagKey);
                              if (!f) return null;
                              return (
                                <label key={f.key} className="flex items-center space-x-2 text-[12px] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!selectedRole[f.key]}
                                    onChange={() => handleToggleRoleFlag(f.key)}
                                    className="w-4 h-4"
                                  />
                                  <span>{f.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  </div>

                  {/* Right panel: Users grouped by team in this Role */}
                  <div className="w-[290px] shrink-0 flex flex-col min-h-0 border-l border-[var(--apex-base-border)] pl-4">
                    <div className="flex items-center justify-between mb-2 shrink-0">
                      <span className="text-[12px] font-semibold truncate">
                        Users in {selectedRole.name} ({userCountByRoleId.get(selectedRole.id) || 0})
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 mb-2.5 shrink-0">
                      <ApexSelect
                        value={roleUserPickId}
                        onChange={setRoleUserPickId}
                        searchable
                        itemVariant="card"
                        hint="Add user..."
                        className="flex-1 min-w-0"
                        options={selectedRoleCandidates.map((u) => ({ value: u.id, label: u.name }))}
                        renderValue={(opt) => {
                          const u = userMapById.get(opt?.value || '');
                          if (!u) return undefined;
                          return (
                            <div className="flex items-center space-x-2 min-w-0">
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={20} />
                              <span className="truncate">{u.name}</span>
                            </div>
                          );
                        }}
                        renderOption={(opt) => {
                          const u = userMapById.get(opt.value);
                          if (!u) return <span>{opt.label}</span>;
                          return (
                            <div className="flex items-center space-x-2 min-w-0">
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={28} />
                              <div className="min-w-0 leading-tight">
                                <div className="text-[12px] font-medium truncate">{u.name}</div>
                                <div className="text-[10px] text-[#9A9A9A] truncate">{u.team || u.position || '-'}</div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <button
                        type="button"
                        disabled={!roleUserPickId || savingRoleUserKey !== null}
                        onClick={() => handleAddUserToRole(roleUserPickId, selectedRole.id)}
                        className="h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-theme-action-border)] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] text-[12px] font-medium disabled:opacity-40 shrink-0"
                        title="Add user to this role"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                      {selectedRoleGroupedUsers.length === 0 ? (
                        <div className="text-[11px] text-[#9A9A9A] py-4 text-center">
                          No users assigned to this role.
                        </div>
                      ) : (
                        selectedRoleGroupedUsers.map((grp) => (
                          <div key={grp.team}>
                            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-[#9A9A9A] mb-1 px-1">
                              <span>{grp.team}</span>
                              <span>{grp.members.length}</span>
                            </div>
                            <div className="space-y-1">
                              {grp.members.map((u) => {
                                const busy = savingRoleUserKey === `${u.id}:${selectedRole.id}`;
                                return (
                                  <div
                                    key={u.id}
                                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)]"
                                  >
                                    <div className="flex items-center space-x-2 min-w-0">
                                      <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={24} />
                                      <div className="min-w-0 leading-tight">
                                        <div className="text-[12px] font-medium truncate">{u.name}</div>
                                        <div className="text-[10px] text-[#9A9A9A] truncate">{u.position || '-'}</div>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleRemoveUserFromRole(u.id, selectedRole.id)}
                                      className="p-1 rounded hover:bg-[#DC2626]/10 text-[#9A9A9A] hover:text-[#DC2626] disabled:opacity-40 shrink-0"
                                      title={`Remove ${u.name} from ${selectedRole.name}`}
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            ) : (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
              {byUserGroupedList.length === 0 ? (
                <div className="text-[12px] text-[#9A9A9A] py-8 text-center">No matching users.</div>
              ) : (
                byUserGroupedList.map((grp) => (
                  <div key={grp.team} className="space-y-1.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#9A9A9A] pb-1 border-b border-[var(--apex-base-border)]">
                      <span>{grp.team}</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--apex-control-bg)] border border-[var(--apex-control-border)] text-[10px]">
                        {grp.members.length}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {grp.members.map((u) => {
                        const assigned = roleIdsByUserId.get(u.id) || new Set<string>();
                        return (
                          <div
                            key={u.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)]"
                          >
                            <div className="flex items-center space-x-2.5 w-[220px] shrink-0 min-w-0">
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={28} />
                              <div className="min-w-0 leading-tight">
                                <div className="text-[12px] font-medium truncate">{u.name}</div>
                                <div className="text-[10px] text-[#9A9A9A] truncate">{u.position || grp.team}</div>
                              </div>
                            </div>
                            <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-[260px]">
                              {rolesList.map((r) => {
                                const active = assigned.has(r.id);
                                const busy = savingRoleUserKey === `${u.id}:${r.id}`;
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleToggleUserRole(u.id, r.id)}
                                    className={`h-[24px] px-2.5 rounded-[4px] text-[11px] border transition-colors disabled:opacity-40 ${
                                      active
                                        ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] border-[var(--apex-theme-action-border)] font-medium'
                                        : 'bg-transparent text-[#9A9A9A] border-[var(--apex-control-border)] hover:text-[var(--apex-control-fg)] hover:bg-[var(--apex-control-hover-bg)]'
                                    }`}
                                    title={active ? `Remove ${r.name}` : `Assign ${r.name}`}
                                  >
                                    {r.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
            )}
          </div>
        )}

        {activeSetupTab === 'TimeSheet' && adminApp && (
          <div className="max-w-[1040px] flex-1 min-h-0 flex flex-col h-full">
            <div className="flex-1 min-h-0 grid grid-cols-[minmax(480px,1fr),360px] gap-8 mb-3">
              {/* Left Column: Types (Staged Add/Rename/Delete -> Save, case-preserved, Leave sorted last) */}
              <div className="flex flex-col min-h-0 h-full">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-[12px]">
                    Types ({tsTypesDraft.length})
                    {tsTypesDirty && <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-400">(Unsaved)</span>}
                  </span>
                  {tsTypesDirty && (
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTsTypesDraft(sortTimeSheetTypes(tsTypes));
                          setTsTypesDeletedIds([]);
                          setTsTypesDirty(false);
                        }}
                        className="h-[26px] px-2.5 rounded-[4px] border border-[var(--apex-control-border)] text-[11px] hover:bg-[var(--apex-control-hover-bg)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSavingTsTypes}
                        onClick={handleSaveTsTypes}
                        className="h-[26px] px-3 rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[11px] font-medium disabled:opacity-40"
                      >
                        {isSavingTsTypes ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center space-x-2 mb-2">
                  <ApexTextBox
                    value={newTsTypeInput}
                    onChange={setNewTsTypeInput}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDraftTsType();
                      }
                    }}
                    hint="New type name (exact case)"
                    className="flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleAddDraftTsType}
                    className={btnDefaultCls}
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pr-1">
                  {tsTypesDraft.map((t) => {
                    const selectedTeams = t.teams || [];
                    const isOpenTeams = openTsTypeTeamsId === t.id;
                    const teamsLabel =
                      selectedTeams.length === 0
                        ? 'No team'
                        : selectedTeams.length === 1
                        ? selectedTeams[0]
                        : `${selectedTeams.length} teams`;
                    return (
                      <div key={t.id} className="flex items-center space-x-2">
                        <ApexTextBox
                          value={t.type}
                          onChange={(val) => {
                            setTsTypesDraft((prev) => prev.map((x) => (x.id === t.id ? { ...x, type: val } : x)));
                            setTsTypesDirty(true);
                          }}
                          className="flex-1 min-w-0"
                        />
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setOpenTsTypeTeamsId(isOpenTeams ? null : t.id)}
                            title={selectedTeams.length > 0 ? selectedTeams.join(', ') : 'Select teams'}
                            className="h-[30px] w-[155px] px-2 flex items-center justify-between rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:bg-[var(--apex-control-hover-bg)] text-[11px]"
                          >
                            <span className={`truncate ${selectedTeams.length === 0 ? 'text-[#9A9A9A]' : ''}`}>
                              {teamsLabel}
                            </span>
                            <ChevronDown size={13} className="text-gray-400 shrink-0 ml-1" />
                          </button>
                          {isOpenTeams && (
                            <>
                              <div className="fixed inset-0 z-30" onClick={() => setOpenTsTypeTeamsId(null)} />
                              <div className="absolute right-0 mt-1 w-[190px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] py-1 z-40 shadow-lg text-[11px] max-h-[220px] overflow-y-auto">
                                <label className="w-full px-2.5 py-1 hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-2 cursor-pointer border-b border-gray-100 dark:border-[#444]">
                                  <input
                                    type="checkbox"
                                    checked={allTeamNames.length > 0 && selectedTeams.length >= allTeamNames.length}
                                    onChange={() => {
                                      const next = selectedTeams.length >= allTeamNames.length ? [] : [...allTeamNames];
                                      setTsTypesDraft((prev) =>
                                        prev.map((x) => (x.id === t.id ? { ...x, teams: next } : x))
                                      );
                                      setTsTypesDirty(true);
                                    }}
                                    className="w-3.5 h-3.5"
                                  />
                                  <span className="font-semibold">All Teams</span>
                                </label>
                                {allTeamNames.map((tm) => {
                                  const checked = selectedTeams.some((x) => x.toLowerCase() === tm.toLowerCase());
                                  return (
                                    <label
                                      key={tm}
                                      className="w-full px-2.5 py-1 hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center space-x-2 cursor-pointer"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => handleToggleTsTypeTeam(t.id, tm)}
                                        className="w-3.5 h-3.5"
                                      />
                                      <span className="truncate">{tm}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </>
                          )}
                        </div>
                        <label
                          className="flex items-center space-x-1 text-[11px] shrink-0 cursor-pointer px-1"
                          title="Show this type in New Task -> Task type"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(t.showInTask)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setTsTypesDraft((prev) =>
                                prev.map((x) => (x.id === t.id ? { ...x, showInTask: checked } : x))
                              );
                              setTsTypesDirty(true);
                            }}
                            className="w-3.5 h-3.5 rounded"
                          />
                          <span>Task</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setTsTypesDraft((prev) => prev.filter((x) => x.id !== t.id));
                            if (!t.id.startsWith('tmp-')) {
                              setTsTypesDeletedIds((prev) => [...prev, t.id]);
                            }
                            setTsTypesDirty(true);
                          }}
                          className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30 text-red-500 hover:text-red-600 shrink-0"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Sheet Projects */}
              <div className="flex flex-col min-h-0 h-full">
                <div className="font-semibold text-[12px] mb-2">Sheet Projects</div>
                <div className="flex items-center space-x-2 mb-2 shrink-0">
                  <ApexTextBox value={newTsProjectName} onChange={setNewTsProjectName} className="flex-1" />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newTsProjectName.trim()) return;
                      await addProject(
                        { name: newTsProjectName.trim(), key: newTsProjectName.trim().slice(0, 6).toUpperCase(), layout: 'timesheet' },
                        []
                      );
                      setNewTsProjectName('');
                    }}
                    className={btnDefaultCls}
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pr-1">
                  {timesheetProjects.map((p) => (
                    <div key={p.id} className="flex items-center space-x-2">
                      <ApexTextBox
                        value={tsProjectDrafts[p.id] ?? p.name}
                        onChange={(val) => setTsProjectDrafts((prev) => ({ ...prev, [p.id]: val }))}
                        className="flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => purgeProject(p.id)}
                        className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30 text-red-500 hover:text-red-600"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <button type="button" onClick={handleSaveSheet} className={btnMainCls}>
                Save
              </button>
            </div>
          </div>
        )}

        {activeSetupTab === 'Status' && adminApp && (
          <div className="max-w-[900px] pb-6">
            <div className="grid grid-cols-[400px,400px] gap-8 mb-4">
              {/* Task Status Colors */}
              <div>
                <div className="font-semibold text-[12px] mb-2">Task Status Colors</div>
                <div className="space-y-2">
                  {taskStatusColors.map((s) => {
                    const key = `task-${s.code}`;
                    return (
                      <div key={key} className="flex items-center">
                        <div
                          className="w-6 h-6 rounded-[4px] border border-[var(--apex-base-border)] mr-2.5 shrink-0 cursor-pointer"
                          style={{ backgroundColor: s.color }}
                          onClick={() => colorInputRefs.current[key]?.click()}
                        />
                        <span className="w-[110px] text-[12px] font-medium shrink-0">{s.name}</span>
                        <ApexTextBox
                          value={s.color}
                          onChange={(val) =>
                            setTaskStatusColors((prev) => prev.map((x) => (x.code === s.code ? { ...x, color: val } : x)))
                          }
                          className="flex-1 mr-2"
                        />
                        <input
                          ref={(el) => {
                            colorInputRefs.current[key] = el;
                          }}
                          type="color"
                          value={s.color}
                          onChange={(e) =>
                            setTaskStatusColors((prev) =>
                              prev.map((x) => (x.code === s.code ? { ...x, color: e.target.value.toUpperCase() } : x))
                            )
                          }
                          className="sr-only"
                        />
                        <button
                          type="button"
                          onClick={() => colorInputRefs.current[key]?.click()}
                          className={btnDefaultCls}
                        >
                          Pick Color
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* User Status Colors */}
              <div>
                <div className="font-semibold text-[12px] mb-2">User Status Colors</div>
                <div className="space-y-2">
                  {userStatusColors.map((s) => {
                    const key = `user-${s.code}`;
                    return (
                      <div key={key} className="flex items-center">
                        <div
                          className="w-6 h-6 rounded-full border border-[var(--apex-base-border)] mr-2.5 shrink-0 cursor-pointer"
                          style={{ backgroundColor: s.color }}
                          onClick={() => colorInputRefs.current[key]?.click()}
                        />
                        <span className="w-[110px] text-[12px] font-medium shrink-0">{s.name}</span>
                        <ApexTextBox
                          value={s.color}
                          onChange={(val) =>
                            setUserStatusColors((prev) => prev.map((x) => (x.code === s.code ? { ...x, color: val } : x)))
                          }
                          className="flex-1 mr-2"
                        />
                        <input
                          ref={(el) => {
                            colorInputRefs.current[key] = el;
                          }}
                          type="color"
                          value={s.color}
                          onChange={(e) =>
                            setUserStatusColors((prev) =>
                              prev.map((x) => (x.code === s.code ? { ...x, color: e.target.value.toUpperCase() } : x))
                            )
                          }
                          className="sr-only"
                        />
                        <button
                          type="button"
                          onClick={() => colorInputRefs.current[key]?.click()}
                          className={btnDefaultCls}
                        >
                          Pick Color
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <button type="button" onClick={handleSaveStatusColors} className={btnMainCls}>
              Save
            </button>
          </div>
        )}

        {/* TAB: R&D (Target App, Type, Priority) */}
        {adminApp && activeSetupTab === 'R&D' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 h-full overflow-y-auto pb-2">
            {(
              [
                {
                  kind: 'target_app' as RdOptionKind,
                  title: 'Target App',
                  hasColor: false,
                  inputVal: newRdApp,
                  setInputVal: setNewRdApp,
                  colorVal: '#2563EB',
                  setColorVal: () => {},
                  hint: 'e.g. Revit Add-in',
                },
                {
                  kind: 'category' as RdOptionKind,
                  title: 'Type',
                  hasColor: true,
                  inputVal: newRdType,
                  setInputVal: setNewRdType,
                  colorVal: newRdTypeColor,
                  setColorVal: setNewRdTypeColor,
                  hint: 'e.g. Fix, Feature',
                },
                {
                  kind: 'priority' as RdOptionKind,
                  title: 'Priority',
                  hasColor: true,
                  inputVal: newRdPriority,
                  setInputVal: setNewRdPriority,
                  colorVal: newRdPriorityColor,
                  setColorVal: setNewRdPriorityColor,
                  hint: 'e.g. Critical',
                },
              ] as const
            ).map((col) => {
              const items = rdOptions.filter((o) => o.kind === col.kind);
              return (
                <div
                  key={col.kind}
                  className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] p-4 flex flex-col min-h-[320px]"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[13px] font-semibold">{col.title}</span>
                    <span className="text-[11px] text-[#9A9A9A]">{items.length}</span>
                  </div>

                  <div className="flex items-center gap-1.5 mb-3">
                    {col.hasColor && (
                      <input
                        type="color"
                        value={col.colorVal}
                        onChange={(e) => col.setColorVal(e.target.value)}
                        className="w-[30px] h-[30px] p-0.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-transparent cursor-pointer shrink-0"
                        title="Pick color"
                      />
                    )}
                    <ApexTextBox
                      value={col.inputVal}
                      onChange={col.setInputVal}
                      hint={col.hint}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddRdOption(col.kind, col.inputVal, col.colorVal);
                      }}
                      className="flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddRdOption(col.kind, col.inputVal, col.colorVal)}
                      className={`${btnMainCls} shrink-0 px-3`}
                    >
                      Add
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1.5">
                    {items.length === 0 ? (
                      <div className="text-[11px] text-[#9A9A9A] italic text-center py-6">No items</div>
                    ) : (
                      items.map((opt) => (
                        <div
                          key={opt.id}
                          className="flex items-center gap-1.5 p-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/40"
                        >
                          {col.hasColor && (
                            <input
                              type="color"
                              value={opt.color || '#2563EB'}
                              onChange={(e) => handleUpdateRdOption(opt, { color: e.target.value })}
                              className="w-[24px] h-[24px] p-0.5 rounded border border-[var(--apex-popup-border)] bg-transparent cursor-pointer shrink-0"
                              title="Change color"
                            />
                          )}
                          <input
                            type="text"
                            value={opt.label}
                            onChange={(e) =>
                              setRdOptions((prev) =>
                                prev.map((x) => (x.id === opt.id ? { ...x, label: e.target.value } : x))
                              )
                            }
                            onBlur={() => handleUpdateRdOption(opt, { label: opt.label.trim() || opt.value })}
                            className="flex-1 min-w-0 h-[26px] px-2 rounded-[4px] border border-transparent focus:border-[var(--apex-popup-border)] bg-transparent text-[12px] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteRdOption(opt)}
                            className="p-1 rounded text-red-500 hover:bg-red-500/10 shrink-0"
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Team Confirm Dialog (SetupView.xaml:467-507) */}
      {isDeleteTeamOpen && selectedTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-[360px] bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-4">
            <div className="font-semibold text-[13px] mb-2">Delete this team?</div>
            <div className="text-[12px] text-[#666666] dark:text-[#CCCCCC] mb-4">
              Remove team "{selectedTeam.name}" and its task types?
            </div>
            <div className="flex justify-end space-x-2">
              <button type="button" onClick={() => setIsDeleteTeamOpen(false)} className={btnDefaultCls}>
                Cancel
              </button>
              <button type="button" onClick={confirmDeleteTeam} className={btnRedCls}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
