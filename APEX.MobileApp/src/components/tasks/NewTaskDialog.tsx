import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X, Calendar, Paperclip, ChevronDown, Pause, Play } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { TaskItem } from '@/types';
import { workHours, endDay, startDay, addWorkHours, subtractWorkHours } from '@/utils/dateUtils';
import { getTaskStatusColor, getTaskStatusName, USER_STATUS_COLORS } from '@/utils/statusConstants';
import { isEngineerTeam, isPtReoTeam, isModelingTeam } from '@/utils/permissionUtils';
import { setupService } from '@/services/setupService';
import { taskService } from '@/services/taskService';
import { uploadTaskFilesWithWorkflow } from '@/services/taskFileWorkflow';
import { timesheetService, TimeSheetTypeOption, isLeaveTimeSheetType } from '@/services/timesheetService';
import { notifyService } from '@/services/notifyService';
import { storageService, BUCKETS } from '@/services/storageService';
import { getSupabase } from '@/services/supabase';
import { ApexActionButton, ApexAvatar, ApexSelect, ApexTextBox } from '@/components/ui/ApexControls';

interface NewTaskDialogProps {
  isOpen: boolean;
  onClose: () => void;
  editTask?: TaskItem | null;
  duplicateFrom?: TaskItem | null;
  lockAssignedToSelf?: boolean;
  compactVertical?: boolean;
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
  compactVertical = false,
}) => {
  const { projects, users, roles, userRoles, statusColors, currentUser, tasks, addTask, initData, toggleTaskHold, recalcOptionBudget, isAdminApp, can, pushToast } = useAppStore();

  const isModeling = useMemo(() => isModelingTeam(currentUser.team), [currentUser.team]);

  const selectableProjects = useMemo(
    () =>
      projects.filter((p) => {
        if (p.id === editTask?.projectId) return true;
        if (p.layout === 'timesheet' || p.layout === 'delete') return false;
        const st = (p.status || 'active').toLowerCase();
        if (st === 'deactivate' || st === 'archive') return false;
        return true;
      }),
    [projects, editTask?.projectId]
  );

  const [onlyCheck, setOnlyCheck] = useState(true);
  const [name, setName] = useState('');
  const [zoneBuilding, setZoneBuilding] = useState('');
  const [level, setLevel] = useState('');
  const [projectId, setProjectId] = useState(selectableProjects[0]?.id || '');
  const [optionType, setOptionType] = useState<'new_design' | 'variation' | 'none'>('new_design');
  const [etaDate, setEtaDate] = useState('');
  const [etaHour, setEtaHour] = useState('17');
  const [etaMinute, setEtaMinute] = useState('30');
  const [assignedToId, setAssignedToId] = useState(currentUser.id);
  const [borrowPerson, setBorrowPerson] = useState(false);
  const [borrowReason, setBorrowReason] = useState('');
  const [pickedBorrowUserId, setPickedBorrowUserId] = useState<string | null>(null);
  const [borrowRequestId, setBorrowRequestId] = useState<string | null>(null);
  const [isBorrowPending, setIsBorrowPending] = useState(false);
  const [sessionBorrowedIds, setSessionBorrowedIds] = useState<string[]>([]);
  const [borrowLines, setBorrowLines] = useState<Record<string, string>>({});
  const [taskType, setTaskType] = useState('YYMMDD');
  const [timesheetTypeId, setTimesheetTypeId] = useState('');
  const [timesheetTypeOptions, setTimesheetTypeOptions] = useState<TimeSheetTypeOption[]>([]);
  const [note, setNote] = useState('');
  const [area, setArea] = useState('');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [dayCount, setDayCount] = useState('1');
  const [countWeekend, setCountWeekend] = useState(false);
  const [hourStart, setHourStart] = useState('');
  const [minuteStart, setMinuteStart] = useState('');
  const [hourEnd, setHourEnd] = useState('');
  const [minuteEnd, setMinuteEnd] = useState('');
  const [hoursInput, setHoursInput] = useState('');
  const [taskTypesList, setTaskTypesList] = useState<string[]>(['YYMMDD', 'MODEL', 'DRAWING', 'CHECK', 'MTO']);
  const [projectMemberIds, setProjectMemberIds] = useState<string[] | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [fileUploadStates, setFileUploadStates] = useState<
    Record<number, { stage: 'pending' | 'uploading' | 'syncing_db' | 'syncing_nas' | 'done' | 'error'; pct: number; error?: string }>
  >({});
  const [ccUserIds, setCcUserIds] = useState<string[]>([]);
  const [isCcOpen, setIsCcOpen] = useState(false);
  const [ccSearch, setCcSearch] = useState('');
  const [isFormFilesOpen, setIsFormFilesOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ccDropdownRef = useRef<HTMLDivElement>(null);

  // Leader+ candidates for CC combobox (rank >= 30 or role.can_cc === true)
  const ccCandidates = useMemo(() => {
    const leaderRoleIds = new Set(
      roles
        .filter((r) => Boolean(r.can_cc) || Number((r as any).rank ?? 0) >= 30)
        .map((r) => r.id)
    );
    const leaderUserIds = new Set(
      userRoles.filter((ur) => leaderRoleIds.has(ur.role_id)).map((ur) => ur.user_id)
    );
    return users
      .filter((u) => (u.layout || '').toLowerCase() !== 'delete' && u.id !== currentUser.id && u.id !== assignedToId && leaderUserIds.has(u.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, roles, userRoles, currentUser.id, assignedToId]);

  const ccFiltered = useMemo(() => {
    const q = ccSearch.trim().toLowerCase();
    return q
      ? ccCandidates.filter((u) => u.name.toLowerCase().includes(q) || (u.team || '').toLowerCase().includes(q))
      : ccCandidates;
  }, [ccCandidates, ccSearch]);

  useEffect(() => {
    if (!isCcOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (ccDropdownRef.current && !ccDropdownRef.current.contains(e.target as Node)) {
        setIsCcOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [isCcOpen]);

  // Initialize / reset form when dialog opens or editTask/duplicateFrom changes
  useEffect(() => {
    if (!isOpen) return;
    const src = editTask || duplicateFrom;
    if (src) {
      setOnlyCheck(duplicateFrom ? true : Boolean(src.checkOnly));
      setName(duplicateFrom ? `${src.name}_` : src.name);
      setZoneBuilding(src.zoneBuilding || '');
      setLevel(src.level || '');
      const targetProjId = src.projectId || selectableProjects[0]?.id || '';
      setProjectId(targetProjId);
      const targetProj = projects.find((p) => p.id === targetProjId);
      const matchedOpt = targetProj?.options?.find((o) => o.id === src.optionId);
      setOptionType(matchedOpt?.optionType || (src.optionId ? 'new_design' : 'none'));
      if (src.eta) {
        const etaDt = new Date(src.eta);
        if (!isNaN(etaDt.getTime())) {
          setEtaDate(toInputDate(etaDt));
          setEtaHour(pad2(etaDt.getHours()));
          setEtaMinute(pad2(etaDt.getMinutes()));
        } else {
          setEtaDate('');
          setEtaHour('17');
          setEtaMinute('30');
        }
      } else {
        setEtaDate('');
        setEtaHour('17');
        setEtaMinute('30');
      }
      setAssignedToId(lockAssignedToSelf ? currentUser.id : (src.assignedToId || currentUser.id));
      setTaskType(src.folder || 'YYMMDD');
      setTimesheetTypeId(src.timesheetTypeId || '');
      setNote(src.detail || '');
      setArea(src.area != null ? String(src.area) : '');

      const sDate = src.plannedStart ? new Date(src.plannedStart) : null;
      const eDate = src.plannedEnd ? new Date(src.plannedEnd) : null;
      const validS = sDate && !isNaN(sDate.getTime()) ? sDate : null;
      const validE = eDate && !isNaN(eDate.getTime()) ? eDate : null;
      if (validS) {
        setStartDate(toInputDate(validS));
        setHourStart(pad2(validS.getHours()));
        setMinuteStart(pad2(validS.getMinutes()));
      } else {
        setStartDate('');
        setHourStart('');
        setMinuteStart('');
      }
      if (validE) {
        setEndDate(toInputDate(validE));
        setHourEnd(pad2(validE.getHours()));
        setMinuteEnd(pad2(validE.getMinutes()));
      } else {
        setEndDate('');
        setHourEnd('');
        setMinuteEnd('');
      }
      if (validS && validE) {
        const hrs = workHours(validS, validE, countWeekend);
        setHoursInput(src.hoursPlanned ? String(src.hoursPlanned) : '');
        setDayCount(String(Math.max(1, Math.round((hrs / 8) * 10) / 10)));
      } else {
        setHoursInput(src.hoursPlanned ? String(src.hoursPlanned) : '');
        setDayCount('1');
      }
    } else {
      const now = new Date();
      setCountWeekend(now.getDay() === 0 || now.getDay() === 6);
      setOnlyCheck(true);
      setName('');
      setZoneBuilding('');
      setLevel('');
      const firstProj = selectableProjects[0];
      setProjectId(firstProj?.id || '');
      const ndOpt = firstProj?.options?.find((o) => o.optionType === 'new_design');
      const varOpt = firstProj?.options?.find((o) => o.optionType === 'variation');
      if (ndOpt?.status === 'deactivate' && varOpt?.status === 'deactivate') {
        setOptionType('none');
      } else if (ndOpt?.status === 'deactivate' && varOpt?.status !== 'deactivate') {
        setOptionType('variation');
      } else {
        setOptionType('new_design');
      }
      setEtaDate('');
      setEtaHour('17');
      setEtaMinute('30');
      const engMemberOnly = isEngineerTeam(currentUser.team) && !can('can_assign') && !isAdminApp();
      const firstPtReo = engMemberOnly
        ? users.find((u) => (u.layout || '').toLowerCase() !== 'delete' && isPtReoTeam(u.team))
        : undefined;
      setAssignedToId(firstPtReo?.id || currentUser.id);
      setBorrowPerson(false);
      setBorrowReason('');
      setTaskType('YYMMDD');
      setTimesheetTypeId('');
      setNote('');
      setArea('');
      setStartDate('');
      setEndDate('');
      setDayCount('1');
      setHourStart('');
      setMinuteStart('');
      setHourEnd('');
      setMinuteEnd('');
      setHoursInput('');
    }
    setPendingFiles([]);
    setFileUploadStates({});
    setCcSearch('');
    setIsCcOpen(false);
    if (editTask) {
      taskService
        .fetchTaskSharesByTask(editTask.id)
        .then((rows) => {
          setCcUserIds(rows.filter((r) => r.isReadOnly && r.message === 'CC').map((r) => r.userId));
        })
        .catch(() => setCcUserIds([]));
    } else {
      setCcUserIds([]);
    }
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

  // Load APEX_TimeSheetType for Task type (only types with showInTask enabled, referencing by UUID id)
  useEffect(() => {
    if (!isOpen) return;
    timesheetService
      .fetchTimeSheetTypes()
      .then((list) => {
        const taskTypes = list.filter((t) => t.showInTask);
        setTimesheetTypeOptions(taskTypes);
      })
      .catch(() => {});
  }, [isOpen]);

  // Filter Task types to only those assigned to the target team
  const filteredTimesheetTypes = useMemo(() => {
    const targetTeam = (selectedUser?.team || currentUser.team || '').trim().toLowerCase();
    const matched = targetTeam
      ? timesheetTypeOptions.filter((t) =>
          (t.teams || []).some((tm) => tm.trim().toLowerCase() === targetTeam)
        )
      : timesheetTypeOptions;
    // Keep existing selected option when editing a task whose type was later re-teamed
    if (timesheetTypeId && !matched.some((t) => t.id === timesheetTypeId)) {
      const existing = timesheetTypeOptions.find((t) => t.id === timesheetTypeId);
      if (existing) return [existing, ...matched];
    }
    return matched;
  }, [timesheetTypeOptions, selectedUser?.team, currentUser.team, timesheetTypeId]);

  useEffect(() => {
    if (!isOpen) return;
    if (filteredTimesheetTypes.length > 0 && !filteredTimesheetTypes.some((t) => t.id === timesheetTypeId)) {
      if (!editTask && !duplicateFrom) {
        setTimesheetTypeId(filteredTimesheetTypes[0].id);
      }
    }
  }, [isOpen, filteredTimesheetTypes, timesheetTypeId, editTask, duplicateFrom]);

  // Load APEX_Task_Type (Folder type) filtered by selected assignee's team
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

  // Dynamic role helpers driven by APEX_Role checkboxes & rank (no hard-coded role names!)
  const getUserMaxRank = (u: (typeof users)[number]): number => {
    const assignedRoleIds = userRoles.filter((ur) => ur.user_id === u.id).map((ur) => ur.role_id);
    const matched = roles.filter((r) => assignedRoleIds.includes(r.id));
    if (matched.length === 0) return 0;
    return Math.max(...matched.map((r) => r.rank ?? 0));
  };

  const userHasFlag = (u: (typeof users)[number], flag: 'can_be_borrowed' | 'can_approve_borrow' | 'notify_task_edit'): boolean => {
    const assignedRoleIds = userRoles.filter((ur) => ur.user_id === u.id).map((ur) => ur.role_id);
    const matched = roles.filter((r) => assignedRoleIds.includes(r.id));
    if (matched.length === 0) {
      return flag === 'can_be_borrowed';
    }
    return matched.some((r) => Boolean(r[flag]));
  };

  // Pick direct superior in same team with can_approve_borrow & higher rank; else highest-rank approver overall
  const resolveBorrowApprover = (borrowed: (typeof users)[number]) => {
    const active = users.filter((u) => (u.layout || '').toLowerCase() !== 'delete');
    const borrowedRank = getUserMaxRank(borrowed);
    const sameTeam = active.filter(
      (u) => borrowed.team && u.team?.toLowerCase() === borrowed.team.toLowerCase()
    );

    const teamSuperiors = sameTeam
      .filter((u) => u.id !== borrowed.id && userHasFlag(u, 'can_approve_borrow') && getUserMaxRank(u) > borrowedRank)
      .sort((a, b) => getUserMaxRank(a) - getUserMaxRank(b));
    if (teamSuperiors.length > 0) return teamSuperiors[0];

    const anyHigherApprovers = active
      .filter((u) => u.id !== borrowed.id && userHasFlag(u, 'can_approve_borrow') && getUserMaxRank(u) > borrowedRank)
      .sort((a, b) => getUserMaxRank(b) - getUserMaxRank(a));
    if (anyHigherApprovers.length > 0) return anyHigherApprovers[0];

    const fallbackApprovers = active
      .filter((u) => u.id !== borrowed.id && userHasFlag(u, 'can_approve_borrow'))
      .sort((a, b) => getUserMaxRank(b) - getUserMaxRank(a));
    return fallbackApprovers[0] || null;
  };

  // Dynamic Borrow candidate list driven by can_be_borrowed checkbox in APEX_Role
  const borrowGroups = useMemo(() => {
    if (!borrowPerson || !projectMemberIds || projectMemberIds.length === 0) return [];
    const memberSet = new Set(projectMemberIds);
    const eligible = users
      .filter((u) => {
        if ((u.layout || '').toLowerCase() === 'delete' || u.id === currentUser.id) return false;
        if (!memberSet.has(u.id)) return false;
        if (!userHasFlag(u, 'can_be_borrowed')) return false;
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
    const canAssignAll = can('can_assign');
    const engTeam = isEngineerTeam(currentUser.team);
    let pool = users.filter((u) => {
      if ((u.layout || '').toLowerCase() === 'delete') return false;
      if (admin || !currentUser.team) return true;
      if (engTeam && !canAssignAll) {
        return isPtReoTeam(u.team) || sessionBorrowedIds.includes(u.id);
      }
      return (
        u.team === currentUser.team ||
        (engTeam && isPtReoTeam(u.team)) ||
        u.id === currentUser.id ||
        sessionBorrowedIds.includes(u.id)
      );
    });
    if (projectMemberIds && projectMemberIds.length > 0) {
      const set = new Set(projectMemberIds);
      if (!engTeam || canAssignAll || admin) set.add(currentUser.id);
      if (assignedToId) set.add(assignedToId);
      sessionBorrowedIds.forEach((id) => set.add(id));
      const filtered = pool.filter((u) => set.has(u.id));
      if (filtered.length > 0) pool = filtered;
    }
    return pool;
  }, [lockAssignedToSelf, sessionBorrowedIds, projectMemberIds, users, currentUser, assignedToId, isAdminApp, can]);

  const buildDate = (dateStr: string, hStr: string, mStr: string, defH: number, defM: number): Date | null => {
    if (!dateStr.trim()) return null;
    const h = hStr.trim() === '' ? defH : Number(hStr);
    const m = mStr.trim() === '' ? defM : Number(mStr);
    const d = new Date(`${dateStr}T${pad2(isNaN(h) ? defH : h)}:${pad2(isNaN(m) ? defM : m)}:00`);
    return isNaN(d.getTime()) ? null : d;
  };

  const parsedStart = useMemo(() => buildDate(startDate, hourStart, minuteStart, 8, 30), [startDate, hourStart, minuteStart]);
  const parsedEnd = useMemo(() => buildDate(endDate, hourEnd, minuteEnd, 17, 30), [endDate, hourEnd, minuteEnd]);

  const computedHours = useMemo(() => {
    const manual = parseFloat(hoursInput);
    return !isNaN(manual) && manual > 0 ? manual : 0;
  }, [hoursInput]);

  const parseHHMM = (hh: string, mm: string): { h: number; m: number } | null => {
    if (hh.trim() === '') return null;
    const h = Number(hh);
    const m = mm.trim() === '' ? 0 : Number(mm);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return { h, m };
  };

  const applyDatesFromStart = (sDate: string, dStr: string, wk: boolean) => {
    const days = parseFloat(dStr);
    if (!sDate.trim() || isNaN(days) || days <= 0) return;
    const base = new Date(`${sDate}T08:30:00`);
    if (isNaN(base.getTime())) return;
    const ed = endDay(base, Math.ceil(days), wk);
    setEndDate(toInputDate(ed));
  };

  const applyDatesFromEnd = (eDate: string, dStr: string, wk: boolean) => {
    const days = parseFloat(dStr);
    if (!eDate.trim() || isNaN(days) || days <= 0) return;
    const base = new Date(`${eDate}T17:30:00`);
    if (isNaN(base.getTime())) return;
    const sd = startDay(base, Math.ceil(days), wk);
    setStartDate(toInputDate(sd));
  };

  const applyTimeFromStart = (hStr: string, mStr: string, hrsStr: string, wk: boolean) => {
    const hrs = parseFloat(hrsStr);
    if (isNaN(hrs) || hrs <= 0) return;
    const parsed = parseHHMM(hStr, mStr);
    if (!parsed) return;
    const baseDay = startDate.trim() || toInputDate(new Date());
    const base = new Date(`${baseDay}T${pad2(parsed.h)}:${pad2(parsed.m)}:00`);
    if (isNaN(base.getTime())) return;
    const res = addWorkHours(base, hrs, wk);
    setHourEnd(pad2(res.getHours()));
    setMinuteEnd(pad2(res.getMinutes()));
  };

  const applyTimeFromEnd = (hStr: string, mStr: string, hrsStr: string, wk: boolean) => {
    const hrs = parseFloat(hrsStr);
    if (isNaN(hrs) || hrs <= 0) return;
    const parsed = parseHHMM(hStr, mStr);
    if (!parsed) return;
    const baseDay = endDate.trim() || toInputDate(new Date());
    const base = new Date(`${baseDay}T${pad2(parsed.h)}:${pad2(parsed.m)}:00`);
    if (isNaN(base.getTime())) return;
    const res = subtractWorkHours(base, hrs, wk);
    setHourStart(pad2(res.getHours()));
    setMinuteStart(pad2(res.getMinutes()));
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    applyDatesFromStart(val, dayCount, countWeekend);
  };

  const handleEndDateChange = (val: string) => {
    setEndDate(val);
    applyDatesFromEnd(val, dayCount, countWeekend);
  };

  const handleDayCountChange = (val: string) => {
    setDayCount(val);
    const days = parseFloat(val);
    if (isNaN(days) || days <= 0) return;
    if (startDate.trim()) applyDatesFromStart(startDate, val, countWeekend);
    else if (endDate.trim()) applyDatesFromEnd(endDate, val, countWeekend);
  };

  const handleStartTimeChange = (nextH: string, nextM: string) => {
    setHourStart(nextH);
    setMinuteStart(nextM);
    applyTimeFromStart(nextH, nextM, hoursInput, countWeekend);
  };

  const handleEndTimeChange = (nextH: string, nextM: string) => {
    setHourEnd(nextH);
    setMinuteEnd(nextM);
    applyTimeFromEnd(nextH, nextM, hoursInput, countWeekend);
  };

  const handleHoursInputChange = (val: string) => {
    setHoursInput(val);
    const hrs = parseFloat(val);
    if (isNaN(hrs) || hrs <= 0) return;
    if (parseHHMM(hourStart, minuteStart)) {
      applyTimeFromStart(hourStart, minuteStart, val, countWeekend);
    } else if (parseHHMM(hourEnd, minuteEnd)) {
      applyTimeFromEnd(hourEnd, minuteEnd, val, countWeekend);
    }
  };

  const syncEndDateFromStart = (newStartStr: string, daysStr: string, wknd: boolean) => {
    if (newStartStr.trim()) applyDatesFromStart(newStartStr, daysStr, wknd);
    else if (endDate.trim()) applyDatesFromEnd(endDate, daysStr, wknd);
  };

  const selectedProject = selectableProjects.find((p) => p.id === projectId) || selectableProjects[0] || projects[0];
  const newDesignOption = useMemo(
    () => selectedProject?.options?.find((o) => o.optionType === 'new_design'),
    [selectedProject]
  );
  const variationOption = useMemo(
    () => selectedProject?.options?.find((o) => o.optionType === 'variation'),
    [selectedProject]
  );
  const selectedOption =
    optionType === 'none' ? undefined : optionType === 'variation' ? variationOption : newDesignOption;

  // Auto-switch optionType if the currently chosen option is deactivated on the newly selected project
  useEffect(() => {
    if (!isOpen || !selectedProject || optionType === 'none') return;
    if (optionType === 'new_design' && newDesignOption?.status === 'deactivate') {
      setOptionType(variationOption?.status !== 'deactivate' ? 'variation' : 'none');
    } else if (optionType === 'variation' && variationOption?.status === 'deactivate') {
      setOptionType(newDesignOption?.status !== 'deactivate' ? 'new_design' : 'none');
    }
  }, [isOpen, selectedProject, optionType, newDesignOption?.status, variationOption?.status]);

  // Direct parent task (only when creating child via duplicateFrom or editing a direct child task)
  const directParentTask = useMemo(() => {
    if (duplicateFrom) return duplicateFrom;
    if (editTask?.parentId) return tasks.find((t) => t.id === editTask.parentId) || null;
    return null;
  }, [duplicateFrom, editTask?.parentId, tasks]);

  const parentBudgetInfo = useMemo(() => {
    const parentBudget = directParentTask?.hoursPlanned ?? 0;
    if (!directParentTask || parentBudget <= 0) return null;
    const usedBySiblings = tasks
      .filter((t) => !t.isDeleted && t.parentId === directParentTask.id && t.id !== editTask?.id)
      .reduce((sum, t) => sum + (t.hoursPlanned || 0), 0);
    const remainingBefore = Math.round((parentBudget - usedBySiblings) * 100) / 100;
    const remainingAfter = Math.round((remainingBefore - computedHours) * 100) / 100;
    return {
      parentName: directParentTask.name,
      budget: parentBudget,
      remainingBefore,
      remainingAfter,
    };
  }, [directParentTask, tasks, editTask?.id, computedHours]);

  const newDesignBudgetInfo = useMemo(() => {
    if (optionType !== 'new_design' || !newDesignOption || !(newDesignOption.budgetHours > 0)) return null;
    const usedByTopLevel = tasks
      .filter((t) => !t.isDeleted && !t.parentId && t.optionId === newDesignOption.id && t.id !== editTask?.id)
      .reduce((sum, t) => sum + (t.hoursPlanned || 0), 0);
    const remaining = Math.round((newDesignOption.budgetHours - usedByTopLevel) * 100) / 100;
    return {
      budget: newDesignOption.budgetHours,
      remaining,
    };
  }, [optionType, newDesignOption, tasks, editTask?.id]);

  const parsedEta = useMemo(
    () => (isModeling ? null : buildDate(etaDate, etaHour, etaMinute, 17, 30)),
    [isModeling, etaDate, etaHour, etaMinute]
  );

  const finalTaskTitle = useMemo(() => {
    if (isModeling) return name.trim();
    return [zoneBuilding.trim(), level.trim()].filter(Boolean).join(' - ');
  }, [isModeling, name, zoneBuilding, level]);

  const parsedDayCount = useMemo(() => {
    const n = parseFloat(dayCount);
    return !isNaN(n) && n > 0 ? n : 0;
  }, [dayCount]);

  const canSave = useMemo(() => {
    if (isSaving || !selectedProject) return false;
    if (!finalTaskTitle) return false;
    if (parsedDayCount <= 0) return false;
    if (computedHours <= 0) return false;
    if (!isModeling && !parsedEta) return false;
    if (selectedOption?.status === 'deactivate') return false;
    return true;
  }, [isSaving, selectedProject, finalTaskTitle, parsedDayCount, computedHours, isModeling, parsedEta, selectedOption?.status]);

  if (!isOpen) return null;

  const assigneeCurrentTasks = tasks.filter((t) => t.assignedToId === assignedToId && t.status !== 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || !selectedProject) return;
    setIsSaving(true);

    try {
      const areaNum = area.trim() ? parseFloat(area.trim()) : undefined;
      const plannedStartIso = parsedStart ? parsedStart.toISOString() : undefined;
      const plannedEndIso = parsedEnd ? parsedEnd.toISOString() : undefined;
      const etaIso = !isModeling && parsedEta ? parsedEta.toISOString() : undefined;
      const deadlineText = parsedEnd
        ? `${pad2(parsedEnd.getHours())}:${pad2(parsedEnd.getMinutes())} ${pad2(parsedEnd.getDate())}/${pad2(parsedEnd.getMonth() + 1)}/${parsedEnd.getFullYear()}`
        : parsedEta
          ? `ETA ${pad2(parsedEta.getHours())}:${pad2(parsedEta.getMinutes())} ${pad2(parsedEta.getDate())}/${pad2(parsedEta.getMonth() + 1)}/${parsedEta.getFullYear()}`
          : '-';
      const isWeekend = parsedStart ? parsedStart.getDay() === 0 || parsedStart.getDay() === 6 : false;

      // Overlap busy check for non-OnlyCheck tasks when both Start & End are set
      if (!onlyCheck && parsedStart && parsedEnd) {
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
          name: finalTaskTitle,
          zone_building: !isModeling ? (zoneBuilding.trim() || undefined) : undefined,
          level: !isModeling ? (level.trim() || undefined) : undefined,
          eta: etaIso,
          option_id: (selectedOption?.id ?? null) as any,
          timesheet_type_id: timesheetTypeId || undefined,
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
        // Notify all users whose role has notify_task_edit = true (Setup -> Role)
        const notifyRoleIds = new Set(roles.filter((r) => Boolean(r.notify_task_edit)).map((r) => r.id));
        const adminIds = new Set(
          userRoles.filter((ur) => notifyRoleIds.has(ur.role_id)).map((ur) => ur.user_id)
        );
        // Build concise change summary (no new DB column needed)
        const fmtDt = (iso?: string | null) => {
          if (!iso) return '-';
          const d = new Date(iso);
          if (isNaN(d.getTime())) return '-';
          return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        };
        const changes: string[] = [];
        if ((editTask.projectId || '') !== (selectedProject.id || '')) {
          changes.push(`Project: ${editTask.projectKey || editTask.projectName || '-'} → ${selectedProject.key || selectedProject.name}`);
        }
        if ((editTask.name || '') !== finalTaskTitle) {
          changes.push(`Name: "${editTask.name || '-'}" → "${finalTaskTitle}"`);
        }
        if ((editTask.assignedToId || '') !== (selectedUser.id || '')) {
          changes.push(`Assignee: ${editTask.assignedToName || '-'} → ${selectedUser.name}`);
        }
        if (fmtDt(editTask.plannedStart) !== fmtDt(plannedStartIso)) {
          changes.push(`Start: ${fmtDt(editTask.plannedStart)} → ${fmtDt(plannedStartIso)}`);
        }
        if (fmtDt(editTask.plannedEnd) !== fmtDt(plannedEndIso)) {
          changes.push(`End: ${fmtDt(editTask.plannedEnd)} → ${fmtDt(plannedEndIso)}`);
        }
        if (Number(editTask.hoursPlanned ?? 0) !== Number(computedHours ?? 0)) {
          changes.push(`Hours: ${editTask.hoursPlanned ?? 0}h → ${computedHours ?? 0}h`);
        }
        if (!isModeling && fmtDt(editTask.eta) !== fmtDt(etaIso)) {
          changes.push(`ETA: ${fmtDt(editTask.eta)} → ${fmtDt(etaIso)}`);
        }
        if (!isModeling && (editTask.zoneBuilding || '') !== zoneBuilding.trim()) {
          changes.push(`Zone: ${editTask.zoneBuilding || '-'} → ${zoneBuilding.trim() || '-'}`);
        }
        if (!isModeling && (editTask.level || '') !== level.trim()) {
          changes.push(`Level: ${editTask.level || '-'} → ${level.trim() || '-'}`);
        }
        if ((editTask.folder || '') !== (taskType || '')) {
          changes.push(`Folder: ${editTask.folder || '-'} → ${taskType || '-'}`);
        }
        if ((editTask.timesheetTypeId || '') !== (timesheetTypeId || '')) {
          const oldTs = timesheetTypeOptions.find((t) => t.id === editTask.timesheetTypeId)?.type || '-';
          const newTs = timesheetTypeOptions.find((t) => t.id === timesheetTypeId)?.type || '-';
          changes.push(`Type: ${oldTs} → ${newTs}`);
        }
        if (Boolean(editTask.checkOnly) !== Boolean(onlyCheck)) {
          changes.push(`OnlyCheck: ${editTask.checkOnly ? 'Yes' : 'No'} → ${onlyCheck ? 'Yes' : 'No'}`);
        }
        const nextArea = isNaN(areaNum as number) ? undefined : areaNum;
        if ((editTask.area ?? undefined) !== nextArea) {
          changes.push(`Area: ${editTask.area ?? '-'} → ${nextArea ?? '-'}`);
        }
        if ((editTask.detail || '').trim() !== note.trim()) {
          changes.push(`Note: "${(editTask.detail || '').trim() || '-'}" → "${note.trim() || '-'}"`);
        }
        const notifyBody =
          changes.length > 0
            ? `${currentUser.name} edited task: ${finalTaskTitle}\nChanges: ${changes.join('; ')}`
            : `${currentUser.name} edited task: ${finalTaskTitle}`;

        for (const adminId of adminIds) {
          await notifyService.insertNotify({
            send_to_id: adminId,
            create_by_id: currentUser.id,
            kind: 'task_edit',
            title: 'Task Edited',
            body: notifyBody,
            task_id: editTask.id,
          });
        }
        // Patch edited task directly in store (no full-app reload; realtime syncs other clients)
        useAppStore.setState((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === editTask.id
              ? {
                  ...t,
                  name: finalTaskTitle,
                  zoneBuilding: !isModeling ? (zoneBuilding.trim() || undefined) : t.zoneBuilding,
                  level: !isModeling ? (level.trim() || undefined) : t.level,
                  eta: etaIso,
                  optionId: selectedOption?.id || undefined,
                  timesheetTypeId: timesheetTypeId || undefined,
                  detail: note.trim() || undefined,
                  projectId: selectedProject.id,
                  projectName: selectedProject.name,
                  projectKey: selectedProject.key,
                  checkOnly: onlyCheck,
                  assignedToId: selectedUser.id,
                  assignedToName: selectedUser.name,
                  assignedToInitials: selectedUser.initials,
                  assignedToColor: selectedUser.color,
                  assignedToAvatar: selectedUser.avatar,
                  folder: taskType,
                  area: isNaN(areaNum as number) ? undefined : areaNum,
                  plannedStart: plannedStartIso,
                  plannedEnd: plannedEndIso,
                  hoursPlanned: computedHours,
                  hoursOt: isWeekend || countWeekend ? computedHours : 0,
                  otNote: isWeekend || countWeekend ? 'Working on the weekend' : undefined,
                  borrowInfo: borrowLines[selectedUser.id] || t.borrowInfo,
                }
              : t
          ),
        }));
        if (selectedOption?.id) await recalcOptionBudget(selectedOption.id);
        if (editTask.optionId && editTask.optionId !== selectedOption?.id) {
          await recalcOptionBudget(editTask.optionId);
        }
        const filteredCc = ccUserIds.filter((uid) => uid && uid !== currentUser.id && uid !== selectedUser.id);
        await taskService.saveTaskCcMembers(editTask.id, filteredCc, currentUser.id).catch(() => {});
        pushToast('Updated', `Task "${finalTaskTitle}" updated.`, 'success');
        onClose();
        return;
      }

      const newTask: Omit<TaskItem, 'id'> = {
        name: finalTaskTitle,
        zoneBuilding: !isModeling ? (zoneBuilding.trim() || undefined) : undefined,
        level: !isModeling ? (level.trim() || undefined) : undefined,
        eta: etaIso,
        optionId: selectedOption?.id || undefined,
        timesheetTypeId: timesheetTypeId || undefined,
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
        const filteredCc = ccUserIds.filter((uid) => uid && uid !== currentUser.id && uid !== selectedUser.id);
        if (filteredCc.length > 0) {
          await taskService.saveTaskCcMembers(createdId, filteredCc, currentUser.id).catch(() => {});
          for (const uid of filteredCc) {
            notifyService
              .insertNotify({
                send_to_id: uid,
                create_by_id: currentUser.id,
                kind: 'task_chat',
                title: `CC on Task: ${finalTaskTitle}`,
                body: `${currentUser.name} CC'd you on [${selectedProject.key}] ${finalTaskTitle} (view & chat only).`,
                task_id: createdId,
              })
              .catch(() => {});
          }
        }
        if (pendingFiles.length > 0) {
          setIsFormFilesOpen(true);
          const createdTaskObj: TaskItem = {
            ...newTask,
            id: createdId,
            createdAt: new Date().toISOString(),
          };
          const teamsForNas = await setupService.fetchTeams().catch(() => []);
          const res = await uploadTaskFilesWithWorkflow({
            task: createdTaskObj,
            files: pendingFiles,
            currentUser,
            projects,
            users,
            teams: teamsForNas,
            fallbackNasRoot: useAppStore.getState().appSettings.nas_path,
            nasEnabled: useAppStore.getState().appSettings.nas,
            existingFiles: [],
            updateTaskStatus: useAppStore.getState().updateTaskStatus,
            onFileProgress: (_f, idx, stage, pct, error) => {
              setFileUploadStates((prev) => ({
                ...prev,
                [idx]: { stage, pct, error },
              }));
            },
          });
          if (res.errors.length > 0) {
            pushToast('Upload / NAS Warning', res.errors.join(' | '), 'error');
            setIsSaving(false);
            return;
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
        {borrowPerson && !compactVertical && (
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
                  className="px-3 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[12px] font-medium disabled:opacity-35 transition-colors"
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
          } ${compactVertical ? 'p-4 w-[96vw] max-w-[376px]' : 'p-6 w-[680px] max-w-[95vw]'} max-h-[92vh] overflow-y-auto relative`}
        >
        <button
          type="button"
          disabled={isSaving}
          onClick={() => { if (!isSaving) onClose(); }}
          className="absolute top-4 right-4 text-gray-500 hover:text-black dark:hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <X size={18} />
        </button>

        <div className={compactVertical ? 'flex flex-col space-y-5' : 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8'}>
          {/* Left Column: Form */}
          <form onSubmit={handleSubmit} className="flex flex-col space-y-3.5 min-w-0">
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

            {isModeling ? (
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
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Zone/building</label>
                  <input
                    type="text"
                    value={zoneBuilding}
                    onChange={(e) => setZoneBuilding(e.target.value)}
                    placeholder="Zone / Building"
                    className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] focus:outline-none focus:border-gray-600 uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Level</label>
                  <input
                    type="text"
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                    placeholder="Level"
                    className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] focus:outline-none focus:border-gray-600 uppercase"
                  />
                </div>
              </div>
            )}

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
              {/* Project Option: New Design | Variation checkboxes */}
              <div className="flex items-center justify-between mt-2 flex-wrap gap-1.5">
                <div className="flex items-center space-x-4">
                  <label className={`flex items-center space-x-1.5 text-[11px] ${newDesignOption?.status === 'deactivate' ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      checked={optionType === 'new_design'}
                      disabled={newDesignOption?.status === 'deactivate'}
                      onChange={() => setOptionType('new_design')}
                      className="w-3.5 h-3.5 rounded border-gray-400 text-black"
                    />
                    <span className="text-gray-800 dark:text-gray-200 font-medium">New Design</span>
                  </label>
                  <label className={`flex items-center space-x-1.5 text-[11px] ${variationOption?.status === 'deactivate' ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      checked={optionType === 'variation'}
                      disabled={variationOption?.status === 'deactivate'}
                      onChange={() => setOptionType('variation')}
                      className="w-3.5 h-3.5 rounded border-gray-400 text-black"
                    />
                    <span className="text-gray-800 dark:text-gray-200 font-medium">Variation</span>
                  </label>
                  <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={optionType === 'none'}
                      onChange={() => setOptionType('none')}
                      className="w-3.5 h-3.5 rounded border-gray-400 text-black"
                    />
                    <span className="text-gray-800 dark:text-gray-200 font-medium">None</span>
                  </label>
                </div>
                {newDesignBudgetInfo && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      newDesignBudgetInfo.remaining < 0
                        ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                        : 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                    }`}
                    title="New Design remaining budget (deducted from direct top-level tasks)"
                  >
                    Budget left: {newDesignBudgetInfo.remaining.toFixed(1)}h / {newDesignBudgetInfo.budget.toFixed(1)}h
                  </span>
                )}
              </div>
              {parentBudgetInfo && (
                <div
                  className={`mt-1.5 px-2 py-1 rounded text-[10px] font-medium flex items-center justify-between ${
                    parentBudgetInfo.remainingAfter < 0
                      ? 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-900/20 dark:text-red-300 dark:border-red-800'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800'
                  }`}
                >
                  <span className="truncate pr-2">Parent remaining:</span>
                  <span className="font-semibold shrink-0">
                    {parentBudgetInfo.remainingBefore.toFixed(1)}h / {parentBudgetInfo.budget.toFixed(1)}h
                  </span>
                </div>
              )}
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
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-gray-700 dark:text-gray-300">
                  CC (Leader+ · view &amp; chat only)
                </label>
                {ccUserIds.length > 0 && (
                  <span className="text-[10px] font-semibold text-[#9A9A9A]">
                    {ccUserIds.length} selected
                  </span>
                )}
              </div>
              <div ref={ccDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsCcOpen((o) => !o)}
                  className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A] rounded-[4px] flex items-center justify-between gap-2 text-[12px] hover:border-gray-500"
                >
                  <span className={ccUserIds.length === 0 ? 'text-[#9A9A9A] text-[11px]' : 'font-medium text-[11px]'}>
                    {ccUserIds.length === 0 ? 'Select Leader+ to CC...' : `${ccUserIds.length} user(s) selected`}
                  </span>
                  <ChevronDown size={14} className="text-[#9A9A9A] shrink-0" />
                </button>
                {isCcOpen && (
                  <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] shadow-xl p-1.5 space-y-1.5 max-h-[260px] flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={ccSearch}
                        onChange={(e) => setCcSearch(e.target.value)}
                        placeholder="Search Leader+..."
                        className="flex-1 h-[26px] px-2 text-[11px] rounded-[4px] border border-[var(--apex-base-border)] bg-transparent focus:outline-none"
                      />
                      {ccFiltered.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const allIds = ccFiltered.map((u) => u.id);
                            const allSelected = allIds.every((id) => ccUserIds.includes(id));
                            setCcUserIds((prev) =>
                              allSelected
                                ? prev.filter((id) => !allIds.includes(id))
                                : Array.from(new Set([...prev, ...allIds]))
                            );
                          }}
                          className="h-[26px] px-2 text-[10px] font-medium rounded-[4px] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] shrink-0"
                        >
                          {ccFiltered.every((u) => ccUserIds.includes(u.id)) ? 'Clear' : 'All'}
                        </button>
                      )}
                    </div>
                    <div className="overflow-y-auto flex-1 space-y-1">
                      {ccFiltered.length === 0 ? (
                        <div className="text-[11px] text-[#9A9A9A] text-center py-3">No Leader+ users</div>
                      ) : (
                        ccFiltered.map((u) => {
                          const checked = ccUserIds.includes(u.id);
                          const uRoleNames = userRoles
                            .filter((ur) => ur.user_id === u.id)
                            .map((ur) => roles.find((r) => r.id === ur.role_id)?.name)
                            .filter(Boolean)
                            .join(', ');
                          return (
                            <label
                              key={u.id}
                              className={`flex items-center gap-2 px-2 py-1.5 rounded-[4px] border cursor-pointer transition-colors ${
                                checked
                                  ? 'border-[var(--apex-theme-action-bg)]/60 bg-[var(--apex-control-check-bg)]'
                                  : 'border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCcUserIds((prev) =>
                                    checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                  )
                                }
                                className="w-3.5 h-3.5 shrink-0"
                              />
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={28} />
                              <div className="min-w-0 leading-tight flex-1">
                                <div className="text-[12px] font-medium truncate">{u.name}</div>
                                <div className="text-[10px] text-[#9A9A9A] truncate">
                                  {[u.team || u.position, uRoleNames].filter(Boolean).join(' · ') || '-'}
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
              {ccUserIds.length > 0 && (
                <div className="mt-1.5 max-h-[120px] overflow-y-auto rounded-[4px] border border-[var(--apex-base-border)] divide-y divide-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/35">
                  {ccUserIds.map((uid) => {
                    const u = users.find((x) => x.id === uid);
                    if (!u) return null;
                    return (
                      <div key={uid} className="flex items-center justify-between gap-2 px-2 py-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={22} />
                          <div className="min-w-0 leading-tight">
                            <div className="text-[11px] font-medium truncate">{u.name}</div>
                            <div className="text-[10px] text-[#9A9A9A] truncate">{u.team || u.position || '-'}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCcUserIds((prev) => prev.filter((id) => id !== uid))}
                          className="p-1 rounded hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A] hover:text-red-500 shrink-0"
                          title="Remove CC"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Task type</label>
              <ApexSelect
                value={timesheetTypeId}
                onChange={setTimesheetTypeId}
                options={filteredTimesheetTypes.map((t) => ({ value: t.id, label: t.type }))}
              />
            </div>

            {isModeling && (
              <div>
                <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Folder type</label>
                <ApexSelect
                  value={taskType}
                  onChange={setTaskType}
                  options={taskTypesList.map((t) => ({ value: t, label: t }))}
                />
              </div>
            )}

            <div className="grid grid-cols-[1fr_88px] gap-2">
              <div>
                <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Note</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] focus:outline-none focus:border-gray-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">Area (m2)</label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full h-[30px] px-2 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[12px] text-center focus:outline-none focus:border-gray-600"
                />
              </div>
            </div>

            {/* Plan: Date & Time pickers aligned symmetrically */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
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
              <div className={`grid ${compactVertical ? 'grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] gap-1' : 'grid-cols-[minmax(0,1fr)_56px_minmax(0,1fr)] gap-2'} items-center mb-2.5`}>
                <div className="relative min-w-0">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className={`w-full min-w-0 h-[30px] ${compactVertical ? 'px-1 text-[10px]' : 'px-1.5 text-[11px]'} border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] focus:outline-none focus:border-gray-600`}
                  />
                </div>
                <div className="relative min-w-0">
                  <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">
                    Day*
                  </span>
                  <input
                    type="text"
                    value={dayCount}
                    onChange={(e) => handleDayCountChange(e.target.value)}
                    placeholder="1"
                    className={`w-full min-w-0 h-[30px] px-0.5 text-center border rounded-[4px] text-[11px] dark:bg-[#2A2A2A] focus:outline-none focus:border-gray-600 ${
                      parsedDayCount <= 0 ? 'border-amber-400 dark:border-amber-500' : 'border-gray-300 dark:border-[#6A6A6A]'
                    }`}
                  />
                </div>
                <div className="relative min-w-0">
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className={`w-full min-w-0 h-[30px] ${compactVertical ? 'px-1 text-[10px]' : 'px-1.5 text-[11px]'} border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] focus:outline-none focus:border-gray-600`}
                  />
                </div>
              </div>

              <div className={`grid ${compactVertical ? 'grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] gap-1' : 'grid-cols-[minmax(0,1fr)_56px_minmax(0,1fr)] gap-2'} items-center`}>
                <div className="grid grid-cols-2 gap-1 min-w-0">
                  <div className="relative min-w-0">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">HH</span>
                    <input
                      type="text"
                      value={hourStart}
                      onChange={(e) => handleStartTimeChange(e.target.value, minuteStart)}
                      placeholder="--"
                      className="w-full min-w-0 h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                  <div className="relative min-w-0">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">MM</span>
                    <input
                      type="text"
                      value={minuteStart}
                      onChange={(e) => handleStartTimeChange(hourStart, e.target.value)}
                      placeholder="--"
                      className="w-full min-w-0 h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="relative min-w-0">
                  <span className="absolute -top-2 left-1 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">
                    {compactVertical ? 'Hrs*' : 'Hours *'}
                  </span>
                  <input
                    type="text"
                    value={hoursInput}
                    onChange={(e) => handleHoursInputChange(e.target.value)}
                    placeholder="-"
                    className={`w-full min-w-0 h-[30px] px-0.5 text-center border rounded-[4px] text-[11px] dark:bg-[#2A2A2A] focus:outline-none focus:border-gray-600 ${
                      computedHours <= 0 ? 'border-amber-400 dark:border-amber-500' : 'border-gray-300 dark:border-[#6A6A6A]'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-1 min-w-0">
                  <div className="relative min-w-0">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">HH</span>
                    <input
                      type="text"
                      value={hourEnd}
                      onChange={(e) => handleEndTimeChange(e.target.value, minuteEnd)}
                      placeholder="--"
                      className="w-full min-w-0 h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                  <div className="relative min-w-0">
                    <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">MM</span>
                    <input
                      type="text"
                      value={minuteEnd}
                      onChange={(e) => handleEndTimeChange(hourEnd, e.target.value)}
                      placeholder="--"
                      className="w-full min-w-0 h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {!isModeling && (
                <div className="mt-2.5">
                  <label className="block text-[11px] font-medium text-gray-700 dark:text-gray-300 mb-1">
                    ETA <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] gap-2 items-center">
                    <input
                      type="date"
                      value={etaDate}
                      onChange={(e) => setEtaDate(e.target.value)}
                      className={`w-full min-w-0 h-[30px] px-1.5 border rounded-[4px] text-[11px] dark:bg-[#2A2A2A] focus:outline-none focus:border-gray-600 ${
                        !etaDate ? 'border-amber-400 dark:border-amber-500' : 'border-gray-300 dark:border-[#6A6A6A]'
                      }`}
                    />
                    <div className="relative min-w-0">
                      <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">HH</span>
                      <input
                        type="text"
                        value={etaHour}
                        onChange={(e) => setEtaHour(e.target.value)}
                        placeholder="17"
                        className="w-full min-w-0 h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                      />
                    </div>
                    <div className="relative min-w-0">
                      <span className="absolute -top-2 left-1.5 px-0.5 bg-white dark:bg-[#2A2A2A] text-[9px] text-gray-500 font-medium z-10">MM</span>
                      <input
                        type="text"
                        value={etaMinute}
                        onChange={(e) => setEtaMinute(e.target.value)}
                        placeholder="30"
                        className="w-full min-w-0 h-[30px] px-1 text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded-[4px] text-[11px] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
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
                          pendingFiles.map((f, idx) => {
                            const st = fileUploadStates[idx];
                            return (
                              <div key={`${f.name}-${idx}`} className="px-1.5 py-1 rounded-[4px] hover:bg-[#D0D0D0]/40 dark:hover:bg-[#4E4E4E]/40 space-y-1">
                                <div className="flex items-center justify-between text-xs gap-1">
                                  <span className="truncate flex-1">{f.name}</span>
                                  {!isSaving && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPendingFiles((prev) => prev.filter((_, i) => i !== idx));
                                        setFileUploadStates({});
                                      }}
                                      className="text-[#9A9A9A] hover:text-red-500 shrink-0"
                                    >
                                      <X size={13} />
                                    </button>
                                  )}
                                </div>
                                {st && (
                                  <div className="space-y-0.5">
                                    {st.stage !== 'error' && (
                                      <div className="h-1 w-full rounded bg-gray-300 dark:bg-[#444] overflow-hidden">
                                        <div
                                          className={`h-full transition-all duration-150 ${st.stage === 'done' ? 'bg-emerald-500' : 'bg-blue-500'}`}
                                          style={{ width: `${st.stage === 'done' || st.stage === 'syncing_db' || st.stage === 'syncing_nas' ? 100 : Math.max(8, st.pct)}%` }}
                                        />
                                      </div>
                                    )}
                                    <div className={`text-[10px] ${st.stage === 'error' ? 'text-red-500 font-medium' : st.stage === 'done' ? 'text-emerald-600' : 'text-[#9A9A9A]'}`}>
                                      {st.stage === 'uploading' && `Uploading ${st.pct}%...`}
                                      {st.stage === 'syncing_db' && 'Saving to database...'}
                                      {st.stage === 'syncing_nas' && 'Copying to NAS...'}
                                      {st.stage === 'done' && 'Synced'}
                                      {st.stage === 'error' && `Failed: ${st.error || 'Error'}`}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div className="flex justify-end space-x-2 pt-2 border-t border-[#E5E5E5] dark:border-[#4E4E4E]">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-xs font-medium transition-colors"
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
                  disabled={isSaving}
                  onClick={() => { if (!isSaving) onClose(); }}
                  className="px-4 h-[30px] rounded-[4px] border border-gray-300 dark:border-[#6A6A6A] text-[12px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <ApexActionButton
                  type="submit"
                  loading={isSaving}
                  disabled={!canSave}
                  className="px-5 h-[30px] text-[12px] shadow-sm"
                >
                  Save
                </ApexActionButton>
              </div>
            </div>
          </form>

          {/* Current Tasks Panel (stacked below on compactVertical/mobile) */}
          <div
            className={`flex flex-col ${
              compactVertical
                ? 'border-t border-gray-200 dark:border-[#4E4E4E] pt-4'
                : 'border-t pt-4 md:border-t-0 md:pt-0 md:border-l border-gray-200 dark:border-[#4E4E4E] md:pl-6'
            }`}
          >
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

      {/* Quick Review (compactVertical): Borrow Person as nested child modal dialog */}
      {borrowPerson && compactVertical && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-sm p-3">
          <div className="w-full max-w-[340px] max-h-[82vh] bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-3 flex flex-col shadow-2xl relative">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E5E5] dark:border-[#4E4E4E]">
              <span className="text-[13px] font-semibold">Borrow person</span>
              <button
                type="button"
                onClick={() => setBorrowPerson(false)}
                className="text-gray-500 hover:text-black dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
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
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={28} />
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
              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setBorrowPerson(false)}
                  className="px-3 h-[30px] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] text-[12px]"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!pickedBorrowUserId || isBorrowPending || !borrowReason.trim()}
                  onClick={handleBorrowPersonClick}
                  className="px-3 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[12px] font-medium disabled:opacity-35 transition-colors"
                >
                  {isBorrowPending ? 'Waiting...' : 'Borrow person'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
