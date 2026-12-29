import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  RotateCw,
  Plus,
  Calendar as CalendarIcon,
  List as ListIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MapPin,
  Video,
  Clock,
  Users,
  X,
  Check,
  AlertTriangle,
  ExternalLink,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import {
  meetingService,
  MeetingItem,
  MeetingRoom,
  MeetingStatus,
  calcMeetingHours,
} from '@/services/meetingService';
import { timesheetService, TimeSheetTypeOption } from '@/services/timesheetService';
import { notifyService } from '@/services/notifyService';
import { getSupabase } from '@/services/supabase';
import {
  ApexActionButton,
  ApexAvatar,
  ApexDotsLoader,
  ApexSelect,
  ApexTextBox,
} from '@/components/ui/ApexControls';

const getMonday = (d: Date): Date => {
  const res = new Date(d);
  res.setHours(0, 0, 0, 0);
  const day = res.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  res.setDate(res.getDate() + diff);
  return res;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const toDateInput = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const toTimeInput = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

const formatDateShort = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const formatTimeRange = (startIso: string, endIso: string) => {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return '-';
  return `${pad2(s.getHours())}:${pad2(s.getMinutes())} – ${pad2(e.getHours())}:${pad2(e.getMinutes())}`;
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const MeetingView: React.FC = () => {
  const { currentUser, users, projects, isAdminApp, can, pushToast } = useAppStore();

  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [rooms, setRooms] = useState<MeetingRoom[]>([]);
  const [tsTypes, setTsTypes] = useState<TimeSheetTypeOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine' | 'attending'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<MeetingItem | null>(null);
  const [mTitle, setMTitle] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mDate, setMDate] = useState(() => toDateInput(new Date()));
  const [mStart, setMStart] = useState('09:00');
  const [mEnd, setMEnd] = useState('10:00');
  const [mRoomId, setMRoomId] = useState('');
  const [mLink, setMLink] = useState('');
  const [mProjectId, setMProjectId] = useState('');
  const [mTypeId, setMTypeId] = useState('');
  const [mAttendeeIds, setMAttendeeIds] = useState<string[]>([]);
  const [mStatus, setMStatus] = useState<MeetingStatus>('scheduled');
  const [isSaving, setIsSaving] = useState(false);
  const [isAttendeeDropdownOpen, setIsAttendeeDropdownOpen] = useState(false);
  const [attendeeSearch, setAttendeeSearch] = useState('');
  const attendeeDropRef = useRef<HTMLDivElement>(null);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const tsTypeMap = useMemo(() => new Map(tsTypes.map((t) => [t.id, t])), [tsTypes]);

  const activeUsers = useMemo(
    () =>
      users
        .filter((u) => (u.layout || '').toLowerCase() !== 'delete')
        .sort((a, b) => (a.team || '').localeCompare(b.team || '') || a.name.localeCompare(b.name)),
    [users]
  );

  const activeProjects = useMemo(
    () =>
      projects
        .filter((p) => p.status !== 'archive')
        .sort((a, b) => (a.key || '').localeCompare(b.key || '') || a.name.localeCompare(b.name)),
    [projects]
  );

  const loadAll = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      const [mtgs, rms, types] = await Promise.all([
        meetingService.fetchMeetings(),
        meetingService.fetchRooms(),
        timesheetService.fetchTimeSheetTypes(),
      ]);
      setMeetings(mtgs);
      setRooms(rms);
      setTsTypes(types);
    } catch (err) {
      console.error('Failed to load meetings:', err);
      pushToast('Error', 'Could not load meetings.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadAll(true);
    const supabase = getSupabase();
    const ch = supabase
      .channel('meeting-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Meeting' }, () => loadAll(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Meeting_Room' }, () => loadAll(false))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  useEffect(() => {
    if (!isAttendeeDropdownOpen) return;
    const onDown = (e: PointerEvent) => {
      if (attendeeDropRef.current && !attendeeDropRef.current.contains(e.target as Node)) {
        setIsAttendeeDropdownOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [isAttendeeDropdownOpen]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [weekStart]);

  const filteredMeetings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return meetings.filter((m) => {
      if (scopeFilter === 'mine' && m.organizerId !== currentUser.id) return false;
      if (
        scopeFilter === 'attending' &&
        m.organizerId !== currentUser.id &&
        !m.attendeeIds.includes(currentUser.id)
      ) {
        return false;
      }
      if (q) {
        const proj = projectMap.get(m.projectId);
        const hay = `${m.title} ${m.description} ${m.locationLabel} ${proj?.name || ''} ${proj?.key || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [meetings, scopeFilter, currentUser.id, searchTerm, projectMap]);

  const defaultMeetingTypeId = useMemo(() => {
    const exact = tsTypes.find((t) => /meeting/i.test(t.type));
    if (exact) return exact.id;
    const learning = tsTypes.find((t) => /learning/i.test(t.type));
    return learning?.id || tsTypes[0]?.id || '';
  }, [tsTypes]);

  const defaultProjectId = useMemo(() => {
    const apex = activeProjects.find((p) => (p.key || '').toUpperCase() === 'APEX' || p.layout === 'timesheet');
    return apex?.id || activeProjects[0]?.id || '';
  }, [activeProjects]);

  const openCreateModal = (presetDate?: Date) => {
    setEditingMeeting(null);
    setMTitle('');
    setMDesc('');
    setMDate(toDateInput(presetDate || new Date()));
    setMStart('09:00');
    setMEnd('10:00');
    setMRoomId(rooms[0]?.id || '');
    setMLink('');
    setMProjectId(defaultProjectId);
    setMTypeId(defaultMeetingTypeId);
    setMAttendeeIds([]);
    setMStatus('scheduled');
    setAttendeeSearch('');
    setIsAttendeeDropdownOpen(false);
    setIsModalOpen(true);
  };

  const openEditModal = (mtg: MeetingItem) => {
    const s = new Date(mtg.startAt);
    const e = new Date(mtg.endAt);
    setEditingMeeting(mtg);
    setMTitle(mtg.title);
    setMDesc(mtg.description);
    setMDate(toDateInput(s));
    setMStart(toTimeInput(s));
    setMEnd(toTimeInput(e));
    setMRoomId(mtg.roomId || '');
    setMLink(mtg.meetingLink || '');
    setMProjectId(mtg.projectId || defaultProjectId);
    setMTypeId(mtg.timesheetTypeId || defaultMeetingTypeId);
    setMAttendeeIds(mtg.attendeeIds.filter((id) => id !== mtg.organizerId));
    setMStatus(mtg.status);
    setAttendeeSearch('');
    setIsAttendeeDropdownOpen(false);
    setIsModalOpen(true);
  };

  const draftStartIso = useMemo(() => {
    const d = new Date(`${mDate}T${mStart}:00`);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }, [mDate, mStart]);

  const draftEndIso = useMemo(() => {
    const d = new Date(`${mDate}T${mEnd}:00`);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }, [mDate, mEnd]);

  const draftDuration = useMemo(() => {
    if (!draftStartIso || !draftEndIso) return 0;
    return calcMeetingHours(draftStartIso, draftEndIso);
  }, [draftStartIso, draftEndIso]);

  const selectedRoom = roomMap.get(mRoomId);

  const roomConflict = useMemo(() => {
    if (!mRoomId || selectedRoom?.isOnline || !draftStartIso || !draftEndIso) return null;
    const s = new Date(draftStartIso).getTime();
    const e = new Date(draftEndIso).getTime();
    if (e <= s) return null;
    return meetings.find((m) => {
      if (editingMeeting && m.id === editingMeeting.id) return false;
      if (m.status === 'cancelled') return false;
      if (m.roomId !== mRoomId) return false;
      const ms = new Date(m.startAt).getTime();
      const me = new Date(m.endAt).getTime();
      return s < me && e > ms;
    }) || null;
  }, [mRoomId, selectedRoom, draftStartIso, draftEndIso, meetings, editingMeeting]);

  const canEditMeeting = (m: MeetingItem) =>
    isAdminApp() || can('can_setup') || m.organizerId === currentUser.id;

  const notifyParticipants = async (ids: string[], title: string, body: string) => {
    const unique = Array.from(new Set(ids.filter((id) => id && id !== currentUser.id)));
    for (const uid of unique) {
      await notifyService
        .insertNotify({
          send_to_id: uid,
          create_by_id: currentUser.id,
          kind: 'meeting',
          title,
          body,
        })
        .catch(() => {});
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!mTitle.trim()) {
      pushToast('Required', 'Please enter a meeting title.', 'error');
      return;
    }
    if (!draftStartIso || !draftEndIso || new Date(draftEndIso) <= new Date(draftStartIso)) {
      pushToast('Invalid Time', 'End time must be after start time.', 'error');
      return;
    }
    if (!mProjectId || !mTypeId) {
      pushToast('Required', 'Please select Project and TimeSheet Type for auto-sync.', 'error');
      return;
    }
    if (roomConflict && mStatus !== 'cancelled') {
      pushToast('Room Conflict', `Room is already booked for "${roomConflict.title}".`, 'error');
      return;
    }

    setIsSaving(true);
    try {
      const locationLabel = selectedRoom?.name || (mLink.trim() ? 'Online' : 'Office');
      const fullAttendees = Array.from(new Set([editingMeeting?.organizerId || currentUser.id, ...mAttendeeIds]));

      if (editingMeeting) {
        const updated = await meetingService.updateMeeting(editingMeeting.id, {
          title: mTitle,
          description: mDesc,
          startAt: draftStartIso,
          endAt: draftEndIso,
          roomId: mRoomId || null,
          locationLabel,
          meetingLink: mLink || null,
          attendeeIds: fullAttendees,
          projectId: mProjectId,
          timesheetTypeId: mTypeId,
          status: mStatus,
        });
        await notifyParticipants(
          fullAttendees,
          mStatus === 'cancelled' ? `Meeting Cancelled: ${updated.title}` : `Meeting Updated: ${updated.title}`,
          `${formatDateShort(updated.startAt)} · ${formatTimeRange(updated.startAt, updated.endAt)} (${updated.durationHours}h) · ${locationLabel}`
        );
        pushToast('Saved', 'Meeting updated & TimeSheet synced.', 'success');
      } else {
        const created = await meetingService.createMeeting({
          title: mTitle,
          description: mDesc,
          startAt: draftStartIso,
          endAt: draftEndIso,
          roomId: mRoomId || undefined,
          locationLabel,
          meetingLink: mLink || undefined,
          organizerId: currentUser.id,
          attendeeIds: fullAttendees,
          projectId: mProjectId,
          timesheetTypeId: mTypeId,
        });
        await notifyParticipants(
          fullAttendees,
          `Meeting Invite: ${created.title}`,
          `${currentUser.name} invited you · ${formatDateShort(created.startAt)} ${formatTimeRange(created.startAt, created.endAt)} (${created.durationHours}h) · ${locationLabel}`
        );
        pushToast('Booked', `Meeting booked & ${created.durationHours}h added to TimeSheet for ${fullAttendees.length} member(s).`, 'success');
      }
      await loadAll(false);
      setIsModalOpen(false);
    } catch (err: any) {
      console.error('Save meeting failed:', err);
      pushToast('Error', err?.message || 'Could not save meeting.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingMeeting || isSaving) return;
    if (!window.confirm(`Delete meeting "${editingMeeting.title}" and remove its synced TimeSheet hours?`)) return;
    setIsSaving(true);
    try {
      await meetingService.deleteMeeting(editingMeeting.id);
      await notifyParticipants(
        editingMeeting.attendeeIds,
        `Meeting Cancelled: ${editingMeeting.title}`,
        `${currentUser.name} cancelled "${editingMeeting.title}". Synced TimeSheet hours were removed.`
      );
      await loadAll(false);
      setIsModalOpen(false);
      pushToast('Deleted', 'Meeting deleted & TimeSheet hours removed.', 'info');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not delete meeting.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const filteredAttendeeCandidates = useMemo(() => {
    const q = attendeeSearch.trim().toLowerCase();
    return activeUsers.filter((u) => {
      if (editingMeeting && u.id === editingMeeting.organizerId) return false;
      if (!editingMeeting && u.id === currentUser.id) return false;
      if (!q) return true;
      return `${u.name} ${u.team || ''} ${u.position || ''}`.toLowerCase().includes(q);
    });
  }, [activeUsers, attendeeSearch, editingMeeting, currentUser.id]);

  const todayKey = toDateInput(new Date());

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--apex-base-bg)] text-[var(--apex-base-fg)] select-none">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadAll(true)}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox
            value={searchTerm}
            onChange={setSearchTerm}
            hint="Search meetings..."
            isSearch
            className="w-[210px]"
          />

          <div className="grid grid-cols-3 w-[258px] rounded-[4px] border border-[var(--apex-base-border)] overflow-hidden text-[12px] shrink-0">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'mine', label: 'Hosted' },
                { id: 'attending', label: 'Joined' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScopeFilter(opt.id)}
                className={`w-full h-[28px] text-center transition-colors ${
                  scopeFilter === opt.id
                    ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-medium'
                    : 'bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {viewMode === 'calendar' && (
            <div className="flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => {
                  const d = new Date(weekStart);
                  d.setDate(d.getDate() - 7);
                  setWeekStart(d);
                }}
                className="apex-icon-btn"
                title="Previous week"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setWeekStart(getMonday(new Date()))}
                className="px-2.5 h-[28px] rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)] text-[12px]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(weekStart);
                  d.setDate(d.getDate() + 7);
                  setWeekStart(d);
                }}
                className="apex-icon-btn"
                title="Next week"
              >
                <ChevronRight size={16} />
              </button>
              <span className="text-[12px] font-medium ml-1 text-[#9A9A9A]">
                {formatDateShort(weekDays[0].toISOString())} – {formatDateShort(weekDays[6].toISOString())}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ApexActionButton
            type="button"
            onClick={() => openCreateModal()}
            className="px-3.5 h-[30px] text-[12px]"
          >
            <Plus size={14} />
            <span>Book Meeting</span>
          </ApexActionButton>
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'calendar' ? 'list' : 'calendar')}
            className="apex-icon-btn"
            title={`Switch view (${viewMode})`}
          >
            {viewMode === 'calendar' ? <ListIcon size={18} /> : <CalendarIcon size={18} />}
          </button>
        </div>
      </div>

      {/* Info strip */}
      <div className="px-3 py-1.5 bg-[var(--apex-control-bg)]/60 border-b border-[var(--apex-base-border)] flex flex-wrap items-center gap-4 text-[11px] text-[#9A9A9A] shrink-0">
        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
          <CheckCircle2 size={12} /> Auto-syncs to TimeSheet (lunch 12:30–13:30 excluded)
        </span>
        <span>Total: <strong className="text-[var(--apex-base-fg)]">{filteredMeetings.filter((m) => m.status !== 'cancelled').length}</strong></span>
        <span>Rooms: <strong className="text-[var(--apex-base-fg)]">{rooms.length}</strong></span>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto p-3 relative">
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <ApexDotsLoader dotSize={10} />
          </div>
        ) : viewMode === 'calendar' ? (
          <div className="grid grid-cols-7 gap-2 h-full min-h-[460px] min-w-[980px]">
            {weekDays.map((day, idx) => {
              const key = toDateInput(day);
              const isToday = key === todayKey;
              const dayMeetings = filteredMeetings.filter((m) => toDateInput(new Date(m.startAt)) === key);
              return (
                <div
                  key={key}
                  className={`flex flex-col rounded-[6px] border overflow-hidden bg-[var(--apex-control-bg)] ${
                    isToday ? 'border-[var(--apex-theme-action-bg)] ring-1 ring-[var(--apex-theme-action-bg)]/25' : 'border-[var(--apex-base-border)]'
                  }`}
                >
                  <div className="px-2.5 py-2 border-b border-[var(--apex-base-border)] flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#9A9A9A]">{DAY_LABELS[idx]}</span>
                      <span
                        className={`text-[12px] font-bold px-1.5 py-0.5 rounded ${
                          isToday ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]' : ''
                        }`}
                      >
                        {pad2(day.getDate())}/{pad2(day.getMonth() + 1)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateModal(day)}
                      className="p-0.5 rounded hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A]"
                      title={`Book on ${DAY_LABELS[idx]}`}
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-1.5 space-y-1.5">
                    {dayMeetings.length === 0 ? (
                      <div className="text-[10px] text-[#9A9A9A] text-center py-6 italic">No meetings</div>
                    ) : (
                      dayMeetings.map((mtg) => {
                        const isCancelled = mtg.status === 'cancelled';
                        const rm = mtg.roomId ? roomMap.get(mtg.roomId) : undefined;
                        const proj = projectMap.get(mtg.projectId);
                        const participants = Array.from(new Set([mtg.organizerId, ...mtg.attendeeIds]))
                          .map((id) => userMap.get(id))
                          .filter(Boolean) as NonNullable<ReturnType<typeof userMap.get>>[];
                        return (
                          <div
                            key={mtg.id}
                            onClick={() => openEditModal(mtg)}
                            className={`p-2 rounded-[5px] border cursor-pointer transition-colors ${
                              isCancelled
                                ? 'opacity-55 border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/40 line-through'
                                : 'border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/70 hover:bg-[var(--apex-control-hover-bg)]/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="text-[10px] font-semibold text-[var(--apex-theme-action-bg)] flex items-center gap-0.5">
                                <Clock size={10} /> {formatTimeRange(mtg.startAt, mtg.endAt)}
                              </span>
                              <span className="text-[10px] px-1 rounded bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] font-medium">
                                {mtg.durationHours}h
                              </span>
                            </div>
                            <div className="text-[11px] font-semibold leading-snug line-clamp-2 mb-1">
                              {mtg.title}
                            </div>
                            <div className="flex items-center gap-1 text-[10px] text-[#9A9A9A] truncate mb-1">
                              {rm?.isOnline || mtg.meetingLink ? <Video size={10} /> : <MapPin size={10} />}
                              <span className="truncate">{mtg.locationLabel || rm?.name || '-'}</span>
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-[var(--apex-base-border)]">
                              <div className="flex -space-x-1.5">
                                {participants.slice(0, 3).map((u) => (
                                  <ApexAvatar key={u.id} src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={16} />
                                ))}
                                {participants.length > 3 && (
                                  <span className="text-[9px] pl-2 text-[#9A9A9A]">+{participants.length - 3}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                {proj && (
                                  <span className="text-[9px] text-[#9A9A9A] truncate max-w-[52px]">{proj.key || proj.name}</span>
                                )}
                                {mtg.timesheetSynced && !isCancelled && (
                                  <span className="text-[9px] px-1 rounded bg-emerald-500/15 text-emerald-600 font-semibold" title="Synced to TimeSheet">
                                    TS
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--apex-base-border)] text-[11px] text-[#9A9A9A] h-[34px]">
                  <th className="px-3 w-[100px]">Date</th>
                  <th className="px-3 w-[110px]">Time</th>
                  <th className="px-3 w-[64px]">Hours</th>
                  <th className="px-3">Title</th>
                  <th className="px-3 w-[150px]">Room / Link</th>
                  <th className="px-3 w-[120px]">Project</th>
                  <th className="px-3 w-[120px]">TS Type</th>
                  <th className="px-3 w-[150px]">Host</th>
                  <th className="px-3 w-[120px]">Attendees</th>
                  <th className="px-3 w-[80px] text-center">TS Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--apex-base-border)]">
                {filteredMeetings.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-10 text-[#9A9A9A]">No meetings found.</td>
                  </tr>
                ) : (
                  filteredMeetings.map((mtg) => {
                    const host = userMap.get(mtg.organizerId);
                    const proj = projectMap.get(mtg.projectId);
                    const tsType = tsTypeMap.get(mtg.timesheetTypeId);
                    const participants = Array.from(new Set([mtg.organizerId, ...mtg.attendeeIds]))
                      .map((id) => userMap.get(id))
                      .filter(Boolean) as NonNullable<ReturnType<typeof userMap.get>>[];
                    return (
                      <tr
                        key={mtg.id}
                        onClick={() => openEditModal(mtg)}
                        className={`h-[42px] hover:bg-[var(--apex-control-hover-bg)]/40 cursor-pointer ${
                          mtg.status === 'cancelled' ? 'opacity-50 line-through' : ''
                        }`}
                      >
                        <td className="px-3 text-[11px]">{formatDateShort(mtg.startAt)}</td>
                        <td className="px-3 text-[11px]">{formatTimeRange(mtg.startAt, mtg.endAt)}</td>
                        <td className="px-3 text-[11px] font-semibold">{mtg.durationHours}h</td>
                        <td className="px-3 font-medium truncate max-w-[260px]">{mtg.title}</td>
                        <td className="px-3 text-[11px] truncate">{mtg.locationLabel || '-'}</td>
                        <td className="px-3 text-[11px] truncate">{proj ? `${proj.key || ''} ${proj.name}` : '-'}</td>
                        <td className="px-3 text-[11px] truncate">{tsType?.type || '-'}</td>
                        <td className="px-3">
                          {host ? (
                            <div className="flex items-center gap-1.5">
                              <ApexAvatar src={host.avatar} name={host.name} initials={host.initials} color={host.color} size={22} />
                              <span className="text-[11px] truncate">{host.name}</span>
                            </div>
                          ) : '-'}
                        </td>
                        <td className="px-3">
                          <div className="flex items-center -space-x-1.5">
                            {participants.slice(0, 4).map((u) => (
                              <ApexAvatar key={u.id} src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={20} />
                            ))}
                            {participants.length > 4 && (
                              <span className="text-[10px] pl-2 text-[#9A9A9A]">+{participants.length - 4}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 text-center">
                          {mtg.status === 'cancelled' ? (
                            <span className="text-[10px] text-[#9A9A9A]">Cancelled</span>
                          ) : mtg.timesheetSynced ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 font-semibold">
                              Synced
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#9A9A9A]">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Book / Edit Meeting Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] border border-[var(--apex-popup-border)] rounded-[6px] p-5 w-[580px] max-w-[95vw] max-h-[92vh] overflow-y-auto space-y-3 relative"
          >
            <button
              type="button"
              disabled={isSaving}
              onClick={() => { if (!isSaving) setIsModalOpen(false); }}
              className="absolute top-3 right-3 apex-icon-btn disabled:opacity-40"
            >
              <X size={16} />
            </button>
            <h2 className="text-[16px] font-semibold">
              {editingMeeting ? 'Edit Meeting' : 'Book Meeting'}
            </h2>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Meeting Title *</label>
              <ApexTextBox
                value={mTitle}
                onChange={setMTitle}
                disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                hint="Weekly sync, project kickoff..."
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Date *</label>
                <input
                  type="date"
                  value={mDate}
                  disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                  onChange={(e) => setMDate(e.target.value)}
                  className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Start *</label>
                <input
                  type="time"
                  value={mStart}
                  disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                  onChange={(e) => setMStart(e.target.value)}
                  className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">End *</label>
                <input
                  type="time"
                  value={mEnd}
                  disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                  onChange={(e) => setMEnd(e.target.value)}
                  className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px]"
                />
              </div>
            </div>

            <div className="px-3 py-1.5 rounded-[4px] bg-emerald-500/10 border border-emerald-500/25 text-[11px] flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <Clock size={12} /> Auto TimeSheet duration (excl. lunch 12:30–13:30)
              </span>
              <strong className="text-emerald-700 dark:text-emerald-300">{draftDuration}h / attendee</strong>
            </div>

            {roomConflict && mStatus !== 'cancelled' && (
              <div className="px-3 py-2 rounded-[4px] bg-red-500/10 border border-red-500/30 text-[11px] text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                  Conflict: <strong>{selectedRoom?.name}</strong> is booked for <strong>"{roomConflict.title}"</strong> ({formatTimeRange(roomConflict.startAt, roomConflict.endAt)}).
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Room / Location</label>
                <ApexSelect
                  value={mRoomId}
                  onChange={setMRoomId}
                  disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                  options={rooms.map((r) => ({
                    value: r.id,
                    label: `${r.name} (${r.capacity})`,
                  }))}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Online Meeting Link</label>
                <div className="flex items-center gap-1">
                  <ApexTextBox
                    value={mLink}
                    onChange={setMLink}
                    disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                    hint="https://teams.microsoft.com/..."
                    className="flex-1"
                  />
                  {mLink.trim() && (
                    <a
                      href={mLink.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="apex-icon-btn shrink-0"
                      title="Open link"
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Project (TimeSheet) *</label>
                <ApexSelect
                  value={mProjectId}
                  onChange={setMProjectId}
                  searchable
                  disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                  options={activeProjects.map((p) => ({
                    value: p.id,
                    label: `${p.key ? `${p.key} - ` : ''}${p.name}`,
                  }))}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">TimeSheet Type *</label>
                <ApexSelect
                  value={mTypeId}
                  onChange={setMTypeId}
                  searchable
                  disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                  options={tsTypes.map((t) => ({
                    value: t.id,
                    label: t.type,
                  }))}
                />
              </div>
            </div>

            {/* Attendees (User Card Checkbox multi-select) */}
            <div ref={attendeeDropRef} className="relative">
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 flex items-center gap-1">
                <Users size={12} /> Attendees ({mAttendeeIds.length + 1} incl. host)
              </label>
              <button
                type="button"
                disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                onClick={() => setIsAttendeeDropdownOpen((v) => !v)}
                className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px] flex items-center justify-between gap-2 text-left disabled:opacity-50"
              >
                <span className="truncate">
                  {mAttendeeIds.length === 0 ? 'Select attendees...' : `${mAttendeeIds.length} attendee(s) invited`}
                </span>
                <ChevronDown size={14} className="text-[#9A9A9A] shrink-0" />
              </button>

              {isAttendeeDropdownOpen && (
                <div className="absolute left-0 right-0 mt-1 z-30 rounded-[6px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] shadow-xl p-2 space-y-1.5">
                  <ApexTextBox
                    value={attendeeSearch}
                    onChange={setAttendeeSearch}
                    hint="Filter members..."
                    isSearch
                    className="w-full"
                  />
                  <div className="max-h-[210px] overflow-y-auto space-y-1">
                    {filteredAttendeeCandidates.map((u) => {
                      const checked = mAttendeeIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setMAttendeeIds((prev) =>
                              checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                            );
                          }}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-left transition-colors ${
                            checked
                              ? 'bg-[var(--apex-theme-action-bg)]/12 border border-[var(--apex-theme-action-bg)]/40'
                              : 'hover:bg-[var(--apex-control-hover-bg)] border border-transparent'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[var(--apex-theme-action-bg)] border-[var(--apex-theme-action-bg)] text-white'
                                : 'border-[var(--apex-control-border)]'
                            }`}
                          >
                            {checked && <Check size={11} />}
                          </span>
                          <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={26} />
                          <div className="min-w-0 leading-tight flex-1">
                            <div className="text-[12px] font-medium truncate">{u.name}</div>
                            <div className="text-[10px] text-[#9A9A9A] truncate">{u.team || u.position || '-'}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {mAttendeeIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {mAttendeeIds.map((id) => {
                    const u = userMap.get(id);
                    if (!u) return null;
                    return (
                      <div
                        key={id}
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--apex-base-bg)] border border-[var(--apex-base-border)] text-[10px]"
                      >
                        <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={16} />
                        <span>{u.name}</span>
                        {(!editingMeeting || canEditMeeting(editingMeeting)) && (
                          <button
                            type="button"
                            onClick={() => setMAttendeeIds((prev) => prev.filter((x) => x !== id))}
                            className="text-[#9A9A9A] hover:text-red-500"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Agenda / Notes</label>
              <textarea
                rows={3}
                value={mDesc}
                disabled={Boolean(editingMeeting && !canEditMeeting(editingMeeting))}
                onChange={(e) => setMDesc(e.target.value)}
                placeholder="Topics to cover, preparation notes..."
                className="w-full p-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px] focus:outline-none select-text"
              />
            </div>

            {editingMeeting && canEditMeeting(editingMeeting) && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[#9A9A9A]">Status</span>
                <ApexSelect
                  value={mStatus}
                  onChange={(v) => setMStatus(v as MeetingStatus)}
                  className="w-[140px]"
                  options={[
                    { value: 'scheduled', label: 'Scheduled' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'cancelled', label: 'Cancelled' },
                  ]}
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[var(--apex-base-border)]">
              <div>
                {editingMeeting && canEditMeeting(editingMeeting) && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleDelete}
                    className="px-3 h-[30px] rounded-[4px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[12px] font-medium flex items-center gap-1 disabled:opacity-40"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => { if (!isSaving) setIsModalOpen(false); }}
                  className="px-4 h-[30px] rounded-[4px] border border-[var(--apex-popup-border)] text-[12px] hover:bg-[var(--apex-control-hover-bg)] disabled:opacity-40"
                >
                  Close
                </button>
                {(!editingMeeting || canEditMeeting(editingMeeting)) && (
                  <ApexActionButton
                    type="submit"
                    loading={isSaving}
                    disabled={!mTitle.trim() || draftDuration <= 0 || Boolean(roomConflict && mStatus !== 'cancelled')}
                    className="px-4 h-[30px] text-[12px]"
                  >
                    {editingMeeting ? 'Save & Sync TS' : 'Book & Sync TS'}
                  </ApexActionButton>
                )}
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
