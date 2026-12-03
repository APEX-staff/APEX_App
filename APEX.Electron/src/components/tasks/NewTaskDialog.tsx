import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X, Calendar, Paperclip, ChevronDown, Pause, Play } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { TaskItem } from '@/types';
import { workHours, endDay } from '@/utils/dateUtils';
import { getTaskStatusColor, getTaskStatusName, USER_STATUS_COLORS } from '@/utils/statusConstants';
import { setupService } from '@/services/setupService';
import { taskService } from '@/services/taskService';
import { notifyService } from '@/services/notifyService';
import { storageService, BUCKETS } from '@/services/storageService';
import { getSupabase } from '@/services/supabase';
import { ApexAvatar, ApexSelect, ApexTextBox } from '@/components/ui/ApexControls';

interface NewTaskDialogProps {
  isOpen: boolean;
  onClose: () => void;
  editTask?: TaskItem | null;
  duplicateFrom?: TaskItem | null;
  lockAssignedToSelf?: boolean;
}

const toInputDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const getDefaultNewTaskTimes = () => {
  const now = new Date();
  const isWknd = now.getDay() === 0 || now.getDay() === 6;
  const h = now.getHours();
  const m = now.getMinutes();
  const isMorning = h < 12 || (h === 12 && m <= 30);
  return {
    now,
    isWknd,
    startDate: toInputDate(now),
    endDate: toInputDate(endDay(now, 1, isWknd)),
    hourStart: pad2(h),
    minuteStart: pad2(m),
    hourEnd: isMorning ? '12' : '17',
    minuteEnd: '30',
  };
};

