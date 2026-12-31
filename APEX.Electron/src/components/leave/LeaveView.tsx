import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  RotateCw,
  Table as TableIcon,
  LayoutGrid,
  Users as UsersIcon,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Edit2,
  Trash2,
  Send as SendIcon,
  Undo2,
  FileEdit,
  Clock,
  XCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { leaveService, LeaveItem, LeaveSpanItem } from '@/services/leaveService';
import { notifyService } from '@/services/notifyService';
import { mailService, resolveUserEmail } from '@/services/mailService';
import { ApexActionButton, ApexAvatar, ApexHoverTooltip, ApexProgressRing, ApexSegmentedToggle, ApexSelect, ApexTextBox } from '@/components/ui/ApexControls';
import { isAdminAppRole } from '@/utils/permissionUtils';
import { getSupabase } from '@/services/supabase';

const LEAVE_KINDS = [
  { value: 'annual', label: 'Annual Leave' },
  { value: 'public', label: 'Public Holiday' },
  { value: 'unpaid', label: 'Unpaid Leave' },
];

const STATUS_GROUPS: { key: 'draft' | 'pending' | 'rejected' | 'approved'; label: string }[] = [
  { key: 'draft', label: 'Not sent' },
  { key: 'pending', label: 'Not approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'approved', label: 'Approved leave' },
];

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

const STATUS_DOT_COLOR: Record<string, string> = {
  draft: '#64748B',
  pending: '#D97706',
  rejected: '#DC2626',
  approved: '#15803D',
};

const renderGroupIcon = (key: 'draft' | 'pending' | 'rejected' | 'approved') => {
  if (key === 'pending') return <Clock size={18} className="text-[#D97706] shrink-0" />;
  if (key === 'rejected') return <XCircle size={18} className="text-[#DC2626] shrink-0" />;
  if (key === 'approved') return <CheckCircle2 size={18} className="text-[#15803D] shrink-0" />;
  return <FileEdit size={18} className="text-[#64748B] shrink-0" />;
};

interface UISpan {
  date: string;
  period: 'full' | 'morning' | 'afternoon' | 'custom';
  startTime: string;
  endTime: string;
  hours: number;
  dayWeight: number;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

// Matches LeaveViewModel.LevelBrush
const getLevelColor = (pct: number) => {
  if (pct >= 75) return '#15803D';
  if (pct >= 50) return '#1D4ED8';
  if (pct >= 25) return '#C2410C';
  return '#DC2626';
};

// Excludes lunch break (12:30 - 13:30) before calculating hours & DayWeight
const calcRawHoursAndWeight = (startTime: string, endTime: string) => {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return { hours: 8, dayWeight: 1 };
  const sMin = sh * 60 + sm;
  const eMin = eh * 60 + em;
  if (eMin <= sMin) return { hours: 0, dayWeight: 0 };
  const lunchOverlap = Math.max(0, Math.min(eMin, 13 * 60 + 30) - Math.max(sMin, 12 * 60 + 30));
  const netMin = Math.max(0, eMin - sMin - lunchOverlap);
  const hours = Math.round((netMin / 60) * 100) / 100;
  const dayWeight = hours >= 7 ? 1 : hours >= 3 ? 0.5 : Math.min(1, Math.round((hours / 8) * 100) / 100);
  return { hours, dayWeight };
};

const toUISpan = (sp: LeaveSpanItem): UISpan => {
  const s = new Date(sp.startAt);
  const e = new Date(sp.endAt);
  const date = !isNaN(s.getTime()) ? `${s.getFullYear()}-${pad2(s.getMonth() + 1)}-${pad2(s.getDate())}` : sp.startAt.slice(0, 10);
  const startTime = !isNaN(s.getTime()) ? `${pad2(s.getHours())}:${pad2(s.getMinutes())}` : '08:30';
  const endTime = !isNaN(e.getTime()) ? `${pad2(e.getHours())}:${pad2(e.getMinutes())}` : '17:30';
  const { hours, dayWeight } = calcRawHoursAndWeight(startTime, endTime);
  const period: UISpan['period'] =
    startTime === '08:30' && endTime === '17:30'
      ? 'full'
      : startTime === '08:30' && endTime === '12:30'
      ? 'morning'
      : startTime === '13:30' && endTime === '17:30'
      ? 'afternoon'
      : 'custom';
  return { date, period, startTime, endTime, hours, dayWeight };
};

const calcLeaveDays = (lv: LeaveItem): number =>
  Math.round(lv.spans.reduce((sum, sp) => sum + toUISpan(sp).dayWeight, 0) * 100) / 100;

const leaveViewCache = new Map<string, { allUserLeaves: LeaveItem[]; coverageLeaves: LeaveItem[]; allSystemLeaves?: LeaveItem[] }>();

export function invalidateLeaveViewCache() {
  leaveViewCache.clear();
}

export const LeaveView: React.FC = () => {
  const { users, currentUser, appSettings, roles, userRoles, leaveIsGridView: isGridView, setLeaveIsGridView: setIsGridView, can, isAdminApp, pushToast, refreshPendingLeaveCount, activeLeaveFocus, setActiveLeaveFocus } = useAppStore();

  const canInteract = can('interact');
  const canShowApproved = can('show_approved');
  const canShowQuota = can('show_quota');
  const adminApp = can('leave_view_all') || isAdminApp();

  const [leaveTab, setLeaveTab] = useState<'my' | 'review' | 'all'>('my');
  const isToReview = leaveTab === 'review';
  const isAllAdminTab = leaveTab === 'all' && adminApp;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [showApproved, setShowApproved] = useState(false);
  const [isLeaveLeftDrawerOpen, setIsLeaveLeftDrawerOpen] = useState(false);
  const [leaveLeftSearch, setLeaveLeftSearch] = useState('');
  const [quotaTimelineMode, setQuotaTimelineMode] = useState<'today' | 'day' | 'week' | 'month' | 'year'>('week');
  const [quotaTimelineAnchor, setQuotaTimelineAnchor] = useState<Date>(() => new Date());
  const [quotaCellWidth, setQuotaCellWidth] = useState<number>(64);
  const [isCcDropdownOpen, setIsCcDropdownOpen] = useState(false);

  const [allUserLeaves, setAllUserLeaves] = useState<LeaveItem[]>(
    () => (currentUser?.id ? leaveViewCache.get(currentUser.id)?.allUserLeaves || [] : [])
  );
  const [coverageLeaves, setCoverageLeaves] = useState<LeaveItem[]>(
    () => (currentUser?.id ? leaveViewCache.get(currentUser.id)?.coverageLeaves || [] : [])
  );
  const [allSystemLeaves, setAllSystemLeaves] = useState<LeaveItem[]>(
    () => (currentUser?.id ? leaveViewCache.get(currentUser.id)?.allSystemLeaves || [] : [])
  );

  // Modal state (New / Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<LeaveItem | null>(null);
  const [leaveKind, setLeaveKind] = useState('annual');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveApprover, setLeaveApprover] = useState('');
  const [approverSearch, setApproverSearch] = useState('');
  const [leaveCcIds, setLeaveCcIds] = useState<string[]>([]);
  const [ccSearch, setCcSearch] = useState('');
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [spans, setSpans] = useState<UISpan[]>([]);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = useState<LeaveItem | null>(null);
  const [rejectReply, setRejectReply] = useState('');
  const [savingLeaveMode, setSavingLeaveMode] = useState<'draft' | 'pending' | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);

  const loadLeaves = useCallback(async (showLoader = false) => {
    if (!currentUser?.id) return;
    const setTabLoading = useAppStore.getState().setTabLoading;
    if (showLoader) setTabLoading(true);
    try {
      const [mine, cov, allSys] = await Promise.all([
        leaveService.fetchLeavesForUser(currentUser.id),
        leaveService.fetchCoverageLeaves(),
        adminApp ? leaveService.fetchAllLeaves() : Promise.resolve([]),
      ]);
      leaveViewCache.set(currentUser.id, { allUserLeaves: mine, coverageLeaves: cov, allSystemLeaves: allSys });
      setAllUserLeaves(mine);
      setCoverageLeaves(cov);
      setAllSystemLeaves(allSys);
      refreshPendingLeaveCount();
    } catch (err) {
      console.error('Failed to load leaves:', err);
    } finally {
      if (showLoader) setTabLoading(false);
    }
  }, [currentUser?.id, adminApp, refreshPendingLeaveCount]);

  useEffect(() => {
    if (!adminApp && leaveTab === 'all') {
      setLeaveTab('my');
    }
  }, [adminApp, leaveTab]);

  // Focus right Leave tab & year when opened from a Leave notification
  useEffect(() => {
    if (!activeLeaveFocus) return;
    if (activeLeaveFocus.userId && activeLeaveFocus.userId !== currentUser?.id) {
      setLeaveTab('review');
    } else {
      setLeaveTab('my');
    }
    if (activeLeaveFocus.date) {
      const d = new Date(activeLeaveFocus.date);
      if (!isNaN(d.getTime())) setSelectedYear(String(d.getFullYear()));
    }
    setActiveLeaveFocus(null);
  }, [activeLeaveFocus, currentUser?.id, setActiveLeaveFocus]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const cached = leaveViewCache.get(currentUser.id);
    if (cached && (!adminApp || (cached.allSystemLeaves && cached.allSystemLeaves.length > 0))) {
      setAllUserLeaves(cached.allUserLeaves);
      setCoverageLeaves(cached.coverageLeaves);
      if (cached.allSystemLeaves) setAllSystemLeaves(cached.allSystemLeaves);
      return;
    }
    loadLeaves(true);
    return () => {
      useAppStore.getState().setTabLoading(false);
    };
  }, [currentUser?.id, adminApp, loadLeaves]);

  useEffect(() => {
    const supabase = getSupabase();
    const ch = supabase
      .channel('leave-view-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Leave' }, () => loadLeaves(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Leave_Span' }, () => loadLeaves(false))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadLeaves]);

  const activeUsers = useMemo(
    () => users.filter((u) => (u.layout || '').toLowerCase() !== 'delete'),
    [users]
  );

  const approverCandidates = useMemo(() => {
    const approveRoleIds = new Set(roles.filter((r) => r.can_approve).map((r) => r.id));
    const approveUserIds = new Set(userRoles.filter((ur) => approveRoleIds.has(ur.role_id)).map((ur) => ur.user_id));
    if (currentUser.managerId) approveUserIds.add(currentUser.managerId);
    const filtered = activeUsers.filter((u) => u.id !== currentUser.id && approveUserIds.has(u.id));
    const pool = filtered.length > 0 ? filtered : activeUsers.filter((u) => u.id !== currentUser.id);
    const q = approverSearch.trim().toLowerCase();
    return q ? pool.filter((u) => u.name.toLowerCase().includes(q)) : pool;
  }, [activeUsers, roles, userRoles, currentUser, approverSearch]);

  const ccCandidates = useMemo(() => {
    const ccRoleIds = new Set(roles.filter((r) => r.can_cc).map((r) => r.id));
    const ccUserIds = new Set(userRoles.filter((ur) => ccRoleIds.has(ur.role_id)).map((ur) => ur.user_id));
    const filtered = activeUsers.filter((u) => u.id !== currentUser.id && u.id !== leaveApprover && ccUserIds.has(u.id));
    const pool = filtered.length > 0 ? filtered : activeUsers.filter((u) => u.id !== currentUser.id && u.id !== leaveApprover);
    const q = ccSearch.trim().toLowerCase();
    return q ? pool.filter((u) => u.name.toLowerCase().includes(q)) : pool;
  }, [activeUsers, roles, userRoles, currentUser, leaveApprover, ccSearch]);

  const myLeaves = useMemo(() => allUserLeaves.filter((l) => l.userId === currentUser.id), [allUserLeaves, currentUser.id]);
  const toReviewLeaves = useMemo(() => allUserLeaves.filter((l) => l.userId !== currentUser.id), [allUserLeaves, currentUser.id]);
  const activeSourceList = isAllAdminTab ? allSystemLeaves : isToReview ? toReviewLeaves : myLeaves;

  const filteredLeaves = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const yr = selectedYear.trim();
    return activeSourceList
      .filter((lv) => {
        if (isToReview && lv.status === 'draft') return false;
        if (isToReview && (!canShowApproved || !showApproved) && lv.status === 'approved') return false;
        if (yr) {
          const matchesSpan = lv.spans.some((sp) => {
            const d = new Date(sp.startAt);
            return !isNaN(d.getTime()) ? String(d.getFullYear()) === yr : sp.startAt.includes(yr);
          });
          if (!matchesSpan && !(lv.createdAt || '').includes(yr)) return false;
        }
        if (q) {
          const uName = users.find((u) => u.id === lv.userId)?.name.toLowerCase() || '';
          const aName = users.find((u) => u.id === lv.approverId)?.name.toLowerCase() || '';
          if (
            !lv.reason.toLowerCase().includes(q) &&
            !uName.includes(q) &&
            !aName.includes(q) &&
            !lv.type.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (isAllAdminTab) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || a.reason.localeCompare(b.reason);
        }
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.reason.localeCompare(b.reason);
      });
  }, [activeSourceList, isToReview, isAllAdminTab, canShowApproved, showApproved, searchTerm, selectedYear, users]);

  // Quota left counts ONLY approved annual leaves
  const calcUserQuotaUsed = useCallback(
    (uid: string) => {
      const used = coverageLeaves
        .filter((l) => {
          const hasYear = l.spans.some((sp) => {
            if (!selectedYear) return true;
            const d = new Date(sp.startAt);
            return !isNaN(d.getTime()) ? String(d.getFullYear()) === selectedYear : sp.startAt.startsWith(selectedYear);
          });
          return l.userId === uid && l.type === 'annual' && l.status === 'approved' && hasYear;
        })
        .reduce((sum, l) => sum + calcLeaveDays(l), 0);
      return Math.round(used * 10) / 10;
    },
    [coverageLeaves, selectedYear]
  );

  const myQuotaUsed = calcUserQuotaUsed(currentUser.id);
  const myQuotaLeft = Math.max(0, Math.round((15 - myQuotaUsed) * 10) / 10);

  // Worst-case single-day Team Remaining % across selected dates
  const calcTeamRemainingForSpans = useCallback(
    (targetUserId: string, targetDates: string[], excludeLeaveId?: string) => {
      const targetUser = users.find((u) => u.id === targetUserId) || currentUser;
      const teamMembers = users.filter((u) => u.layout !== 'delete' && (u.team || '') === (targetUser.team || ''));
      const totalTeam = Math.max(1, teamMembers.length);
      if (targetDates.length === 0) return 100;

      let minPct = 100;
      for (const dStr of targetDates) {
        const absent = new Set<string>([targetUserId]);
        coverageLeaves.forEach((l) => {
          if (l.id === excludeLeaveId) return;
          if (l.status !== 'approved' && l.status !== 'pending') return;
          if (!teamMembers.some((m) => m.id === l.userId)) return;
          if (l.spans.some((sp) => toUISpan(sp).date === dStr)) {
            absent.add(l.userId);
          }
        });
        const pct = Math.round(((totalTeam - absent.size) / totalTeam) * 100);
        if (pct < minPct) minPct = pct;
      }
      return minPct;
    },
    [users, currentUser, coverageLeaves]
  );

  const teamRemainingPct = useMemo(
    () => calcTeamRemainingForSpans(currentUser.id, spans.map((s) => s.date), editingLeave?.id),
    [calcTeamRemainingForSpans, currentUser.id, spans, editingLeave?.id]
  );

  const openNewModal = () => {
    setEditingLeave(null);
    setLeaveKind(myQuotaLeft > 0 ? 'annual' : 'unpaid');
    setLeaveReason('');
    setLeaveApprover(currentUser.managerId || approverCandidates[0]?.id || '');
    setApproverSearch('');
    setLeaveCcIds([]);
    setCcSearch('');
    const now = new Date();
    setCalMonth(now.getMonth());
    setCalYear(now.getFullYear());
    const todayStr = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    setSpans([{ date: todayStr, period: 'full', startTime: '08:30', endTime: '17:30', hours: 8, dayWeight: 1 }]);
    setIsModalOpen(true);
  };

  const openEditModal = (lv: LeaveItem) => {
    setEditingLeave(lv);
    setLeaveKind(lv.type || 'annual');
    setLeaveReason(lv.reason || '');
    setLeaveApprover(lv.approverId || currentUser.managerId || '');
    setApproverSearch('');
    setLeaveCcIds(lv.ccIds || []);
    setCcSearch('');
    const uiSpans = lv.spans.map(toUISpan);
    setSpans(uiSpans);
    if (uiSpans[0]?.date) {
      const d = new Date(uiSpans[0].date);
      if (!isNaN(d.getTime())) {
        setCalMonth(d.getMonth());
        setCalYear(d.getFullYear());
      }
    }
    setIsModalOpen(true);
  };

  const toggleCalendarDay = (day: number) => {
    const dateStr = `${calYear}-${pad2(calMonth + 1)}-${pad2(day)}`;
    setSpans((prev) => {
      const exists = prev.some((s) => s.date === dateStr);
      if (exists) return prev.filter((s) => s.date !== dateStr);
      return [
        ...prev,
        { date: dateStr, period: 'full' as const, startTime: '08:30', endTime: '17:30', hours: 8, dayWeight: 1 },
      ].sort((a, b) => a.date.localeCompare(b.date));
    });
  };

  const updateSpanPeriod = (dateStr: string, period: UISpan['period'], customStart?: string, customEnd?: string) => {
    setSpans((prev) =>
      prev.map((s) => {
        if (s.date !== dateStr) return s;
        let st = s.startTime;
        let et = s.endTime;
        if (period === 'full') {
          st = '08:30';
          et = '17:30';
        } else if (period === 'morning') {
          st = '08:30';
          et = '12:30';
        } else if (period === 'afternoon') {
          st = '13:30';
          et = '17:30';
        } else {
          if (customStart) st = customStart;
          if (customEnd) et = customEnd;
        }
        const { hours, dayWeight } = calcRawHoursAndWeight(st, et);
        return { ...s, period, startTime: st, endTime: et, hours, dayWeight };
      })
    );
  };

  const handleSaveLeave = async (submitStatus: 'draft' | 'pending') => {
    if (spans.length === 0) {
      pushToast('Validation', 'Please select at least one day on the calendar.', 'error');
      return;
    }
    if (spans.some((sp) => sp.endTime <= sp.startTime)) {
      pushToast('Validation', 'End time must be after start time.', 'error');
      return;
    }
    if (submitStatus === 'pending') {
      if (!leaveApprover) {
        pushToast('Validation', 'Please select an approver.', 'error');
        return;
      }
      if (!leaveReason.trim()) {
        pushToast('Validation', 'Please enter a reason.', 'error');
        return;
      }
      if (teamRemainingPct < 50) {
        pushToast('Team Coverage < 50%', 'Too many team members are already on leave on these dates.', 'error');
        return;
      }
    }

    const dbSpans = spans.map((sp) => ({
      startAt: new Date(`${sp.date}T${sp.startTime}:00`).toISOString(),
      endAt: new Date(`${sp.date}T${sp.endTime}:00`).toISOString(),
    }));

    if (savingLeaveMode) return;
    setSavingLeaveMode(submitStatus);
    try {
      if (editingLeave) {
        await leaveService.updateLeave(editingLeave.id, {
          approverId: leaveApprover,
          type: leaveKind,
          reason: leaveReason.trim(),
          status: submitStatus,
          spans: dbSpans,
          ccIds: leaveCcIds,
        });
      } else {
        await leaveService.createLeave({
          userId: currentUser.id,
          approverId: leaveApprover,
          type: leaveKind,
          reason: leaveReason.trim(),
          status: submitStatus,
          spans: dbSpans,
          ccIds: leaveCcIds,
        });
      }

      if (submitStatus === 'pending') {
        const recipients = Array.from(new Set([leaveApprover, ...leaveCcIds].filter(Boolean)));
        for (const uid of recipients) {
          await notifyService.insertNotify({
            send_to_id: uid,
            create_by_id: currentUser.id,
            kind: 'leave',
            title: 'Leave Request',
            body: `${currentUser.name} requested ${leaveKind} leave: ${leaveReason.trim()}`,
          });
        }
        const approverUser = users.find((u) => u.id === leaveApprover);
        const toEmail = resolveUserEmail(approverUser?.email, appSettings.email_domain);
        const ccEmails = leaveCcIds
          .map((id) => resolveUserEmail(users.find((u) => u.id === id)?.email, appSettings.email_domain))
          .filter(Boolean);
        const kindLabel = LEAVE_KINDS.find((k) => k.value === leaveKind)?.label || leaveKind;
        const whenText = spans.map((s) => `${s.date} (${s.startTime} - ${s.endTime})`).join(', ');
        const hoursText = formatHoursText(spans);
        mailService.sendLeaveRequest({
          toEmail,
          ccEmails,
          applicantName: currentUser.name || currentUser.email,
          approverName: approverUser?.name || 'Approver',
          kind: kindLabel,
          whenText,
          hoursText,
          reason: leaveReason.trim(),
        }).catch(() => {});
      }

      pushToast(
        submitStatus === 'draft' ? 'Saved Draft' : 'Submitted',
        submitStatus === 'draft' ? 'Leave saved as draft.' : 'Leave request sent for approval.',
        'success'
      );
      await loadLeaves();
      setIsModalOpen(false);
    } catch (err) {
      console.error('Save leave error:', err);
      pushToast('Error', 'Could not save leave request.', 'error');
    } finally {
      setSavingLeaveMode(null);
    }
  };

  const handleDirectSend = async (lv: LeaveItem) => {
    await leaveService.updateLeaveStatus(lv.id, 'pending');
    const recipients = Array.from(new Set([lv.approverId, ...(lv.ccIds || [])].filter(Boolean) as string[]));
    for (const uid of recipients) {
      await notifyService.insertNotify({
        send_to_id: uid,
        create_by_id: currentUser.id,
        kind: 'leave',
        title: 'Leave Request',
        body: `${currentUser.name} requested ${lv.type} leave: ${lv.reason}`,
      });
    }
    const approverUser = users.find((u) => u.id === lv.approverId);
    const toEmail = resolveUserEmail(approverUser?.email, appSettings.email_domain);
    const ccEmails = (lv.ccIds || [])
      .map((id) => resolveUserEmail(users.find((u) => u.id === id)?.email, appSettings.email_domain))
      .filter(Boolean);
    const kindLabel = LEAVE_KINDS.find((k) => k.value === lv.type)?.label || lv.type;
    mailService.sendLeaveRequest({
      toEmail,
      ccEmails,
      applicantName: currentUser.name || currentUser.email,
      approverName: approverUser?.name || 'Approver',
      kind: kindLabel,
      whenText: lv.spans.map((s) => `${s.startAt.slice(0, 10)}`).join(', '),
      hoursText: formatHoursText(lv.spans.map(toUISpan)),
      reason: lv.reason || '',
    }).catch(() => {});
    pushToast('Sent', 'Leave request sent for approval.', 'success');
    await loadLeaves();
  };

  const handleApprove = async (lv: LeaveItem) => {
    try {
      await leaveService.updateLeaveStatus(lv.id, 'approved');
      const recipients = Array.from(new Set([lv.userId, ...(lv.ccIds || [])].filter(Boolean)));
      for (const uid of recipients) {
        await notifyService.insertNotify({
          send_to_id: uid,
          create_by_id: currentUser.id,
          kind: 'leave',
          title: 'Leave Approved',
          body: `${currentUser.name} approved leave request: ${lv.reason}`,
        });
      }
      const applicantUser = users.find((u) => u.id === lv.userId);
      const toEmail = resolveUserEmail(applicantUser?.email, appSettings.email_domain);
      const ccEmails = (lv.ccIds || [])
        .map((id) => resolveUserEmail(users.find((u) => u.id === id)?.email, appSettings.email_domain))
        .filter(Boolean);
      const kindLabel = LEAVE_KINDS.find((k) => k.value === lv.type)?.label || lv.type;
      mailService.sendLeaveApproved({
        toEmail,
        ccEmails,
        applicantName: applicantUser?.name || 'Employee',
        approverName: currentUser.name || currentUser.email,
        kind: kindLabel,
        whenText: lv.spans.map((s) => `${s.startAt.slice(0, 10)}`).join(', '),
        hoursText: formatHoursText(lv.spans.map(toUISpan)),
        reason: lv.reason || '',
      }).catch(() => {});
      pushToast('Approved', 'Leave request approved.', 'success');
      await loadLeaves();
    } catch (err) {
      console.error(err);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget || !rejectReply.trim() || isRejecting) return;
    setIsRejecting(true);
    try {
      await leaveService.updateLeaveStatus(rejectTarget.id, 'rejected', rejectReply.trim());
      const recipients = Array.from(new Set([rejectTarget.userId, ...(rejectTarget.ccIds || [])].filter(Boolean)));
      for (const uid of recipients) {
        await notifyService.insertNotify({
          send_to_id: uid,
          create_by_id: currentUser.id,
          kind: 'leave',
          title: 'Leave Rejected',
          body: `${currentUser.name} rejected leave: ${rejectReply.trim()}`,
        });
      }
      pushToast('Rejected', 'Leave request rejected.', 'info');
      await loadLeaves();
      setRejectTarget(null);
      setRejectReply('');
    } catch (err) {
      console.error(err);
      pushToast('Error', 'Could not reject leave request.', 'error');
    } finally {
      setIsRejecting(false);
    }
  };

  const handleWithdraw = async (lv: LeaveItem) => {
    await leaveService.updateLeaveStatus(lv.id, 'draft');
    pushToast('Withdrawn', 'Leave moved back to Draft.', 'info');
    await loadLeaves();
  };

  const handleDelete = async (lv: LeaveItem) => {
    const canAdminDelete = adminApp && isAllAdminTab;
    if (lv.status !== 'draft' && !canAdminDelete) return;
    if (canAdminDelete) {
      const reqName = users.find((u) => u.id === lv.userId)?.name || 'user';
      if (!confirm(`Delete leave request of ${reqName} ("${lv.reason || lv.type}")?`)) return;
    }
    try {
      await leaveService.deleteLeave(lv.id);
      pushToast('Deleted', 'Leave request deleted.', 'info');
      await loadLeaves();
    } catch (err) {
      console.error('Delete leave failed:', err);
      pushToast('Error', 'Could not delete leave request.', 'error');
    }
  };

  const handleRequestDelete = async (lv: LeaveItem) => {
    if (!confirm('Send a delete request for this leave to AdminApp?')) return;
    try {
      const adminAppUsers = users.filter(
        (u) =>
          (u.layout || '').toLowerCase() !== 'delete' &&
          isAdminAppRole(u.id, u.role, roles, userRoles)
      );
      if (adminAppUsers.length === 0) {
        pushToast('No AdminApp', 'No AdminApp user found to notify.', 'error');
        return;
      }
      const uiSpans = lv.spans.map(toUISpan);
      const timeSummary = formatHoursText(uiSpans);
      for (const adm of adminAppUsers) {
        await notifyService.insertNotify({
          send_to_id: adm.id,
          create_by_id: currentUser.id,
          kind: 'leave',
          title: 'Leave Delete Request',
          body: `${currentUser.name} requested to delete leave "${lv.reason || lv.type}" (${timeSummary}).`,
        });
      }
      pushToast('Request Sent', 'Delete request sent to AdminApp.', 'success');
    } catch (err) {
      console.error('Request delete leave failed:', err);
      pushToast('Error', 'Could not send delete request.', 'error');
    }
  };

  const teamsMap = useMemo(() => {
    const q = leaveLeftSearch.trim().toLowerCase();
    const map = new Map<string, typeof users>();
    users
      .filter((u) => u.layout !== 'delete' && (!q || u.name.toLowerCase().includes(q) || (u.team || '').toLowerCase().includes(q)))
      .forEach((u) => {
        const teamName = (u.team || 'General').toUpperCase();
        const arr = map.get(teamName) || [];
        arr.push(u);
        map.set(teamName, arr);
      });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [users, leaveLeftSearch]);

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayOffset = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
  const todayStr = `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}-${pad2(new Date().getDate())}`;

  const renderActionButtons = (lv: LeaveItem) => {
    if (!canInteract) return null;
    const isOwner = lv.userId === currentUser.id;
    const isApprover = lv.approverId === currentUser.id;

    return (
      <div className="flex items-center space-x-1">
        {isOwner && (lv.status === 'draft' || lv.status === 'rejected') && (
          <>
            <button
              type="button"
              onClick={() => openEditModal(lv)}
              className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#D68910]"
              title="Edit"
            >
              <Edit2 size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleDirectSend(lv)}
              className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#1D4ED8]"
              title="Send"
            >
              <SendIcon size={15} />
            </button>
          </>
        )}
        {isOwner && lv.status === 'pending' && (
          <button
            type="button"
            onClick={() => handleWithdraw(lv)}
            className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[var(--apex-control-fg)]"
            title="Withdraw"
          >
            <Undo2 size={15} />
          </button>
        )}
        {((isOwner && lv.status === 'draft') || isAllAdminTab) && (
          <button
            type="button"
            onClick={() => handleDelete(lv)}
            className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#DC2626]"
            title="Delete"
          >
            <Trash2 size={15} />
          </button>
        )}
        {isOwner && !isAllAdminTab && lv.status !== 'draft' && (
          <button
            type="button"
            onClick={() => handleRequestDelete(lv)}
            className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#D97706]"
            title="Request delete (notify AdminApp)"
          >
            <Trash2 size={15} />
          </button>
        )}
        {isApprover && lv.status === 'pending' && (
          <>
            <button
              type="button"
              onClick={() => handleApprove(lv)}
              className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#15803D]"
              title="Approve"
            >
              <Check size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                setRejectTarget(lv);
                setRejectReply('');
              }}
              className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#DC2626]"
              title="Reject"
            >
              <X size={16} />
            </button>
          </>
        )}
      </div>
    );
  };

  const formatDateDMY = (isoDate: string) => {
    const parts = isoDate.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : isoDate;
  };

  const sortSpans = (uiSpans: UISpan[]) =>
    [...uiSpans].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

  const formatWhenText = (uiSpans: UISpan[]) => {
    const ordered = sortSpans(uiSpans);
    if (ordered.length === 0) return '-';
    return ordered.map((s) => `${formatDateDMY(s.date)} ${s.startTime} - ${s.endTime}`).join('\n');
  };

  const formatHoursText = (uiSpans: UISpan[]) => {
    const ordered = sortSpans(uiSpans);
    if (ordered.length === 0) return '-';
    if (ordered.length === 1) {
      return `${formatDateDMY(ordered[0].date)} ${ordered[0].startTime} - ${ordered[0].endTime}`;
    }
    const uniqueDates = Array.from(new Set(ordered.map((s) => s.date)));
    const runs: string[][] = [];
    for (const d of uniqueDates) {
      const lastRun = runs[runs.length - 1];
      if (!lastRun) {
        runs.push([d]);
      } else {
        const prevMs = new Date(`${lastRun[lastRun.length - 1]}T00:00:00Z`).getTime();
        const currMs = new Date(`${d}T00:00:00Z`).getTime();
        if (Math.round((currMs - prevMs) / 86400000) === 1) {
          lastRun.push(d);
        } else {
          runs.push([d]);
        }
      }
    }
    return runs
      .map((run) =>
        run.length === 1
          ? formatDateDMY(run[0])
          : `${formatDateDMY(run[0])} - ${formatDateDMY(run[run.length - 1])}`
      )
      .join(', ');
  };

  const selectedCcSummary = useMemo(() => {
    if (leaveCcIds.length === 0) return '';
    const names = leaveCcIds.map((id) => users.find((u) => u.id === id)?.name).filter(Boolean);
    return names.length > 0 ? ` (${names.join(', ')})` : '';
  }, [leaveCcIds, users]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-[#2A2A2A] select-none text-[#1F1F1F] dark:text-[#F3F3F3] relative">
      {/* Top Filter Bar (LeaveView.xaml:27-117) */}
      <div className="flex items-center justify-between px-2.5 py-2 bg-[#F3F3F3] dark:bg-[#2A2A2A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px]">
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => loadLeaves(true)}
            className="apex-icon-btn mr-2.5"
            title="Refresh"
          >
            <RotateCw size={17} />
          </button>

          <ApexTextBox
            value={searchTerm}
            onChange={setSearchTerm}
            hint="Search"
            isSearch
            className="w-[180px] mr-2.5"
          />

          <ApexSegmentedToggle
            leftLabel="My leave"
            rightLabel="To review"
            isRightActive={leaveTab === 'review'}
            onChange={(right) => setLeaveTab(right ? 'review' : 'my')}
          />

          {adminApp && (
            <button
              type="button"
              onClick={() => setLeaveTab('all')}
              className={`ml-1.5 h-[30px] px-3 rounded-[4px] border text-[12px] font-medium transition-colors ${
                isAllAdminTab
                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] border-[var(--apex-theme-action-border)]'
                  : 'bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] border-[var(--apex-control-border)] hover:bg-[var(--apex-control-hover-bg)]'
              }`}
              title="All leaves (AdminApp)"
            >
              All ({allSystemLeaves.length})
            </button>
          )}

          <ApexTextBox
            value={selectedYear}
            onChange={setSelectedYear}
            hint="Year"
            align="center"
            className="w-[72px] ml-2.5"
          />

          {isToReview && canShowApproved && (
            <label className="flex items-center space-x-1.5 cursor-pointer ml-2.5">
              <input
                type="checkbox"
                checked={showApproved}
                onChange={(e) => setShowApproved(e.target.checked)}
                className="w-4 h-4 rounded border-gray-400 cursor-pointer"
              />
              <span className="text-[12px]">Show approved</span>
            </label>
          )}

          {leaveTab === 'my' && (
            <div className="flex items-center ml-3" title={`${myQuotaLeft} left · ${myQuotaUsed} used`}>
              <div className="w-[202px] h-[20px] mr-2 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[5px] overflow-hidden p-[1px]">
                <div
                  className="h-full rounded-[4px]"
                  style={{
                    width: `${Math.min(100, Math.round((myQuotaLeft / 15) * 100))}%`,
                    backgroundColor: getLevelColor((myQuotaLeft / 15) * 100),
                  }}
                />
              </div>
              <span className="text-[12px] text-[#1F1F1F] dark:text-[#F3F3F3]">
                {myQuotaLeft} / 15
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center">
          {isToReview && canShowQuota && (
            <button
              type="button"
              onClick={() => setIsLeaveLeftDrawerOpen(!isLeaveLeftDrawerOpen)}
              className="w-[30px] h-[30px] mx-2.5 flex items-center justify-center bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] hover:bg-[#EAEAEA] dark:hover:bg-[#3A3A3A]"
              title="Leave quota"
            >
              <UsersIcon size={15} />
            </button>
          )}

          {canInteract && (
            <button
              type="button"
              onClick={openNewModal}
              className="min-w-[100px] px-3 h-[30px] mx-2.5 bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] hover:opacity-90 text-[12px] font-medium rounded-[4px]"
            >
              New Leave
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsGridView(!isGridView)}
            className="apex-icon-btn"
            title="Switch View"
          >
            {isGridView ? <TableIcon size={18} /> : <LayoutGrid size={18} />}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className={`flex-1 overflow-auto ${isGridView ? 'p-3 bg-[#F3F3F3] dark:bg-[#3A3A3A]' : 'p-0'}`}>
        {isGridView ? (
          <div className="flex gap-4 h-full overflow-x-auto">
            {STATUS_GROUPS.map(({ key: st, label }) => {
              const items = filteredLeaves.filter((l) => l.status === st);
              if (items.length === 0) return null;
              return (
                <div key={st} className="w-[420px] shrink-0 flex flex-col max-h-full">
                  <div className="flex items-center px-2 py-2 shrink-0">
                    {renderGroupIcon(st)}
                    <span className="ml-2 text-[16px] font-semibold">{label}</span>
                    <span className="ml-1.5 text-[12px] opacity-70">[{items.length}]</span>
                  </div>
                  <div className="flex-1 overflow-y-auto pr-1 space-y-3">
                    {items.map((lv) => {
                      const reqUser = users.find((u) => u.id === lv.userId);
                      const appUser = users.find((u) => u.id === lv.approverId);
                      const uiSpans = lv.spans.map(toUISpan);
                      const covPct = calcTeamRemainingForSpans(lv.userId, uiSpans.map((s) => s.date), lv.id);
                      const ccFirst = (lv.ccIds || []).length > 0 ? users.find((u) => u.id === lv.ccIds![0]) : undefined;
                      const ccNames = (lv.ccIds || []).map((id) => users.find((u) => u.id === id)?.name).filter(Boolean).join(', ');
                      const kindLabel = LEAVE_KINDS.find((k) => k.value === lv.type)?.label || lv.type;
                      return (
                        <div
                          key={lv.id}
                          title={formatWhenText(uiSpans)}
                          className="w-[400px] min-h-[96px] bg-white dark:bg-[#2A2A2A] border border-[#E5E5E5] dark:border-[#4E4E4E] rounded-[4px] p-3 pr-4 text-[12px]"
                        >
                          <div className="flex items-start justify-between mb-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center">
                                <span
                                  className="w-2.5 h-2.5 rounded-full mr-2 shrink-0"
                                  style={{ backgroundColor: STATUS_DOT_COLOR[lv.status] || '#64748B' }}
                                />
                                <span className="font-bold truncate">{lv.reason || '-'}</span>
                              </div>
                              <div className="text-[12px] text-[#666666] dark:text-[#CCCCCC] truncate mt-1">
                                {kindLabel} · {STATUS_LABEL[lv.status] || lv.status} · {formatHoursText(uiSpans)}
                              </div>
                            </div>
                            <div className="ml-2 shrink-0" title={`${covPct}%`}>
                              <ApexProgressRing
                                value={covPct}
                                size={36}
                                strokeWidth={3}
                                color={getLevelColor(covPct)}
                              />
                            </div>
                          </div>
                          {lv.reply && <div className="text-[11px] text-[#DC2626] mb-1.5 truncate">Reply: {lv.reply}</div>}
                          <div className="flex items-start">
                            {(isToReview || isAllAdminTab) && (
                              <div className="w-[115px] shrink-0">
                                <div className="text-[11px] text-[#9A9A9A] mb-0.5">User</div>
                                <div className="flex items-center space-x-2 min-w-0">
                                  <ApexAvatar src={reqUser?.avatar} name={reqUser?.name} initials={reqUser?.initials} color={reqUser?.color} size={30} />
                                  <span className="truncate">{reqUser?.name || '-'}</span>
                                </div>
                              </div>
                            )}
                            {(!isToReview || isAllAdminTab) && (
                              <div className={`w-[115px] shrink-0 ${isAllAdminTab ? 'ml-2' : ''}`}>
                                <div className="text-[11px] text-[#9A9A9A] mb-0.5">Approver</div>
                                <div className="flex items-center space-x-2 min-w-0">
                                  <ApexAvatar src={appUser?.avatar} name={appUser?.name} initials={appUser?.initials} color={appUser?.color} size={30} />
                                  <span className="truncate">{appUser?.name || '-'}</span>
                                </div>
                              </div>
                            )}
                            <div className="w-[120px] ml-2 shrink-0" title={ccNames || undefined}>
                              <div className="text-[11px] text-[#9A9A9A] mb-0.5">Cc</div>
                              <div className="flex items-center space-x-1.5 min-w-0">
                                {ccFirst ? (
                                  <>
                                    <ApexAvatar src={ccFirst.avatar} name={ccFirst.name} initials={ccFirst.initials} color={ccFirst.color} size={30} />
                                    <span className="truncate flex-1">{ccFirst.name}</span>
                                    {(lv.ccIds?.length || 0) > 1 && (
                                      <span className="px-1.5 py-0.5 rounded-[8px] bg-[#E5E5E5] dark:bg-[#4E4E4E] text-[10px] shrink-0">
                                        +{(lv.ccIds?.length || 0) - 1}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-[#9A9A9A]">-</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex justify-end mt-1.5">
                            {renderActionButtons(lv)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3] font-semibold h-[32px] bg-[#F3F3F3] dark:bg-[#2A2A2A]">
                <th className="py-1.5 px-3 min-w-[200px]">Reason</th>
                <th className="py-1.5 px-3 w-[110px]">Status</th>
                <th className="py-1.5 px-3 w-[110px]">Types</th>
                <th className="py-1.5 px-3 w-[170px]">{isToReview || isAllAdminTab ? 'User' : 'Approver'}</th>
                {isAllAdminTab && <th className="py-1.5 px-3 w-[170px]">Approver</th>}
                <th className="py-1.5 px-3 w-[180px]">Cc</th>
                <th className="py-1.5 px-3 w-[70px] text-center">Team</th>
                <th className="py-1.5 px-3 w-[180px]">Hours</th>
                <th className="py-1.5 px-3 w-[180px]" />
              </tr>
            </thead>
            <tbody>
              {STATUS_GROUPS.map(({ key: st, label }) => {
                const items = filteredLeaves.filter((l) => l.status === st);
                if (items.length === 0) return null;
                return (
                  <React.Fragment key={st}>
                    <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] h-[32px]">
                      <td colSpan={isAllAdminTab ? 9 : 8} className="px-2 py-1">
                        <div className="flex items-center">
                          {renderGroupIcon(st)}
                          <span className="ml-2 text-[16px] font-semibold">{label}</span>
                          <span className="ml-1.5 text-[12px] opacity-70">[{items.length}]</span>
                        </div>
                      </td>
                    </tr>
                    {items.map((lv) => {
                      const reqUser = users.find((u) => u.id === lv.userId);
                      const appUser = users.find((u) => u.id === lv.approverId);
                      const person = isToReview || isAllAdminTab ? reqUser : appUser;
                      const ccUsers = (lv.ccIds || []).map((id) => users.find((u) => u.id === id)).filter(Boolean);
                      const uiSpans = lv.spans.map(toUISpan);
                      const covPct = calcTeamRemainingForSpans(lv.userId, uiSpans.map((s) => s.date), lv.id);
                      const kindLabel = LEAVE_KINDS.find((k) => k.value === lv.type)?.label || lv.type;
                      const whenText = formatWhenText(uiSpans);
                      return (
                        <tr key={lv.id} className="h-[40px] border-b border-[#E5E5E5] dark:border-[#4E4E4E] bg-white dark:bg-[#2A2A2A]">
                          <td className="py-1.5 px-3 max-w-[260px]">
                            <ApexHoverTooltip
                              maxWidth={320}
                              className="block w-full"
                              content={
                                <div className="text-[12px] whitespace-pre-line space-y-1">
                                  <div>{whenText || '-'}</div>
                                  {lv.reply && <div className="text-[#DC2626]">{lv.reply}</div>}
                                </div>
                              }
                            >
                              <div className="truncate">{lv.reason || '-'}</div>
                            </ApexHoverTooltip>
                          </td>
                          <td className="py-1.5 px-3">{STATUS_LABEL[lv.status] || lv.status}</td>
                          <td className="py-1.5 px-3">{kindLabel}</td>
                          <td className="py-1.5 px-3">
                            <div className="flex items-center space-x-2">
                              <ApexAvatar src={person?.avatar} name={person?.name} initials={person?.initials} color={person?.color} size={30} />
                              <span className="truncate">{person?.name || '-'}</span>
                            </div>
                          </td>
                          {isAllAdminTab && (
                            <td className="py-1.5 px-3">
                              <div className="flex items-center space-x-2">
                                <ApexAvatar src={appUser?.avatar} name={appUser?.name} initials={appUser?.initials} color={appUser?.color} size={30} />
                                <span className="truncate">{appUser?.name || '-'}</span>
                              </div>
                            </td>
                          )}
                          <td className="py-1.5 px-3" title={ccUsers.map((u) => u!.name).join(', ') || undefined}>
                            {ccUsers.length === 0 ? (
                              <span className="text-[#9A9A9A]">-</span>
                            ) : (
                              <div className="flex items-center space-x-2">
                                <ApexAvatar src={ccUsers[0]?.avatar} name={ccUsers[0]?.name} initials={ccUsers[0]?.initials} color={ccUsers[0]?.color} size={30} />
                                <span className="truncate flex-1">{ccUsers[0]?.name}</span>
                                {ccUsers.length > 1 && (
                                  <span className="px-1.5 py-0.5 rounded-[8px] bg-[#E5E5E5] dark:bg-[#4E4E4E] text-[10px]">
                                    +{ccUsers.length - 1}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <div className="inline-flex" title={`${covPct}%`}>
                              <ApexProgressRing value={covPct} size={30} strokeWidth={3} color={getLevelColor(covPct)} />
                            </div>
                          </td>
                          <td className="py-1.5 px-3 truncate" title={whenText || undefined}>
                            {formatHoursText(uiSpans)}
                          </td>
                          <td className="py-1.5 px-3">{renderActionButtons(lv)}</td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
              {filteredLeaves.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center text-xs text-gray-400 py-12">
                    No leave requests found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Leave quota Drawer with Split Timeline (Left: Quota, Right: Timeline) */}
      {isLeaveLeftDrawerOpen && (() => {
        const anchor = quotaTimelineMode === 'today' ? new Date() : quotaTimelineAnchor;
        const anchorYear = anchor.getFullYear();
        const anchorMonth = anchor.getMonth();
        const anchorDateStr = `${anchorYear}-${pad2(anchorMonth + 1)}-${pad2(anchor.getDate())}`;
        const todayStr = (() => {
          const n = new Date();
          return `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`;
        })();

        const shiftAnchor = (dir: -1 | 1) => {
          const d = new Date(anchor);
          if (quotaTimelineMode === 'today' || quotaTimelineMode === 'day') {
            setQuotaTimelineMode('day');
            d.setDate(d.getDate() + dir);
          } else if (quotaTimelineMode === 'week') {
            d.setDate(d.getDate() + dir * 7);
          } else if (quotaTimelineMode === 'month') {
            d.setMonth(d.getMonth() + dir);
          } else {
            d.setFullYear(d.getFullYear() + dir);
          }
          setQuotaTimelineAnchor(d);
        };

        type TimelineCol = { key: string; label: string; sub?: string; isToday?: boolean; isWeekStart?: boolean; dateStr?: string; monthIdx?: number; hourStart?: number };
        const columns: TimelineCol[] = [];
        let periodTitle = '';

        if (quotaTimelineMode === 'today' || quotaTimelineMode === 'day') {
          periodTitle = `${pad2(anchor.getDate())}/${pad2(anchorMonth + 1)}/${anchorYear}`;
          for (let h = 8; h <= 17; h++) {
            columns.push({
              key: `h-${h}`,
              label: `${pad2(h)}:00`,
              dateStr: anchorDateStr,
              hourStart: h,
              isToday: anchorDateStr === todayStr,
            });
          }
        } else if (quotaTimelineMode === 'week') {
          const dayOfWeek = anchor.getDay();
          const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
          const mon = new Date(anchorYear, anchorMonth, anchor.getDate() + diffToMon);
          const fri = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 4);
          periodTitle = `${pad2(mon.getDate())}/${pad2(mon.getMonth() + 1)} - ${pad2(fri.getDate())}/${pad2(fri.getMonth() + 1)}/${fri.getFullYear()}`;
          const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
          for (let i = 0; i < 5; i++) {
            const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
            const ds = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
            columns.push({
              key: ds,
              label: dayNames[i],
              sub: `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`,
              dateStr: ds,
              isToday: ds === todayStr,
            });
          }
        } else if (quotaTimelineMode === 'month') {
          const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const dowShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          periodTitle = `${monthNames[anchorMonth]} ${anchorYear}`;
          const daysCount = new Date(anchorYear, anchorMonth + 1, 0).getDate();
          for (let day = 1; day <= daysCount; day++) {
            const d = new Date(anchorYear, anchorMonth, day);
            const dow = d.getDay();
            if (dow === 0 || dow === 6) continue; // Skip Saturday & Sunday
            const ds = `${anchorYear}-${pad2(anchorMonth + 1)}-${pad2(day)}`;
            columns.push({
              key: ds,
              label: String(day),
              sub: dowShort[dow],
              dateStr: ds,
              isToday: ds === todayStr,
              isWeekStart: columns.length > 0 && dow === 1,
            });
          }
        } else {
          periodTitle = String(anchorYear);
          const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const nowM = new Date().getMonth();
          const nowY = new Date().getFullYear();
          for (let m = 0; m < 12; m++) {
            columns.push({
              key: `m-${m}`,
              label: monthNames[m],
              monthIdx: m,
              isToday: anchorYear === nowY && m === nowM,
            });
          }
        }

        const startResizeCell = (e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          const startX = e.clientX;
          const startW = quotaCellWidth;
          const onMove = (ev: MouseEvent) => {
            const next = Math.max(28, Math.min(180, startW + (ev.clientX - startX)));
            setQuotaCellWidth(next);
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        };

        // Index coverageLeaves by userId for fast lookup
        const userLeavesMap = new Map<string, Array<{ lv: LeaveItem; span: UISpan }>>();
        coverageLeaves.forEach((lv) => {
          if (lv.status === 'rejected' || lv.status === 'draft') return;
          const arr = userLeavesMap.get(lv.userId) || [];
          lv.spans.forEach((sp) => {
            arr.push({ lv, span: toUISpan(sp) });
          });
          userLeavesMap.set(lv.userId, arr);
        });

        return (
          <div className="fixed inset-0 z-40 flex justify-end">
            <div className="flex-1 bg-black/40 backdrop-blur-[1px]" onClick={() => setIsLeaveLeftDrawerOpen(false)} />
            <div className="w-[1220px] max-w-[97vw] h-full bg-white dark:bg-[#2A2A2A] border-l border-[#D4D4D4] dark:border-[#6A6A6A] flex flex-col overflow-hidden shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E5E5] dark:border-[#4E4E4E] shrink-0">
                <span className="font-semibold text-[16px]">Leave Quota &amp; Timeline</span>
                <button
                  type="button"
                  onClick={() => setIsLeaveLeftDrawerOpen(false)}
                  className="text-[#9A9A9A] hover:text-[#1F1F1F] dark:hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Unified Toolbar: Search + Time Filter + Navigation + Cell Width */}
              <div className="px-3 py-2 bg-[#F7F7F7] dark:bg-[#242424] border-b border-[#E5E5E5] dark:border-[#4E4E4E] flex items-center justify-between flex-wrap gap-2 shrink-0">
                <div className="flex items-center space-x-2">
                  <ApexTextBox
                    value={leaveLeftSearch}
                    onChange={setLeaveLeftSearch}
                    hint="Search"
                    isSearch
                    className="w-[210px]"
                  />
                  <div className="flex items-center space-x-1">
                    {(
                      [
                        { id: 'today', label: 'Today' },
                        { id: 'day', label: 'Day' },
                        { id: 'week', label: 'Week' },
                        { id: 'month', label: 'Month' },
                        { id: 'year', label: 'Year' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setQuotaTimelineMode(m.id);
                          if (m.id === 'today') setQuotaTimelineAnchor(new Date());
                          if (m.id === 'month') setQuotaCellWidth(36);
                          else if (m.id === 'week') setQuotaCellWidth(96);
                          else setQuotaCellWidth(64);
                        }}
                        className={`px-2.5 h-[28px] rounded-[4px] text-[11px] font-medium transition-colors ${
                          quotaTimelineMode === m.id
                            ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
                            : 'bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#555] hover:bg-gray-100 dark:hover:bg-[#3A3A3A]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => shiftAnchor(-1)}
                    className="w-6 h-6 rounded border border-[#D4D4D4] dark:border-[#555] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[#3A3A3A]"
                    title="Previous"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="text-[12px] font-semibold min-w-[125px] text-center">{periodTitle}</span>
                  <button
                    type="button"
                    onClick={() => shiftAnchor(1)}
                    className="w-6 h-6 rounded border border-[#D4D4D4] dark:border-[#555] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[#3A3A3A]"
                    title="Next"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>

                <div className="flex items-center space-x-3 text-[11px] text-gray-500">
                  <label className="flex items-center space-x-1.5" title="Drag slider or column borders to resize cells">
                    <span>Width</span>
                    <input
                      type="range"
                      min={28}
                      max={160}
                      value={quotaCellWidth}
                      onChange={(e) => setQuotaCellWidth(Number(e.target.value))}
                      className="w-[72px] h-1 accent-[var(--apex-theme-action-bg)] cursor-pointer"
                    />
                  </label>
                  <span className="flex items-center space-x-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D]" />
                    <span>Approved</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
                    <span>Pending</span>
                  </span>
                </div>
              </div>

              {/* Unified Single Table: Left Sticky Quota Row = Exact Row Master for Right Timeline */}
              <div className="flex-1 overflow-auto">
                <table className="border-collapse text-[11px]" style={{ width: 'max-content', minWidth: '100%' }}>
                  <thead className="sticky top-0 z-20 bg-[#F3F3F3] dark:bg-[#242424]">
                    <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E]">
                      <th className="sticky left-0 z-30 bg-[#F3F3F3] dark:bg-[#242424] px-3 py-2 text-left font-semibold w-[260px] min-w-[260px] max-w-[260px] border-r-2 border-[#D4D4D4] dark:border-[#555]">
                        <div className="flex items-center justify-between">
                          <span>Member</span>
                          <span className="text-[10px] font-normal text-[#9A9A9A]">Quota (15d)</span>
                        </div>
                      </th>
                      {columns.map((col) => (
                        <th
                          key={col.key}
                          style={{ width: `${quotaCellWidth}px`, minWidth: `${quotaCellWidth}px` }}
                          className={`relative px-1 py-1.5 text-center font-medium border-r border-[#EDEDED] dark:border-[#3D3D3D] select-none ${
                            col.isWeekStart ? 'border-l-2 border-l-[#2563EB] dark:border-l-[#60A5FA]' : ''
                          } ${col.isToday ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold' : ''}`}
                        >
                          <div>{col.label}</div>
                          {col.sub && <div className="text-[9px] font-normal opacity-75">{col.sub}</div>}
                          <div
                            onMouseDown={startResizeCell}
                            title="Drag to resize column width"
                            className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-blue-500/40"
                          />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {teamsMap.map(([teamName, members]) => (
                      <React.Fragment key={teamName}>
                        <tr className="bg-[#FAFAFA] dark:bg-[#222222] border-b border-[#E5E5E5] dark:border-[#4E4E4E]">
                          <td className="sticky left-0 z-10 bg-[#FAFAFA] dark:bg-[#222222] px-3 py-1.5 font-semibold text-[12px] text-gray-700 dark:text-gray-200 border-r-2 border-[#D4D4D4] dark:border-[#555]">
                            {teamName}
                          </td>
                          <td colSpan={columns.length} className="bg-[#FAFAFA] dark:bg-[#222222]" />
                        </tr>
                        {members.map((m) => {
                          const left = Math.max(0, Math.round((15 - calcUserQuotaUsed(m.id)) * 10) / 10);
                          const entries = userLeavesMap.get(m.id) || [];
                          return (
                            <tr
                              key={m.id}
                              className="border-b border-[#EDEDED] dark:border-[#3D3D3D] h-[42px] hover:bg-gray-50/70 dark:hover:bg-[#323232]"
                            >
                              {/* Master Quota Row Cell (sticky left) */}
                              <td className="sticky left-0 z-10 bg-white dark:bg-[#2A2A2A] px-3 py-1 border-r-2 border-[#D4D4D4] dark:border-[#555] w-[260px] min-w-[260px] max-w-[260px]">
                                <div className="flex items-center justify-between text-[12px]">
                                  <div className="flex items-center space-x-2 min-w-0 pr-2">
                                    <ApexAvatar src={m.avatar} name={m.name} initials={m.initials} color={m.color} size={28} />
                                    <span className="truncate font-medium">{m.name}</span>
                                  </div>
                                  <ApexProgressRing
                                    value={left}
                                    max={15}
                                    size={30}
                                    strokeWidth={3}
                                    color={getLevelColor((left / 15) * 100)}
                                    label={left}
                                  />
                                </div>
                              </td>

                              {/* Synchronized Timeline Cells */}
                              {columns.map((col) => {
                                const weekBorder = col.isWeekStart ? 'border-l-2 border-l-[#2563EB] dark:border-l-[#60A5FA]' : '';
                                if (quotaTimelineMode === 'year' && col.monthIdx !== undefined) {
                                  const prefix = `${anchorYear}-${pad2(col.monthIdx + 1)}-`;
                                  const matched = entries.filter((e) => e.span.date.startsWith(prefix));
                                  const totalDays = Math.round(matched.reduce((s, e) => s + e.span.dayWeight, 0) * 10) / 10;
                                  const hasApproved = matched.some((e) => e.lv.status === 'approved');
                                  return (
                                    <td
                                      key={col.key}
                                      style={{ width: `${quotaCellWidth}px`, minWidth: `${quotaCellWidth}px` }}
                                      className={`px-0.5 py-1 text-center border-r border-[#EDEDED] dark:border-[#3D3D3D] ${weekBorder} ${
                                        col.isToday ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                                      }`}
                                      title={
                                        matched.length > 0
                                          ? matched
                                              .map((e) => `${e.span.date} (${e.span.startTime}-${e.span.endTime}) · ${e.lv.status} · ${e.lv.reason || ''}`)
                                              .join('\n')
                                          : undefined
                                      }
                                    >
                                      {totalDays > 0 && (
                                        <span
                                          className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                                          style={{ backgroundColor: hasApproved ? '#15803D' : '#D97706' }}
                                        >
                                          {totalDays}d
                                        </span>
                                      )}
                                    </td>
                                  );
                                }

                                if ((quotaTimelineMode === 'today' || quotaTimelineMode === 'day') && col.hourStart !== undefined) {
                                  const slotStart = col.hourStart * 60;
                                  const slotEnd = (col.hourStart + 1) * 60;
                                  const hit = entries.find((e) => {
                                    if (e.span.date !== col.dateStr) return false;
                                    const [sh, sm] = e.span.startTime.split(':').map(Number);
                                    const [eh, em] = e.span.endTime.split(':').map(Number);
                                    const sMin = sh * 60 + sm;
                                    const eMin = eh * 60 + em;
                                    return sMin < slotEnd && eMin > slotStart;
                                  });
                                  return (
                                    <td
                                      key={col.key}
                                      style={{ width: `${quotaCellWidth}px`, minWidth: `${quotaCellWidth}px` }}
                                      className={`p-0.5 border-r border-[#EDEDED] dark:border-[#3D3D3D] ${weekBorder} ${
                                        col.isToday ? 'bg-blue-50/30 dark:bg-blue-950/15' : ''
                                      }`}
                                      title={
                                        hit
                                          ? `${hit.span.date} ${hit.span.startTime}-${hit.span.endTime} (${hit.lv.status}) ${hit.lv.reason || ''}`
                                          : undefined
                                      }
                                    >
                                      {hit && (
                                        <div
                                          className="h-6 rounded-[3px] w-full"
                                          style={{
                                            backgroundColor: hit.lv.status === 'approved' ? '#15803D' : '#D97706',
                                          }}
                                        />
                                      )}
                                    </td>
                                  );
                                }

                                // Week / Month cell (Mon-Fri only)
                                const matched = entries.filter((e) => e.span.date === col.dateStr);
                                const daySum = Math.round(matched.reduce((s, e) => s + e.span.dayWeight, 0) * 10) / 10;
                                const hit = matched[0];
                                return (
                                  <td
                                    key={col.key}
                                    style={{ width: `${quotaCellWidth}px`, minWidth: `${quotaCellWidth}px` }}
                                    className={`p-0.5 text-center border-r border-[#EDEDED] dark:border-[#3D3D3D] ${weekBorder} ${
                                      col.isToday ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                                    }`}
                                    title={
                                      matched.length > 0
                                        ? matched
                                            .map((e) => `${e.span.date} ${e.span.startTime}-${e.span.endTime} (${e.lv.status}) ${e.lv.reason || ''}`)
                                            .join('\n')
                                        : undefined
                                    }
                                  >
                                    {hit && (
                                      <div
                                        className="h-6 rounded-[3px] text-white text-[10px] font-semibold flex items-center justify-center px-1 truncate"
                                        style={{
                                          backgroundColor: hit.lv.status === 'approved' ? '#15803D' : '#D97706',
                                        }}
                                      >
                                        {quotaCellWidth >= 72
                                          ? `${hit.span.startTime.slice(0, 5)}-${hit.span.endTime.slice(0, 5)}`
                                          : daySum >= 1
                                          ? '1'
                                          : String(daySum)}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* New / Edit Leave Modal (LeaveView.xaml:386-650) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
          <div className="bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-4 w-[820px] max-w-[95vw] max-h-[680px] flex flex-col relative">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-3 right-3 text-gray-500 hover:text-black dark:hover:text-white z-10"
            >
              <X size={18} />
            </button>

            <div className="grid grid-cols-[1fr,350px] gap-4 flex-1 min-h-0">
              {/* Left Column */}
              <div className="flex flex-col min-h-0">
                <h3 className="font-semibold text-[16px] mb-3 shrink-0">
                  {editingLeave ? 'Edit Leave' : 'New Leave'}
                </h3>

                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 shrink-0">Types</label>
                <div className="mb-3 shrink-0">
                  <ApexSelect
                    value={leaveKind}
                    onChange={setLeaveKind}
                    options={LEAVE_KINDS.filter((k) => k.value !== 'annual' || myQuotaLeft > 0 || editingLeave?.type === 'annual').map((k) => ({
                      value: k.value,
                      label: k.label,
                    }))}
                  />
                </div>

                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 shrink-0">Reason</label>
                <textarea
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  className="w-full min-h-[64px] p-2.5 mb-3 shrink-0 border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] rounded-[4px] text-[12px] focus:outline-none focus:border-[var(--apex-control-hover-border)]"
                />

                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 shrink-0">Approver</label>
                <div className="mb-3 shrink-0">
                  <ApexSelect
                    value={leaveApprover}
                    searchable
                    itemVariant="card"
                    onChange={setLeaveApprover}
                    options={approverCandidates.map((u) => ({
                      value: u.id,
                      label: u.name,
                      searchText: `${u.name} ${u.team || ''}`,
                    }))}
                    renderOption={(opt) => {
                      const u = approverCandidates.find((x) => x.id === opt.value);
                      return (
                        <div className="flex items-center space-x-2 min-w-0">
                          <ApexAvatar src={u?.avatar} name={u?.name} initials={u?.initials} color={u?.color} size={30} />
                          <span className="truncate">{opt.label}</span>
                        </div>
                      );
                    }}
                  />
                </div>

                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 shrink-0">
                  <span>Cc</span>
                  <span className="text-[#9A9A9A] font-normal">{selectedCcSummary}</span>
                </label>
                <div className="relative mb-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsCcDropdownOpen((v) => !v)}
                    className="w-full h-[30px] px-2.5 flex items-center justify-between border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] rounded-[4px] text-[12px] hover:border-[var(--apex-control-hover-border)]"
                  >
                    <span className="truncate text-left">
                      {leaveCcIds.length === 0
                        ? 'Select Cc...'
                        : leaveCcIds
                            .map((id) => users.find((u) => u.id === id)?.name)
                            .filter(Boolean)
                            .join(', ')}
                    </span>
                    <ChevronDown size={14} className="text-[#9A9A9A] shrink-0 ml-1" />
                  </button>
                  {isCcDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setIsCcDropdownOpen(false)} />
                      <div className="absolute left-0 right-0 mt-1 z-40 bg-[var(--apex-control-bg)] border border-[var(--apex-popup-border)] rounded-[4px] shadow-lg p-2 space-y-1.5">
                        <ApexTextBox
                          value={ccSearch}
                          onChange={setCcSearch}
                          hint="Search"
                          isSearch
                          className="w-full"
                        />
                        <div className="max-h-[180px] overflow-y-auto space-y-1">
                          {ccCandidates.map((u) => (
                            <label
                              key={u.id}
                              className="flex items-center space-x-2 px-1.5 py-1 rounded-[4px] hover:bg-[var(--apex-control-hover-bg)] text-[12px] cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={leaveCcIds.includes(u.id)}
                                onChange={(e) =>
                                  setLeaveCcIds((prev) =>
                                    e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                                  )
                                }
                                className="w-3.5 h-3.5 shrink-0"
                              />
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={26} />
                              <span className="truncate">{u.name}</span>
                            </label>
                          ))}
                          {ccCandidates.length === 0 && (
                            <div className="text-[11px] text-[#9A9A9A] text-center py-3">No matching users</div>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Spans list */}
                <div className="flex-1 overflow-y-auto min-h-0 space-y-2">
                  {spans.map((sp) => (
                    <div key={sp.date} className="flex items-center space-x-2 text-[12px]">
                      <span className="w-[92px] shrink-0">{sp.date}</span>
                      <ApexSelect
                        value={sp.period}
                        onChange={(val) => updateSpanPeriod(sp.date, val as UISpan['period'])}
                        className="w-[110px]"
                        options={[
                          { value: 'full', label: 'Full' },
                          { value: 'morning', label: 'Morning' },
                          { value: 'afternoon', label: 'Afternoon' },
                          { value: 'custom', label: 'Custom' },
                        ]}
                      />
                      <input
                        type="time"
                        disabled={sp.period !== 'custom'}
                        value={sp.startTime}
                        onChange={(e) => updateSpanPeriod(sp.date, 'custom', e.target.value, sp.endTime)}
                        className="w-[64px] h-[30px] px-1 border border-[var(--apex-control-border)] rounded-[4px] text-[11px] bg-[var(--apex-control-bg)] disabled:opacity-60"
                      />
                      <input
                        type="time"
                        disabled={sp.period !== 'custom'}
                        value={sp.endTime}
                        onChange={(e) => updateSpanPeriod(sp.date, 'custom', sp.startTime, e.target.value)}
                        className="w-[64px] h-[30px] px-1 border border-[var(--apex-control-border)] rounded-[4px] text-[11px] bg-[var(--apex-control-bg)] disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setSpans((prev) => prev.filter((x) => x.date !== sp.date))}
                        className="w-[30px] h-[30px] rounded-[4px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A] hover:text-red-500 shrink-0"
                        title="Remove"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Bottom Actions */}
                <div className="flex justify-end space-x-2 mt-3 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(savingLeaveMode)}
                    onClick={() => { if (!savingLeaveMode) setIsModalOpen(false); }}
                    className="px-4 h-[30px] rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[12px] hover:bg-[var(--apex-control-hover-bg)] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Cancel
                  </button>
                  <ApexActionButton
                    type="button"
                    variant="secondary"
                    loading={savingLeaveMode === 'draft'}
                    disabled={Boolean(savingLeaveMode)}
                    onClick={() => handleSaveLeave('draft')}
                    className="px-4 h-[30px] text-[12px]"
                  >
                    Save
                  </ApexActionButton>
                  <ApexActionButton
                    type="button"
                    variant="primary"
                    loading={savingLeaveMode === 'pending'}
                    disabled={Boolean(savingLeaveMode)}
                    onClick={() => handleSaveLeave('pending')}
                    className="px-4 h-[30px] text-[12px]"
                  >
                    Send
                  </ApexActionButton>
                </div>
              </div>

              {/* Right Column: Calendar */}
              <div className="pt-7 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 0) {
                        setCalMonth(11);
                        setCalYear((y) => y - 1);
                      } else setCalMonth((m) => m - 1);
                    }}
                    className="w-[30px] h-[30px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] rounded-[4px]"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-[12px] font-semibold">
                    {new Date(calYear, calMonth).toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 11) {
                        setCalMonth(0);
                        setCalYear((y) => y + 1);
                      } else setCalMonth((m) => m + 1);
                    }}
                    className="w-[30px] h-[30px] flex items-center justify-center hover:bg-[var(--apex-control-hover-bg)] rounded-[4px]"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className="grid grid-cols-7 text-center text-[12px] opacity-70 h-[28px] items-center mb-1">
                  {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <div key={d}>{d}</div>)}
                </div>
                <div className="grid grid-cols-7 text-center text-[12px]">
                  {(() => {
                    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
                    const trailingCount = Math.max(0, 42 - firstDayOffset - daysInMonth);
                    return (
                      <>
                        {Array.from({ length: firstDayOffset }, (_, i) => {
                          const d = prevMonthDays - firstDayOffset + 1 + i;
                          return (
                            <div key={`prev-${i}`} className="w-10 h-10 m-0.5 flex items-center justify-center opacity-30 pointer-events-none">
                              {d}
                            </div>
                          );
                        })}
                        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                          const dStr = `${calYear}-${pad2(calMonth + 1)}-${pad2(day)}`;
                          const selected = spans.some((s) => s.date === dStr);
                          const isToday = dStr === todayStr;
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => toggleCalendarDay(day)}
                              className={`w-10 h-10 m-0.5 rounded-[6px] text-[12px] flex items-center justify-center transition-colors ${
                                selected
                                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
                                  : 'hover:bg-[var(--apex-control-hover-bg)]'
                              } ${isToday ? 'border border-[var(--apex-theme-action-bg)]' : 'border border-transparent'}`}
                            >
                              {day}
                            </button>
                          );
                        })}
                        {Array.from({ length: trailingCount }, (_, i) => (
                          <div key={`next-${i}`} className="w-10 h-10 m-0.5 flex items-center justify-center opacity-30 pointer-events-none">
                            {i + 1}
                          </div>
                        ))}
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal (LeaveView.xaml:651-692) */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-4 w-[380px]">
            <h3 className="font-semibold text-[13px] mb-3">Reject</h3>
            <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Reason</label>
            <textarea
              value={rejectReply}
              onChange={(e) => setRejectReply(e.target.value)}
              className="w-full min-h-[72px] p-2.5 mb-3 border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] rounded-[4px] text-[12px] focus:outline-none"
            />
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                disabled={isRejecting}
                onClick={() => { if (!isRejecting) setRejectTarget(null); }}
                className="px-3 h-[30px] rounded-[4px] border border-[var(--apex-control-border)] text-[12px] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <ApexActionButton
                type="button"
                variant="primary"
                loading={isRejecting}
                disabled={!rejectReply.trim()}
                onClick={handleConfirmReject}
                className="px-4 h-[30px] text-[12px]"
              >
                Reject
              </ApexActionButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