export const NewTaskDialog: React.FC<NewTaskDialogProps> = ({
  isOpen,
  onClose,
  editTask,
  duplicateFrom,
  lockAssignedToSelf = false,
}) => {
  const { projects, users, roles, userRoles, statusColors, currentUser, tasks, addTask, initData, toggleTaskHold, isAdminApp, pushToast } = useAppStore();

  const selectableProjects = useMemo(
    () => projects.filter((p) => p.layout !== 'timesheet'),
    [projects]
  );

  const [onlyCheck, setOnlyCheck] = useState(true);
  const [name, setName] = useState('');
  const [projectId, setProjectId] = useState(selectableProjects[0]?.id || '');
  const [assignedToId, setAssignedToId] = useState(currentUser.id);
  const [borrowPerson, setBorrowPerson] = useState(false);
  const [borrowReason, setBorrowReason] = useState('');
  const [pickedBorrowUserId, setPickedBorrowUserId] = useState<string | null>(null);
  const [borrowRequestId, setBorrowRequestId] = useState<string | null>(null);
  const [isBorrowPending, setIsBorrowPending] = useState(false);
  const [sessionBorrowedIds, setSessionBorrowedIds] = useState<string[]>([]);
  const [borrowLines, setBorrowLines] = useState<Record<string, string>>({});
  const [taskType, setTaskType] = useState('YYMMDD');
  const [note, setNote] = useState('');
  const [area, setArea] = useState('');

  const [startDate, setStartDate] = useState(() => getDefaultNewTaskTimes().startDate);
  const [endDate, setEndDate] = useState(() => getDefaultNewTaskTimes().endDate);
  const [dayCount, setDayCount] = useState('1');
  const [countWeekend, setCountWeekend] = useState(() => getDefaultNewTaskTimes().isWknd);
  const [hourStart, setHourStart] = useState(() => getDefaultNewTaskTimes().hourStart);
  const [minuteStart, setMinuteStart] = useState(() => getDefaultNewTaskTimes().minuteStart);
  const [hourEnd, setHourEnd] = useState(() => getDefaultNewTaskTimes().hourEnd);
  const [minuteEnd, setMinuteEnd] = useState(() => getDefaultNewTaskTimes().minuteEnd);
  const [taskTypesList, setTaskTypesList] = useState<string[]>(['YYMMDD', 'MODEL', 'DRAWING', 'CHECK', 'MTO']);
  const [projectMemberIds, setProjectMemberIds] = useState<string[] | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isFormFilesOpen, setIsFormFilesOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize / reset form when dialog opens or editTask/duplicateFrom changes
  useEffect(() => {
    if (!isOpen) return;
    const src = editTask || duplicateFrom;
    if (src) {
      setOnlyCheck(duplicateFrom ? true : Boolean(src.checkOnly));
      setName(duplicateFrom ? `${src.name}_` : src.name);
      setProjectId(src.projectId || selectableProjects[0]?.id || '');
      setAssignedToId(lockAssignedToSelf ? currentUser.id : (src.assignedToId || currentUser.id));
      setTaskType(src.folder || 'YYMMDD');
      setNote(src.detail || '');
      setArea(src.area != null ? String(src.area) : '');

      const sDate = src.plannedStart ? new Date(src.plannedStart) : new Date();
      const eDate = src.plannedEnd ? new Date(src.plannedEnd) : new Date();
      if (!isNaN(sDate.getTime())) {
        setStartDate(toInputDate(sDate));
        setHourStart(pad2(sDate.getHours()));
        setMinuteStart(pad2(sDate.getMinutes()));
      }
      if (!isNaN(eDate.getTime())) {
        setEndDate(toInputDate(eDate));
        setHourEnd(pad2(eDate.getHours()));
        setMinuteEnd(pad2(eDate.getMinutes()));
      }
      const hrs = workHours(sDate, eDate, countWeekend);
      setDayCount(String(Math.max(1, Math.round((hrs / 8) * 10) / 10)));
    } else {
      const defaults = getDefaultNewTaskTimes();
      setCountWeekend(defaults.isWknd);
      setOnlyCheck(true);
      setName('');
      setProjectId(selectableProjects[0]?.id || '');
      setAssignedToId(currentUser.id);
      setBorrowPerson(false);
      setBorrowReason('');
      setTaskType('YYMMDD');
      setNote('');
      setArea('');
      setStartDate(defaults.startDate);
      setEndDate(defaults.endDate);
      setDayCount('1');
      setHourStart(defaults.hourStart);
      setMinuteStart(defaults.minuteStart);
      setHourEnd(defaults.hourEnd);
      setMinuteEnd(defaults.minuteEnd);
    }
    setPendingFiles([]);
    setIsFormFilesOpen(false);
    setIsDraggingFiles(false);
  }, [isOpen, editTask, duplicateFrom, lockAssignedToSelf, currentUser.id, selectableProjects]);

  // Load project members for Assigned to filtering from store project.memberIds
  useEffect(() => {
    if (!isOpen || !projectId) {
      setProjectMemberIds(null);
      return;
    }
    const proj = projects.find((p) => p.id === projectId);
    setProjectMemberIds(proj?.memberIds && proj.memberIds.length > 0 ? proj.memberIds : null);
  }, [isOpen, projectId, projects]);

  const selectedUser = users.find((u) => u.id === assignedToId) || currentUser;

  // Load APEX_Task_Type filtered by selected assignee's team
  useEffect(() => {
    if (!isOpen) return;
    setupService
      .fetchTaskTypesByTeam(selectedUser?.team)
      .then((types) => {
        if (types && types.length > 0) {
          setTaskTypesList(types);
          if (!types.includes(taskType) && !editTask && !duplicateFrom) {
            setTaskType(types[0]);
          }
        }
      })
      .catch(() => {});
  }, [isOpen, selectedUser?.team]);

  // Reset borrow session state when dialog opens/closes
  useEffect(() => {
    if (!isOpen) return;
    setBorrowPerson(false);
    setBorrowReason('');
    setPickedBorrowUserId(null);
    setBorrowRequestId(null);
    setIsBorrowPending(false);
    setSessionBorrowedIds([]);
    setBorrowLines({});
  }, [isOpen]);

  // Helper matching F_Permission.NormalizeRole
  const normalizeUserRole = (u: (typeof users)[number]): string => {
    const assignedRoleIds = userRoles.filter((ur) => ur.user_id === u.id).map((ur) => ur.role_id);
    const matched = roles
      .filter((r) => assignedRoleIds.includes(r.id))
      .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
    const raw = (matched[0]?.code || matched[0]?.name || u.role || 'User').toLowerCase().replace(/\s+/g, '');
    if (raw === 'admin_app' || raw === 'adminapp') return 'adminapp';
    if (raw === 'admin') return 'admin';
    if (raw === 'leader' || raw === 'teamleader') return 'leader';
    if (raw === 'assistant') return 'assistant';
    return 'user';
  };

  // Exact port of TaskViewModel.BorrowApprover
  const resolveBorrowApprover = (borrowed: (typeof users)[number]) => {
    const teamUsers = users.filter(
      (u) =>
        (u.layout || '').toLowerCase() !== 'delete' &&
        borrowed.team &&
        u.team?.toLowerCase() === borrowed.team.toLowerCase()
    );
    const pool = teamUsers.length > 0 ? teamUsers : [borrowed];
    const leaders = pool.filter((u) => normalizeUserRole(u) === 'leader');
    const admins = pool.filter((u) => normalizeUserRole(u) === 'admin');
    const borrowedIsLeader = normalizeUserRole(borrowed) === 'leader';

    if (borrowedIsLeader && pool.length === 1) return borrowed;
    if (borrowedIsLeader) return admins[0] || null;
    if (leaders.length === 1 && admins.length === 0) return leaders[0];
    if (leaders.length >= 2) return admins[0] || null;
    return admins[0] || leaders[0] || null;
  };

  // Exact port of TaskViewModel.FillBorrowPicks + CanBorrowUser
  const borrowGroups = useMemo(() => {
    if (!borrowPerson || !projectMemberIds || projectMemberIds.length === 0) return [];
    const memberSet = new Set(projectMemberIds);
    const eligible = users
      .filter((u) => {
        if ((u.layout || '').toLowerCase() === 'delete' || u.id === currentUser.id) return false;
        if (!memberSet.has(u.id)) return false;
        const role = normalizeUserRole(u);
        if (role === 'admin' || role === 'adminapp' || role === 'assistant') return false;
        if (currentUser.team && u.team && u.team.toLowerCase() === currentUser.team.toLowerCase()) return false;
        return true;
      })
      .sort((a, b) => (a.team || '-').localeCompare(b.team || '-') || a.name.localeCompare(b.name));

    const map = new Map<string, typeof eligible>();
    eligible.forEach((u) => {
      const tName = (u.team || '-').trim() || '-';
      const arr = map.get(tName) || [];
      arr.push(u);
      map.set(tName, arr);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [borrowPerson, projectMemberIds, users, currentUser.id, currentUser.team, roles, userRoles]);

  // Realtime LiveBorrow listener while dialog is open
  useEffect(() => {
    if (!isOpen || !borrowRequestId) return;
    const supabase = getSupabase();
    const ch = supabase
      .channel(`task-borrow-${borrowRequestId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'APEX_Task_Borrow', filter: `id=eq.${borrowRequestId}` },
        (payload: any) => {
          const rec = payload.new;
          if (!rec || rec.requester_id !== currentUser.id) return;
          setIsBorrowPending(false);
          const status = String(rec.status || '').toLowerCase();
          if (status === 'approved' && rec.user_id) {
            const picked = users.find((u) => u.id === rec.user_id);
            setSessionBorrowedIds((prev) => (prev.includes(rec.user_id) ? prev : [...prev, rec.user_id]));
            setBorrowLines((prev) => ({
              ...prev,
              [rec.user_id]: `${picked?.name || '-'} — ${rec.reason || ''}`,
            }));
            setAssignedToId(rec.user_id);
            pushToast('Borrow Approved', `${picked?.name || 'User'} approved for assignment.`, 'success');
          } else if (status === 'rejected') {
            pushToast('Borrow', 'Not approved', 'error');
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [isOpen, borrowRequestId, currentUser.id, users, pushToast]);

  const handleBorrowPersonClick = async () => {
    if (!pickedBorrowUserId || isBorrowPending || !borrowReason.trim()) return;
    const pickedUser = users.find((u) => u.id === pickedBorrowUserId);
    if (!pickedUser) return;

    const approver = resolveBorrowApprover(pickedUser);
    if (!approver) {
      pushToast('Borrow', 'This team has no one who can approve the borrow.', 'error');
      return;
    }

    const reason = borrowReason.trim();
    const proj = selectableProjects.find((p) => p.id === projectId) || selectableProjects[0];
    try {
      setIsBorrowPending(true);
      const reqId = await taskService.insertTaskBorrow({
        requester_id: currentUser.id,
        user_id: pickedUser.id,
        approver_id: approver.id,
        reason,
        task_name: name.trim() || '',
        project_name: proj?.name || '',
        task_id: editTask?.id || '',
      });
      if (reqId) {
        setBorrowRequestId(reqId);
        await notifyService.insertNotify({
          send_to_id: approver.id,
          create_by_id: currentUser.id,
          kind: 'borrow',
          title: 'Borrow person',
          body: `${currentUser.name || currentUser.email} → ${pickedUser.name} — ${reason}`,
          borrow_id: reqId,
          task_id: editTask?.id || undefined,
        });
        pushToast('Borrow Sent', `Waiting approval from ${approver.name}...`, 'info');
      } else {
        setIsBorrowPending(false);
      }
    } catch (err) {
      console.error('Borrow request failed:', err);
      setIsBorrowPending(false);
      pushToast('Error', 'Could not send borrow request.', 'error');
    }
  };

  const assignableUsers = useMemo(() => {
    if (lockAssignedToSelf) return [currentUser];
    const admin = isAdminApp();
    let pool = users.filter(
      (u) =>
        (u.layout || '').toLowerCase() !== 'delete' &&
        (admin ||
          !currentUser.team ||
          u.team === currentUser.team ||
          u.id === currentUser.id ||
          sessionBorrowedIds.includes(u.id))
    );
    if (projectMemberIds && projectMemberIds.length > 0) {
      const set = new Set(projectMemberIds);
      set.add(currentUser.id);
      if (assignedToId) set.add(assignedToId);
      sessionBorrowedIds.forEach((id) => set.add(id));
      const filtered = pool.filter((u) => set.has(u.id));
      if (filtered.length > 0) pool = filtered;
    }
    return pool;
  }, [lockAssignedToSelf, sessionBorrowedIds, projectMemberIds, users, currentUser, assignedToId, isAdminApp]);

  const parsedStart = useMemo(() => {
    const h = hourStart.trim() === '' ? 8 : Number(hourStart);
    const m = minuteStart.trim() === '' ? 30 : Number(minuteStart);
    const d = new Date(`${startDate}T${pad2(isNaN(h) ? 8 : h)}:${pad2(isNaN(m) ? 30 : m)}:00`);
    return isNaN(d.getTime()) ? new Date() : d;
  }, [startDate, hourStart, minuteStart]);

  const parsedEnd = useMemo(() => {
    const h = hourEnd.trim() === '' ? 17 : Number(hourEnd);
    const m = minuteEnd.trim() === '' ? 30 : Number(minuteEnd);
    const d = new Date(`${endDate}T${pad2(isNaN(h) ? 17 : h)}:${pad2(isNaN(m) ? 30 : m)}:00`);
    return isNaN(d.getTime()) ? new Date() : d;
  }, [endDate, hourEnd, minuteEnd]);

  const computedHours = useMemo(() => workHours(parsedStart, parsedEnd, countWeekend), [parsedStart, parsedEnd, countWeekend]);

  const syncEndDateFromStart = (newStartStr: string, daysStr: string, wknd: boolean) => {
    const num = Math.max(1, parseFloat(daysStr) || 1);
    const h = hourStart.trim() === '' ? 8 : Number(hourStart);
    const m = minuteStart.trim() === '' ? 30 : Number(minuteStart);
    const s = new Date(`${newStartStr}T${pad2(isNaN(h) ? 8 : h)}:${pad2(isNaN(m) ? 30 : m)}:00`);
    if (!isNaN(s.getTime())) {
      const calculatedEnd = endDay(s, num, wknd);
      setEndDate(toInputDate(calculatedEnd));
    }
  };

  const handleDayCountChange = (val: string) => {
    setDayCount(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      const calculatedEnd = endDay(parsedStart, num, countWeekend);
      setEndDate(toInputDate(calculatedEnd));
    }
  };

  if (!isOpen) return null;

  const selectedProject = selectableProjects.find((p) => p.id === projectId) || selectableProjects[0] || projects[0];
  const assigneeCurrentTasks = tasks.filter((t) => t.assignedToId === assignedToId && t.status !== 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !selectedProject || isSaving) return;
    setIsSaving(true);

    try {
      const areaNum = area.trim() ? parseFloat(area.trim()) : undefined;
      const plannedStartIso = parsedStart.toISOString();
      const plannedEndIso = parsedEnd.toISOString();
      const deadlineText = `${pad2(parsedEnd.getHours())}:${pad2(parsedEnd.getMinutes())} ${pad2(parsedEnd.getDate())}/${pad2(parsedEnd.getMonth() + 1)}/${parsedEnd.getFullYear()}`;
      const isWeekend = parsedStart.getDay() === 0 || parsedStart.getDay() === 6;

      // Overlap busy check for non-OnlyCheck tasks
      if (!onlyCheck) {
        const overlapping = tasks.find((t) => {
          if (t.id === editTask?.id) return false;
          if (t.assignedToId !== selectedUser.id) return false;
          if (t.isDeleted || t.status === 0 || t.status === 5 || t.checkOnly) return false;
          if (!t.plannedStart || !t.plannedEnd) return false;
          const ts = new Date(t.plannedStart);
          const te = new Date(t.plannedEnd);
          return parsedStart < te && parsedEnd > ts;
        });
        if (overlapping) {
          pushToast('Busy Overlap', `${selectedUser.name} already has active task "${overlapping.name}" in this range.`, 'error');
          setIsSaving(false);
          return;
        }
      }

      if (editTask) {
        await taskService.updateTask(editTask.id, {
          name: name.trim(),
          detail: note.trim() || undefined,
          project_id: selectedProject.id,
          check_only: onlyCheck,
          assigned_to_id: selectedUser.id,
          folder: taskType,
          area: isNaN(areaNum as number) ? undefined : areaNum,
          planned_start: plannedStartIso,
          planned_end: plannedEndIso,
          hours_planned: computedHours,
          hours_ot: isWeekend || countWeekend ? computedHours : 0,
          ot_note: isWeekend || countWeekend ? 'Working on the weekend' : undefined,
          update_by_id: currentUser.id,
          borrow_info: borrowLines[selectedUser.id] || undefined,
        });
        await initData();
        pushToast('Updated', `Task "${name.trim()}" updated.`, 'success');
        onClose();
        return;
      }

      const newTask: Omit<TaskItem, 'id'> = {
        name: name.trim(),
        detail: note.trim() || undefined,
        projectId: selectedProject.id,
        projectName: selectedProject.name,
        projectKey: selectedProject.key,
        parentId: duplicateFrom?.id || undefined,
        checkOnly: onlyCheck,
        assignedToId: selectedUser.id,
        assignedToName: selectedUser.name,
        assignedToInitials: selectedUser.initials,
        assignedToColor: selectedUser.color,
        assignedById: currentUser.id,
        assignedByName: currentUser.name,
        status: 1,
        statusName: 'New',
        folder: taskType,
        area: isNaN(areaNum as number) ? undefined : areaNum,
        plannedStart: plannedStartIso,
        plannedEnd: plannedEndIso,
        hoursPlanned: computedHours,
        hoursReport: computedHours,
        hoursOt: isWeekend || countWeekend ? computedHours : 0,
        otNote: isWeekend || countWeekend ? 'Working on the weekend' : undefined,
        deadlineText,
        progress: 0,
        performance: 0,
        fileCount: pendingFiles.length,
        chatCount: 0,
        hasLike: false,
        isHeld: false,
        borrowInfo: borrowLines[selectedUser.id] || undefined,
      };

      const createdId = await addTask(newTask);

      if (createdId) {
        for (const f of pendingFiles) {
          try {
            const storageKey = `tasks/${createdId}/${Date.now()}_${f.name}`;
            await storageService.uploadFile(BUCKETS.TASK_FILE, storageKey, f);
            await taskService.insertTaskFile(createdId, f.name, storageKey, 'New');
          } catch (err) {
            console.error('Upload task attachment failed:', err);
          }
        }
      }

      onClose();
    } catch (err) {
      console.error('Save task error:', err);
      pushToast('Error', 'Could not save task.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDialogDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDraggingFiles(true);
    }
  };

  const handleDialogDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDraggingFiles) {
      setIsDraggingFiles(true);
    }
  };

  const handleDialogDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDraggingFiles(false);
    }
  };

  const handleDialogDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFiles(false);
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length > 0) {
      setPendingFiles((prev) => [...prev, ...dropped]);
    }
  };

  return (
    <div
      onDragEnter={handleDialogDragEnter}
      onDragOver={handleDialogDragOver}
      onDragLeave={handleDialogDragLeave}
      onDrop={handleDialogDrop}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none"
    >
      <div className="flex items-stretch space-x-3 max-w-[96vw] max-h-[92vh]">
        {borrowPerson && (
          <div className="w-[300px] bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-3 flex flex-col max-h-[92vh]">
            <div className="flex-1 overflow-y-auto pr-1 space-y-3">
              {borrowGroups.length === 0 ? (
                <div className="text-xs text-[#9A9A9A] text-center py-8">
                  No eligible members from other teams in this project.
                </div>
              ) : (
                borrowGroups.map(([teamName, teamMembers]) => (
                  <div key={teamName}>
                    <div className="text-[12px] font-semibold text-[#1F1F1F] dark:text-[#F3F3F3] mt-1 mb-1">
                      {teamName}
                    </div>
                    <div className="space-y-1.5">
                      {teamMembers.map((u) => {
                        const isPicked = pickedBorrowUserId === u.id;
                        const isPendingRow = isBorrowPending && isPicked;
                        const isDel = (u.layout || '').toLowerCase() === 'delete';
                        const isBusy = u.isOnline && tasks.some((t) => t.assignedToId === u.id && (t.status === 2 || t.status === 4));
                        const stKey = isDel ? 'Delete' : !u.isOnline ? 'Offline' : isBusy ? 'Busy' : 'Free';
                        const customSt = statusColors.find((c) => c.category === 'user' && c.status.toLowerCase() === stKey.toLowerCase());
                        const dotColor = customSt?.hex || USER_STATUS_COLORS[stKey] || '#607D8B';
                        return (
                          <div key={u.id} className="flex items-center justify-between space-x-2">
                            <label className="flex items-center space-x-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isPicked}
                                disabled={isBorrowPending}
                                onChange={(e) => setPickedBorrowUserId(e.target.checked ? u.id : null)}
                                className="w-4 h-4 shrink-0"
                              />
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={30} />
                              <span className="text-[12px] truncate">{u.name}</span>
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotColor }} title={stKey} />
                            </label>
                            {isPendingRow && (
                              <span className="w-4 h-4 border-2 border-[#2FD25F] border-t-transparent rounded-full animate-spin shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 mt-2 border-t border-[#E5E5E5] dark:border-[#4E4E4E] space-y-2">
              <ApexTextBox
                value={borrowReason}
                onChange={setBorrowReason}
                hint="Reason"
                className="w-full"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!pickedBorrowUserId || isBorrowPending || !borrowReason.trim()}
                  onClick={handleBorrowPersonClick}
                  className="px-3 h-[30px] rounded-[4px] bg-[#1A1A1A] dark:bg-white text-white dark:text-[#1F1F1F] text-[12px] font-medium disabled:opacity-35"
                >
                  {isBorrowPending ? 'Waiting...' : 'Borrow person'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div
          className={`bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border ${
            isDraggingFiles
              ? 'border-[#1A1A1A] dark:border-white ring-2 ring-[#1A1A1A]/30 dark:ring-white/30'
              : 'border-[#D4D4D4] dark:border-[#6A6A6A]'
          } p-6 w-[648px] max-w-[95vw] max-h-[92vh] overflow-y-auto relative`}
        >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-500 hover:text-black dark:hover:text-white transition-colors"
        >
          <X size={18} />
        </button>

        <div className="grid grid-cols-2 gap-8">
          {/* Left Column: Form */}
          <form onSubmit={handleSubmit} className="flex flex-col space-y-3.5">
            <h2 className="text-base font-semibold text-black dark:text-white">
              {editTask ? 'Edit Task' : duplicateFrom ? 'Duplicate Task' : 'New Task'}
            </h2>

            <label className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyCheck}
                onChange={(e) => setOnlyCheck(e.target.checked)}
                className="w-4 h-4 rounded border-gray-400 text-black cursor-pointer"
              />
              <span className="text-[12px] text-gray-800 dark:text-gray-200">Only Check</span>
            </label>

            <div>
              <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] focus:outline-none focus:border-gray-600 uppercase"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Project</label>
              <ApexSelect
                value={projectId}
                searchable
                itemVariant="card"
                onChange={setProjectId}
                options={selectableProjects.map((p) => ({
                  value: p.id,
                  label: p.key ? `${p.key} - ${p.name}` : p.name,
                }))}
                renderOption={(opt) => {
                  const p = selectableProjects.find((x) => x.id === opt.value);
                  return (
                    <div className="flex items-center space-x-2 min-w-0">
                      <ApexAvatar
                        src={p?.image}
                        name={p?.name}
                        initials={p?.badge || p?.key?.slice(0, 2)}
                        color={p?.color || '#16A34A'}
                        size={30}
                      />
                      <span className="truncate">{opt.label}</span>
                    </div>
                  );
                }}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-gray-700 dark:text-gray-300">Assigned to</label>
                {!editTask && !lockAssignedToSelf && (
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={borrowPerson}
                      onChange={(e) => setBorrowPerson(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-gray-400 text-black cursor-pointer"
                    />
                    <span className="text-[11px] text-gray-700 dark:text-gray-300">Borrow person</span>
                  </label>
                )}
              </div>
              <ApexSelect
                value={assignedToId}
                disabled={lockAssignedToSelf}
                searchable
                itemVariant="card"
                onChange={setAssignedToId}
                options={assignableUsers.map((u) => ({
                  value: u.id,
                  label: u.name,
                  searchText: `${u.name} ${u.team || ''}`,
                }))}
                renderOption={(opt) => {
                  const u = assignableUsers.find((x) => x.id === opt.value);
                  return (
                    <div className="flex items-center space-x-2 min-w-0">
                      <ApexAvatar src={u?.avatar} name={u?.name} initials={u?.initials} color={u?.color} size={30} />
                      <span className="truncate">{opt.label}</span>
                    </div>
                  );
                }}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Task type</label>
              <ApexSelect
                value={taskType}
                onChange={setTaskType}
                options={taskTypesList.map((t) => ({ value: t, label: t }))}
              />
            </div>

            <div className="flex space-x-2">
              <div className="flex-1">
                <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Note</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] focus:outline-none focus:border-gray-600"
                />
              </div>
              <div className="w-[80px]">
                <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Area (m2)</label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full h-[30px] px-2 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] text-center focus:outline-none focus:border-gray-600"
                />
              </div>
            </div>

            {/* Plan: Date & Time pickers */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-gray-700 dark:text-gray-300">Plan</label>
                <div className="flex items-center space-x-3">
                  <label className="flex items-center space-x-1 text-[10px] text-gray-600 dark:text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={countWeekend}
                      onChange={(e) => {
                        const wk = e.target.checked;
                        setCountWeekend(wk);
                        syncEndDateFromStart(startDate, dayCount, wk);
                      }}
                      className="w-3 h-3"
                    />
                    <span>Weekend</span>
                  </label>
                  <span className="text-[10px] font-semibold text-blue-600">{computedHours.toFixed(1)}h</span>
                </div>
              </div>
              <div className="grid grid-cols-[1fr,56px,1fr] gap-2 items-center mb-2">
                <div className="relative">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      syncEndDateFromStart(e.target.value, dayCount, countWeekend);
                    }}
                    className="w-full h-[30px] px-2 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none focus:border-gray-600"
                  />
                </div>
                <div className="relative">
                  <span className="absolute -top-2 left-2 px-1 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">
                    Day
                  </span>
                  <input
                    type="text"
                    value={dayCount}
                    onChange={(e) => handleDayCountChange(e.target.value)}
                    className="w-full h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none focus:border-gray-600"
                  />
                </div>
                <div className="relative">
                  <input
                    type="date"
                    value={endDate}
                    disabled
                    className="w-full h-[30px] px-2 border border-gray-300 dark:border-[#6A6A6A] bg-gray-50 dark:bg-[#222] text-gray-500 rounded-[4px] text-[11px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex space-x-1">
                  <div className="relative flex-1">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">HH</span>
                    <input
                      type="text"
                      value={hourStart}
                      onChange={(e) => setHourStart(e.target.value)}
                      className="w-full h-[30px] text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                  <div className="relative flex-1">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">MM</span>
                    <input
                      type="text"
                      value={minuteStart}
                      onChange={(e) => setMinuteStart(e.target.value)}
                      className="w-full h-[30px] text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex space-x-1">
                  <div className="relative flex-1">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">HH</span>
                    <input
                      type="text"
                      value={hourEnd}
                      onChange={(e) => setHourEnd(e.target.value)}
                      className="w-full h-[30px] text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                  <div className="relative flex-1">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium">MM</span>
                    <input
                      type="text"
                      value={minuteEnd}
                      onChange={(e) => setMinuteEnd(e.target.value)}
                      className="w-full h-[30px] text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Form Actions */}
            <div className="flex items-center justify-between pt-2">
              <div className="relative flex items-center space-x-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => setPendingFiles((prev) => [...prev, ...Array.from(e.target.files || [])])}
                />
                <button
                  type="button"
                  onClick={() => setIsFormFilesOpen((v) => !v)}
                  className="relative w-[30px] h-[30px] rounded-[4px] border border-[#EDEDED] dark:border-[#1F1F1F] flex items-center justify-center hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3] transition-colors"
                  title="Files (Drag & drop anywhere on dialog)"
                >
                  <Paperclip size={16} />
                  {pendingFiles.length > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#C2410C] dark:bg-[#FB923C] text-white dark:text-[#111111] text-[8px] font-bold flex items-center justify-center">
                      {pendingFiles.length}
                    </span>
                  )}
                </button>

                {isFormFilesOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsFormFilesOpen(false)} />
                    <div className="absolute left-0 bottom-9 z-50 w-[300px] min-h-[180px] max-h-[320px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-2 flex flex-col justify-between">
                      <div className="flex-1 overflow-y-auto space-y-1">
                        {pendingFiles.length === 0 ? (
                          <div className="text-[11px] text-[#9A9A9A] text-center py-8">
                            Drag &amp; drop files onto dialog or click Add
                          </div>
                        ) : (
                          pendingFiles.map((f, idx) => (
                            <div key={`${f.name}-${idx}`} className="flex items-center justify-between text-xs px-1.5 py-1 rounded-[4px] hover:bg-[#D0D0D0]/40 dark:hover:bg-[#4E4E4E]/40">
                              <span className="truncate flex-1 pr-2">{f.name}</span>
                              <button
                                type="button"
                                onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-[#9A9A9A] hover:text-red-500 shrink-0"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5E5] dark:border-[#4E4E4E]">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 h-[30px] rounded-[4px] bg-[#1A1A1A] dark:bg-white text-white dark:text-[#1F1F1F] text-xs font-medium"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 h-[30px] rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] text-[12px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!name.trim() || isSaving}
                  className={`px-5 h-[30px] rounded-[4px] text-[12px] font-medium transition-colors ${
                    name.trim() && !isSaving
                      ? 'bg-[#1A1A1A] hover:bg-[#2A2A2A] text-white shadow-sm'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </form>

          {/* Right Column: Current Tasks Panel */}
          <div className="flex flex-col border-l border-gray-200 dark:border-[#4E4E4E] pl-6">
            <span className="text-[12px] font-medium text-gray-500 mb-3">
              Current tasks ({assigneeCurrentTasks.length})
            </span>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[460px]">
              {assigneeCurrentTasks.length === 0 ? (
                <div className="text-[12px] text-gray-400 italic py-8 text-center">
                  No active tasks for {selectedUser.name}
                </div>
              ) : (
                assigneeCurrentTasks.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 bg-gray-50 dark:bg-[#2A2A2A] border border-gray-200 dark:border-[#4E4E4E] rounded-[4px] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-gray-800 dark:text-gray-100 truncate">{t.name}</div>
                      <button
                        type="button"
                        onClick={() => toggleTaskHold(t.id)}
                        className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 shrink-0"
                        title={t.status === 5 ? 'Resume' : 'Hold'}
                      >
                        {t.status === 5 ? <Play size={12} /> : <Pause size={12} />}
                      </button>
                    </div>
                    <div className="text-[11px] text-gray-500 truncate">{t.projectName}</div>
                    <div className="flex items-center justify-between text-[10px] pt-0.5">
                      <span
                        className="px-1.5 py-0.5 rounded text-white font-semibold"
                        style={{ backgroundColor: getTaskStatusColor(t.status) }}
                      >
                        {getTaskStatusName(t.status)}
                      </span>
                      <span className="text-gray-400">{t.deadlineText}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
