import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  RotateCw,
  Plus,
  Calendar as CalendarIcon,
  List as ListIcon,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Video,
  Clock,
  Users,
  X,
  AlertTriangle,
  ExternalLink,
  Trash2,
  CheckCircle2,
  Lock,
  Upload,
  Paperclip,
  Image as ImageIcon,
  Film,
  FileText,
  MessageSquare,
  Download,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import {
  meetingService,
  MeetingItem,
  MeetingRoom,
  MeetingFile,
  MeetingStatus,
  calcMeetingHours,
} from '@/services/meetingService';
import { timesheetService, TimeSheetTypeOption } from '@/services/timesheetService';
import { notifyService } from '@/services/notifyService';
import { useCallStore } from '@/services/callService';
import { getSupabase } from '@/services/supabase';
import {
  ApexActionButton,
  ApexAvatar,
  ApexDotsLoader,
  ApexFileViewerModal,
  ApexSelect,
  ApexTextBox,
  ApexViewerItem,
  classifyViewerKind,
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

const formatFileSize = (bytes: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const isImageMime = (type: string, name: string) =>
  type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);

const renderFileIcon = (type: string, name: string) => {
  if (isImageMime(type, name)) return <ImageIcon size={14} className="text-blue-500 shrink-0" />;
  if (type.startsWith('video/') || /\.(mp4|webm|mov|avi|mkv)$/i.test(name))
    return <Film size={14} className="text-purple-500 shrink-0" />;
  if (type === 'application/pdf' || /\.pdf$/i.test(name))
    return <FileText size={14} className="text-red-500 shrink-0" />;
  return <Paperclip size={14} className="text-[#9A9A9A] shrink-0" />;
};

const extractClipboardFiles = (clipboardData: DataTransfer | null | undefined): File[] => {
  if (!clipboardData) return [];
  const result: File[] = [];
  for (const item of Array.from(clipboardData.items || [])) {
    if (item.kind === 'file') {
      const raw = item.getAsFile();
      if (raw) {
        const ext = (raw.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
        const isGeneric = !raw.name || raw.name === 'image.png';
        result.push(
          isGeneric
            ? new File([raw], `meeting_img_${Date.now()}_${result.length + 1}.${ext}`, { type: raw.type || 'image/png' })
            : raw
        );
      }
    }
  }
  if (result.length === 0 && clipboardData.files?.length) {
    for (const raw of Array.from(clipboardData.files)) {
      const ext = (raw.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
      const isGeneric = !raw.name || raw.name === 'image.png';
      result.push(
        isGeneric
          ? new File([raw], `meeting_img_${Date.now()}_${result.length + 1}.${ext}`, { type: raw.type || 'image/png' })
          : raw
      );
    }
  }
  return result;
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const MeetingView: React.FC = () => {
  const {
    currentUser,
    users,
    projects,
    isAdminApp,
    can,
    pushToast,
    setActiveMessageRoomId,
    setActiveTab,
    activeMeetingId,
    setActiveMeetingId,
    activeMeetingRoomId,
    setActiveMeetingRoomId,
  } = useAppStore();

  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [rooms, setRooms] = useState<MeetingRoom[]>([]);
  const [files, setFiles] = useState<MeetingFile[]>([]);
  const [tsTypes, setTsTypes] = useState<TimeSheetTypeOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine' | 'attending'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));

  // Drag & Drop reschedule
  const [draggedMeetingId, setDraggedMeetingId] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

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
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [attendeeSearch, setAttendeeSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // File viewer lightbox
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const tsTypeMap = useMemo(() => new Map(tsTypes.map((t) => [t.id, t])), [tsTypes]);

  const filesByMeetingId = useMemo(() => {
    const map = new Map<string, MeetingFile[]>();
    files.forEach((f) => {
      const list = map.get(f.meetingId) || [];
      list.push(f);
      map.set(f.meetingId, list);
    });
    return map;
  }, [files]);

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
      const [mtgs, rms, fls, types] = await Promise.all([
        meetingService.fetchMeetings(),
        meetingService.fetchRooms(),
        meetingService.fetchFiles().catch(() => [] as MeetingFile[]),
        timesheetService.fetchTimeSheetTypes(),
      ]);
      setMeetings(mtgs);
      setRooms(rms);
      setFiles(fls);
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Meeting_File' }, () => loadAll(false))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  // Global Ctrl+V screenshot paste while Book/Edit Meeting modal is open
  useEffect(() => {
    if (!isModalOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      const pasted = extractClipboardFiles(e.clipboardData);
      if (pasted.length === 0) return;
      e.preventDefault();
      setPendingFiles((prev) => [...prev, ...pasted]);
      pushToast('Pasted', `Added ${pasted.length} file(s) from clipboard.`, 'info');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isModalOpen, pushToast]);

  // Auto-call Online meeting group at scheduled start time (triggered by organizer client)
  const autoCalledRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      for (const m of meetings) {
        if (m.status !== 'scheduled' || m.autoCalled) continue;
        if (autoCalledRef.current.has(m.id)) continue;
        if (m.organizerId !== currentUser.id) continue;
        const rm = m.roomId ? roomMap.get(m.roomId) : undefined;
        const isOnline = Boolean(rm?.isOnline) || m.locationLabel.toLowerCase() === 'online';
        if (!isOnline || !m.chatRoomId) continue;

        const startMs = new Date(m.startAt).getTime();
        // Trigger when within [startAt, startAt + 120s]
        if (now >= startMs && now <= startMs + 120000) {
          autoCalledRef.current.add(m.id);
          const targets = Array.from(new Set(m.attendeeIds.filter((id) => id && id !== currentUser.id)));
          meetingService.markAutoCalled(m.id).catch(() => {});
          setMeetings((prev) => prev.map((x) => (x.id === m.id ? { ...x, autoCalled: true } : x)));
          if (targets.length > 0 && useCallStore.getState().status === 'idle') {
            pushToast('Meeting Starting', `Auto-calling group for "${m.title}"...`, 'info');
            useCallStore
              .getState()
              .startOutgoingCall({
                roomId: m.chatRoomId,
                callerId: currentUser.id,
                callerName: currentUser.name,
                targetUserIds: targets,
                peerName: `[Meeting] ${m.title}`,
                withVideo: true,
              })
              .catch(() => {});
          }
        }
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [meetings, roomMap, currentUser.id, currentUser.name, pushToast]);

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

  const openCreateModal = (presetDate?: Date, presetRoomId?: string) => {
    setEditingMeeting(null);
    setMTitle('');
    setMDesc('');
    setMDate(toDateInput(presetDate || new Date()));
    setMStart('09:00');
    setMEnd('10:00');
    setMRoomId(presetRoomId || rooms[0]?.id || '');
    setMLink('');
    setMProjectId(defaultProjectId);
    setMTypeId(defaultMeetingTypeId);
    setMAttendeeIds([]);
    setMStatus('scheduled');
    setPendingFiles([]);
    setAttendeeSearch('');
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
    setMRoomId(mtg.roomId || rooms[0]?.id || '');
    setMLink(mtg.meetingLink || '');
    setMProjectId(mtg.projectId || defaultProjectId);
    setMTypeId(mtg.timesheetTypeId || defaultMeetingTypeId);
    setMAttendeeIds(mtg.attendeeIds.filter((id) => id !== mtg.organizerId));
    setMStatus(mtg.status);
    setPendingFiles([]);
    setAttendeeSearch('');
    setIsModalOpen(true);
  };

  const meetingDeepLinkRefetchRef = useRef<string | null>(null);
  // Open matching meeting modal & jump to its week when navigated from a Meeting notify or UpcomingAlert
  useEffect(() => {
    const targetKey = activeMeetingId || activeMeetingRoomId;
    if (!targetKey) {
      meetingDeepLinkRefetchRef.current = null;
      return;
    }
    const match = activeMeetingId
      ? meetings.find((m) => m.id === activeMeetingId)
      : meetings.find((m) => m.chatRoomId === activeMeetingRoomId);
    if (match) {
      const s = new Date(match.startAt);
      if (!isNaN(s.getTime())) setWeekStart(getMonday(s));
      openEditModal(match);
      setActiveMeetingId(null);
      setActiveMeetingRoomId(null);
      meetingDeepLinkRefetchRef.current = null;
    } else if (meetingDeepLinkRefetchRef.current !== targetKey) {
      meetingDeepLinkRefetchRef.current = targetKey;
      loadAll(false);
    }
  }, [activeMeetingId, activeMeetingRoomId, meetings, setActiveMeetingId, setActiveMeetingRoomId, loadAll]);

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
    return (
      meetings.find((m) => {
        if (editingMeeting && m.id === editingMeeting.id) return false;
        if (m.status === 'cancelled') return false;
        if (m.roomId !== mRoomId) return false;
        const ms = new Date(m.startAt).getTime();
        const me = new Date(m.endAt).getTime();
        return s < me && e > ms;
      }) || null
    );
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

  // Drag & Drop reschedule across day & room
  const handleDropMeeting = async (targetDateKey: string, targetRoom: MeetingRoom) => {
    const id = draggedMeetingId;
    setDraggedMeetingId(null);
    setDropTargetKey(null);
    if (!id) return;
    const mtg = meetings.find((m) => m.id === id);
    if (!mtg || !canEditMeeting(mtg)) {
      pushToast('No Permission', 'Only the host or admin can move this meeting.', 'error');
      return;
    }

    const oldStart = new Date(mtg.startAt);
    const oldEnd = new Date(mtg.endAt);
    const newStart = new Date(`${targetDateKey}T${toTimeInput(oldStart)}:00`);
    const newEnd = new Date(`${targetDateKey}T${toTimeInput(oldEnd)}:00`);
    if (
      toDateInput(oldStart) === targetDateKey &&
      mtg.roomId === targetRoom.id
    ) {
      return;
    }

    // Check physical room conflict
    if (!targetRoom.isOnline && mtg.status !== 'cancelled') {
      const s = newStart.getTime();
      const e = newEnd.getTime();
      const conflict = meetings.find(
        (m) =>
          m.id !== mtg.id &&
          m.status !== 'cancelled' &&
          m.roomId === targetRoom.id &&
          s < new Date(m.endAt).getTime() &&
          e > new Date(m.startAt).getTime()
      );
      if (conflict) {
        pushToast('Room Conflict', `"${targetRoom.name}" already has "${conflict.title}" at that time.`, 'error');
        return;
      }
    }

    try {
      const updated = await meetingService.updateMeeting(mtg.id, {
        startAt: newStart.toISOString(),
        endAt: newEnd.toISOString(),
        roomId: targetRoom.id,
        isOnline: targetRoom.isOnline,
        locationLabel: targetRoom.name,
        resetAutoCall: true,
      });
      await loadAll(false);
      await notifyParticipants(
        [mtg.organizerId, ...mtg.attendeeIds],
        `Meeting Moved: ${updated.title}`,
        `${formatDateShort(updated.startAt)} · ${formatTimeRange(updated.startAt, updated.endAt)} · ${targetRoom.name}`
      );
      pushToast('Moved', `Rescheduled to ${formatDateShort(updated.startAt)} (${targetRoom.name}) & TimeSheet synced.`, 'success');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not move meeting.', 'error');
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
      pushToast('Required', 'Default Project / TimeSheet Type is missing.', 'error');
      return;
    }
    if (roomConflict && mStatus !== 'cancelled') {
      pushToast('Room Conflict', `Room is already booked for "${roomConflict.title}".`, 'error');
      return;
    }

    setIsSaving(true);
    try {
      const isOnline = Boolean(selectedRoom?.isOnline);
      const locationLabel = selectedRoom?.name || (isOnline ? 'Online' : 'Room');
      const fullAttendees = Array.from(new Set([editingMeeting?.organizerId || currentUser.id, ...mAttendeeIds]));

      let savedMeeting: MeetingItem;
      if (editingMeeting) {
        savedMeeting = await meetingService.updateMeeting(editingMeeting.id, {
          title: mTitle,
          description: mDesc,
          startAt: draftStartIso,
          endAt: draftEndIso,
          roomId: mRoomId || null,
          isOnline,
          locationLabel,
          meetingLink: mLink || null,
          attendeeIds: fullAttendees,
          projectId: mProjectId,
          timesheetTypeId: mTypeId,
          status: mStatus,
          resetAutoCall: draftStartIso !== editingMeeting.startAt,
        });
      } else {
        savedMeeting = await meetingService.createMeeting({
          title: mTitle,
          description: mDesc,
          startAt: draftStartIso,
          endAt: draftEndIso,
          roomId: mRoomId || undefined,
          isOnline,
          locationLabel,
          meetingLink: mLink || undefined,
          organizerId: currentUser.id,
          attendeeIds: fullAttendees,
          projectId: mProjectId,
          timesheetTypeId: mTypeId,
        });
      }

      // Upload pre-meeting files
      for (const f of pendingFiles) {
        await meetingService.uploadFile(savedMeeting.id, f, currentUser.id);
      }

      await notifyParticipants(
        fullAttendees,
        editingMeeting
          ? mStatus === 'cancelled'
            ? `Meeting Cancelled: ${savedMeeting.title}`
            : `Meeting Updated: ${savedMeeting.title}`
          : `Meeting Invite: ${savedMeeting.title}`,
        `${currentUser.name} · ${formatDateShort(savedMeeting.startAt)} ${formatTimeRange(savedMeeting.startAt, savedMeeting.endAt)} (${savedMeeting.durationHours}h) · ${locationLabel}`
      );

      await loadAll(false);
      setPendingFiles([]);
      setIsModalOpen(false);
      pushToast(
        editingMeeting ? 'Saved' : 'Booked',
        isOnline
          ? `${savedMeeting.durationHours}h synced to TimeSheet · Group chat ready (auto-call at start).`
          : `${savedMeeting.durationHours}h synced to TimeSheet for ${fullAttendees.length} member(s).`,
        'success'
      );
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

  // Team-grouped attendee picker (same pattern as Add User to Project)
  const groupedAttendeeTeams = useMemo(() => {
    const q = attendeeSearch.trim().toLowerCase();
    const hostId = editingMeeting?.organizerId || currentUser.id;
    const map = new Map<string, typeof activeUsers>();
    activeUsers.forEach((u) => {
      if (u.id === hostId) return;
      if (q && !`${u.name} ${u.team || ''} ${u.position || ''}`.toLowerCase().includes(q)) return;
      const tm = (u.team || '').trim() || 'Other';
      const list = map.get(tm) || [];
      list.push(u);
      map.set(tm, list);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([team, members]) => ({ team, members }));
  }, [activeUsers, attendeeSearch, editingMeeting, currentUser.id]);

  const existingFiles = editingMeeting ? filesByMeetingId.get(editingMeeting.id) || [] : [];
  const viewerItems = useMemo<ApexViewerItem[]>(
    () =>
      existingFiles.map((f) => ({
        url: f.fileUrl,
        name: f.fileName,
        kind: classifyViewerKind(f.fileName || f.fileUrl),
      })),
    [existingFiles]
  );

  const todayKey = toDateInput(new Date());
  const readOnly = Boolean(editingMeeting && !canEditMeeting(editingMeeting));

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--apex-base-bg)] text-[var(--apex-base-fg)] select-none">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => loadAll(true)} className="apex-icon-btn" title="Refresh">
            <RotateCw size={17} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox value={searchTerm} onChange={setSearchTerm} hint="Search meetings..." isSearch className="w-[210px]" />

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

          {viewMode === 'timeline' && (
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
          <ApexActionButton type="button" onClick={() => openCreateModal()} className="px-3.5 h-[30px] text-[12px]">
            <Plus size={14} />
            <span>Book Meeting</span>
          </ApexActionButton>
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'timeline' ? 'list' : 'timeline')}
            className="apex-icon-btn"
            title={`Switch view (${viewMode})`}
          >
            {viewMode === 'timeline' ? <ListIcon size={18} /> : <CalendarIcon size={18} />}
          </button>
        </div>
      </div>

      {/* Info strip */}
      <div className="px-3 py-1.5 bg-[var(--apex-control-bg)]/60 border-b border-[var(--apex-base-border)] flex flex-wrap items-center gap-4 text-[11px] text-[#9A9A9A] shrink-0">
        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
          <CheckCircle2 size={12} /> Auto TimeSheet sync (lunch 12:30–13:30 excluded)
        </span>
        <span>Drag & drop meeting card to reschedule day / room</span>
        <span>Online: auto group chat & auto call at start time</span>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto p-3 relative">
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <ApexDotsLoader dotSize={10} />
          </div>
        ) : viewMode === 'timeline' ? (
          /* TIMELINE VIEW: Rows = Room / Online, Columns = Mon - Sun */
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] overflow-x-auto min-h-[460px] flex flex-col">
            {/* Header Row */}
            <div className="grid grid-cols-[150px_repeat(7,minmax(136px,1fr))] border-b border-[var(--apex-base-border)] shrink-0">
              <div className="px-3 py-2.5 text-[11px] font-semibold text-[#9A9A9A] border-r border-[var(--apex-base-border)] flex items-center">
                Room / Channel
              </div>
              {weekDays.map((day, idx) => {
                const key = toDateInput(day);
                const isToday = key === todayKey;
                return (
                  <div
                    key={key}
                    className={`px-2.5 py-2 border-r last:border-r-0 border-[var(--apex-base-border)] flex items-center justify-between ${
                      isToday ? 'bg-[var(--apex-theme-action-bg)]/10' : ''
                    }`}
                  >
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
                  </div>
                );
              })}
            </div>

            {/* Room Rows */}
            <div className="flex-1 divide-y divide-[var(--apex-base-border)]">
              {rooms.map((rm) => (
                <div
                  key={rm.id}
                  className="grid grid-cols-[150px_repeat(7,minmax(136px,1fr))] min-h-[210px]"
                >
                  <div className="p-3 border-r border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/40 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-[13px]">
                        {rm.isOnline ? (
                          <Video size={15} className="text-blue-500" />
                        ) : (
                          <MapPin size={15} className="text-amber-500" />
                        )}
                        <span>{rm.name}</span>
                      </div>
                      <div className="text-[10px] text-[#9A9A9A] mt-1">
                        {rm.isOnline ? 'Auto chat + auto call' : 'Physical meeting room'}
                      </div>
                    </div>
                    <div className="text-[10px] text-[#9A9A9A]">Capacity: {rm.capacity}</div>
                  </div>

                  {weekDays.map((day) => {
                    const key = toDateInput(day);
                    const cellKey = `${rm.id}|${key}`;
                    const isOver = dropTargetKey === cellKey;
                    const cellMeetings = filteredMeetings
                      .filter((m) => {
                        const matchDay = toDateInput(new Date(m.startAt)) === key;
                        const matchRoom = m.roomId ? m.roomId === rm.id : rm.isOnline ? m.locationLabel.toLowerCase() === 'online' : m.locationLabel.toLowerCase() !== 'online';
                        return matchDay && matchRoom;
                      })
                      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

                    return (
                      <div
                        key={cellKey}
                        onDragOver={(e) => {
                          if (!draggedMeetingId) return;
                          e.preventDefault();
                          setDropTargetKey(cellKey);
                        }}
                        onDragLeave={() => {
                          if (dropTargetKey === cellKey) setDropTargetKey(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDropMeeting(key, rm);
                        }}
                        onDoubleClick={() => openCreateModal(day, rm.id)}
                        className={`p-1.5 border-r last:border-r-0 border-[var(--apex-base-border)] space-y-1.5 transition-colors relative group ${
                          isOver ? 'bg-[var(--apex-theme-action-bg)]/15 ring-2 ring-inset ring-[var(--apex-theme-action-bg)]/40' : ''
                        }`}
                      >
                        {cellMeetings.map((mtg) => {
                          const isCancelled = mtg.status === 'cancelled';
                          const participants = Array.from(new Set([mtg.organizerId, ...mtg.attendeeIds]))
                            .map((id) => userMap.get(id))
                            .filter(Boolean) as NonNullable<ReturnType<typeof userMap.get>>[];
                          const fCount = (filesByMeetingId.get(mtg.id) || []).length;
                          return (
                            <div
                              key={mtg.id}
                              draggable={canEditMeeting(mtg)}
                              onDragStart={(e) => {
                                setDraggedMeetingId(mtg.id);
                                e.dataTransfer.setData('text/plain', mtg.id);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggedMeetingId(null);
                                setDropTargetKey(null);
                              }}
                              onClick={() => openEditModal(mtg)}
                              className={`p-2 rounded-[5px] border-l-[3px] border cursor-pointer transition-all bg-[var(--apex-base-bg)] hover:bg-[var(--apex-control-hover-bg)]/60 ${
                                draggedMeetingId === mtg.id ? 'opacity-40' : ''
                              } ${
                                isCancelled
                                  ? 'opacity-50 line-through border-l-slate-400 border-[var(--apex-base-border)]'
                                  : rm.isOnline
                                  ? 'border-l-blue-500 border-[var(--apex-base-border)]'
                                  : 'border-l-amber-500 border-[var(--apex-base-border)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] mb-0.5">
                                <span className="font-semibold flex items-center gap-0.5">
                                  <Clock size={10} /> {formatTimeRange(mtg.startAt, mtg.endAt)}
                                </span>
                                <span className="font-bold px-1 rounded bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)]">
                                  {mtg.durationHours}h
                                </span>
                              </div>
                              <div className="text-[11px] font-semibold line-clamp-2 leading-snug mb-1">
                                {mtg.title}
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
                                  {fCount > 0 && (
                                    <span className="text-[9px] text-[#9A9A9A] flex items-center gap-0.5">
                                      <Paperclip size={9} /> {fCount}
                                    </span>
                                  )}
                                  {mtg.chatRoomId && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveMessageRoomId(mtg.chatRoomId!);
                                        setActiveTab('Message');
                                      }}
                                      className="p-0.5 rounded hover:bg-blue-500/15 text-blue-500"
                                      title="Open meeting group chat"
                                    >
                                      <MessageSquare size={11} />
                                    </button>
                                  )}
                                  {mtg.timesheetSynced && !isCancelled && (
                                    <span className="text-[9px] px-1 rounded bg-emerald-500/15 text-emerald-600 font-semibold">
                                      TS
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => openCreateModal(day, rm.id)}
                          className="w-full py-1 rounded border border-dashed border-transparent group-hover:border-[var(--apex-control-border)] text-[10px] text-transparent group-hover:text-[#9A9A9A] hover:!bg-[var(--apex-control-hover-bg)]/50 transition-colors"
                        >
                          + Book
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* LIST VIEW */
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--apex-base-border)] text-[11px] text-[#9A9A9A] h-[34px]">
                  <th className="px-3 w-[100px]">Date</th>
                  <th className="px-3 w-[110px]">Time</th>
                  <th className="px-3 w-[64px]">Hours</th>
                  <th className="px-3">Title</th>
                  <th className="px-3 w-[95px]">Channel</th>
                  <th className="px-3 w-[120px]">Project</th>
                  <th className="px-3 w-[120px]">TS Type</th>
                  <th className="px-3 w-[150px]">Host</th>
                  <th className="px-3 w-[120px]">Attendees</th>
                  <th className="px-3 w-[60px] text-center">Files</th>
                  <th className="px-3 w-[80px] text-center">TS Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--apex-base-border)]">
                {filteredMeetings.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center py-10 text-[#9A9A9A]">No meetings found.</td>
                  </tr>
                ) : (
                  filteredMeetings.map((mtg) => {
                    const host = userMap.get(mtg.organizerId);
                    const proj = projectMap.get(mtg.projectId);
                    const tsType = tsTypeMap.get(mtg.timesheetTypeId);
                    const fCount = (filesByMeetingId.get(mtg.id) || []).length;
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
                        <td className="px-3 text-[11px]">{mtg.locationLabel || '-'}</td>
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
                        <td className="px-3 text-center text-[11px]">{fCount || '-'}</td>
                        <td className="px-3 text-center">
                          {mtg.status === 'cancelled' ? (
                            <span className="text-[10px] text-[#9A9A9A]">Cancelled</span>
                          ) : mtg.timesheetSynced ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 font-semibold">
                              Synced
                            </span>
                          ) : '-'}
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

      {/* Book / Edit Meeting 2-Column Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSave}
            className="bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] border border-[var(--apex-popup-border)] rounded-[6px] w-[920px] max-w-[96vw] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-5 py-3 border-b border-[var(--apex-base-border)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold">
                  {editingMeeting ? 'Edit Meeting' : 'Book Meeting'}
                </h2>
                {editingMeeting?.chatRoomId && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setActiveMessageRoomId(editingMeeting.chatRoomId!);
                      setActiveTab('Message');
                    }}
                    className="px-2 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] flex items-center gap-1 hover:bg-blue-500/20"
                  >
                    <MessageSquare size={12} /> Open Group Chat
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => { if (!isSaving) setIsModalOpen(false); }}
                className="apex-icon-btn disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            {/* 2-Column Body */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_340px] overflow-hidden">
              {/* LEFT COLUMN: Details, Locked TS, Pre-meeting Files */}
              <div className="overflow-y-auto p-5 space-y-3 border-r border-[var(--apex-base-border)]">
                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Meeting Title *</label>
                  <ApexTextBox
                    value={mTitle}
                    onChange={setMTitle}
                    disabled={readOnly}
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
                      disabled={readOnly}
                      onChange={(e) => setMDate(e.target.value)}
                      className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Start *</label>
                    <input
                      type="time"
                      value={mStart}
                      disabled={readOnly}
                      onChange={(e) => setMStart(e.target.value)}
                      className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">End *</label>
                    <input
                      type="time"
                      value={mEnd}
                      disabled={readOnly}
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
                    <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Channel *</label>
                    <ApexSelect
                      value={mRoomId}
                      onChange={setMRoomId}
                      disabled={readOnly}
                      options={rooms.map((r) => ({ value: r.id, label: r.name }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Meeting Link (Optional)</label>
                    <div className="flex items-center gap-1">
                      <ApexTextBox
                        value={mLink}
                        onChange={setMLink}
                        disabled={readOnly}
                        hint="Optional external link..."
                        className="flex-1"
                      />
                      {mLink.trim() && (
                        <a href={mLink.trim()} target="_blank" rel="noreferrer" className="apex-icon-btn shrink-0">
                          <ExternalLink size={14} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {selectedRoom?.isOnline && (
                  <div className="px-3 py-1.5 rounded-[4px] bg-blue-500/10 border border-blue-500/25 text-[11px] text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <Video size={12} />
                    <span>Auto-creates group chat room & starts group call at meeting start time.</span>
                  </div>
                )}

                {/* Locked Project & TimeSheet Type */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 flex items-center gap-1">
                      <Lock size={10} /> Project (Locked)
                    </label>
                    <ApexSelect
                      value={mProjectId}
                      onChange={() => {}}
                      disabled
                      options={activeProjects.map((p) => ({
                        value: p.id,
                        label: `${p.key ? `${p.key} - ` : ''}${p.name}`,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1 flex items-center gap-1">
                      <Lock size={10} /> TimeSheet Type (Locked)
                    </label>
                    <ApexSelect
                      value={mTypeId}
                      onChange={() => {}}
                      disabled
                      options={tsTypes.map((t) => ({ value: t.id, label: t.type }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Agenda / Notes</label>
                  <textarea
                    rows={3}
                    value={mDesc}
                    disabled={readOnly}
                    onChange={(e) => setMDesc(e.target.value)}
                    placeholder="Topics to cover, preparation notes..."
                    className="w-full p-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-base-bg)] text-[12px] focus:outline-none select-text"
                  />
                </div>

                {/* Pre-meeting files (Click, Drag & Drop, Ctrl+V paste) */}
                <div>
                  <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">
                    Pre-meeting Files (click, drag & drop, or Ctrl+V paste screenshot)
                  </label>
                  {!readOnly && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const picked = Array.from(e.target.files || []);
                          if (picked.length > 0) setPendingFiles((prev) => [...prev, ...picked]);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                      />
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => { e.preventDefault(); setIsDraggingFiles(true); }}
                        onDragLeave={() => setIsDraggingFiles(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingFiles(false);
                          const dropped = Array.from(e.dataTransfer.files || []);
                          if (dropped.length > 0) setPendingFiles((prev) => [...prev, ...dropped]);
                        }}
                        className={`border border-dashed rounded-[6px] p-3 text-center cursor-pointer transition-colors ${
                          isDraggingFiles
                            ? 'border-[var(--apex-theme-action-bg)] bg-[var(--apex-control-hover-bg)]/50'
                            : 'border-[var(--apex-popup-border)] hover:bg-[var(--apex-control-hover-bg)]/30'
                        }`}
                      >
                        <Upload size={16} className="mx-auto mb-0.5 text-[#9A9A9A]" />
                        <div className="text-[11px] text-[#9A9A9A]">Click, drag & drop, or Ctrl+V paste</div>
                      </div>
                    </>
                  )}

                  {(existingFiles.length > 0 || pendingFiles.length > 0) && (
                    <div className="mt-2 space-y-1.5 max-h-[140px] overflow-y-auto">
                      {existingFiles.map((f, i) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/50 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() => setViewerIndex(i)}
                            className="flex items-center gap-2 min-w-0 hover:underline flex-1 text-left"
                          >
                            {isImageMime(f.fileType, f.fileName) ? (
                              <img src={f.fileUrl} alt={f.fileName} className="w-7 h-7 rounded object-cover shrink-0 border border-[var(--apex-base-border)]" />
                            ) : (
                              renderFileIcon(f.fileType, f.fileName)
                            )}
                            <span className="truncate">{f.fileName}</span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <a href={f.fileUrl} target="_blank" rel="noreferrer" className="p-1 text-[#9A9A9A] hover:text-[var(--apex-theme-action-bg)]">
                              <Download size={12} />
                            </a>
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await meetingService.deleteFile(f.id);
                                  setFiles((prev) => prev.filter((x) => x.id !== f.id));
                                }}
                                className="p-1 text-red-500 hover:bg-red-500/10 rounded"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      {pendingFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/30 text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {renderFileIcon(f.type, f.name)}
                            <span className="truncate">{f.name}</span>
                            <span className="text-[10px] text-[#9A9A9A] shrink-0">({formatFileSize(f.size)})</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-red-500 hover:bg-red-500/10 rounded p-0.5 shrink-0"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {editingMeeting && !readOnly && (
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
              </div>

              {/* RIGHT COLUMN: Attendees (Team-grouped checkbox User Cards, same as Add User to Project) */}
              <div className="flex flex-col min-h-0 p-4 bg-[var(--apex-base-bg)]/40">
                <div className="flex items-center justify-between mb-2 shrink-0">
                  <span className="text-[12px] font-semibold flex items-center gap-1.5">
                    <Users size={14} />
                    Attendees ({mAttendeeIds.length + 1} incl. host)
                  </span>
                  {!readOnly && mAttendeeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMAttendeeIds([])}
                      className="text-[10px] text-red-500 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <ApexTextBox
                  value={attendeeSearch}
                  onChange={setAttendeeSearch}
                  hint="Search member or team..."
                  isSearch
                  className="w-full mb-2.5 shrink-0"
                />

                <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                  {groupedAttendeeTeams.map((grp) => {
                    const memberIds = grp.members.map((u) => u.id);
                    const selectedCount = memberIds.filter((id) => mAttendeeIds.includes(id)).length;
                    const allSelected = memberIds.length > 0 && selectedCount === memberIds.length;
                    return (
                      <div key={grp.team}>
                        <label
                          className={`flex items-center justify-between px-1.5 py-1 mb-1 rounded text-[11px] font-semibold uppercase tracking-wide text-[#9A9A9A] bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] ${
                            readOnly ? '' : 'cursor-pointer hover:bg-[var(--apex-control-hover-bg)]/60'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={allSelected}
                              disabled={readOnly}
                              onChange={() => {
                                if (allSelected) {
                                  setMAttendeeIds((prev) => prev.filter((id) => !memberIds.includes(id)));
                                } else {
                                  setMAttendeeIds((prev) => Array.from(new Set([...prev, ...memberIds])));
                                }
                              }}
                              className="w-3.5 h-3.5"
                            />
                            <span>{grp.team}</span>
                          </div>
                          <span className="text-[10px]">
                            {selectedCount}/{grp.members.length}
                          </span>
                        </label>
                        <div className="space-y-1">
                          {grp.members.map((u) => {
                            const checked = mAttendeeIds.includes(u.id);
                            return (
                              <label
                                key={u.id}
                                className={`flex items-center gap-2 px-2 py-1.5 rounded-[4px] border transition-colors ${
                                  readOnly ? 'opacity-70' : 'cursor-pointer'
                                } ${
                                  checked
                                    ? 'bg-[var(--apex-theme-action-bg)]/12 border-[var(--apex-theme-action-bg)]/40'
                                    : 'bg-[var(--apex-control-bg)] border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)]/50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={readOnly}
                                  onChange={() => {
                                    setMAttendeeIds((prev) =>
                                      checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                    );
                                  }}
                                  className="w-3.5 h-3.5 shrink-0"
                                />
                                <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={26} />
                                <div className="min-w-0 leading-tight">
                                  <div className="text-[12px] font-medium truncate">{u.name}</div>
                                  <div className="text-[10px] text-[#9A9A9A] truncate">{u.position || grp.team}</div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-[var(--apex-base-border)] flex items-center justify-between shrink-0 bg-[var(--apex-control-bg)]">
              <div>
                {editingMeeting && !readOnly && (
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
                {!readOnly && (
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

      {/* Unified File Viewer for Meeting Files */}
      <ApexFileViewerModal items={viewerItems} index={viewerIndex} onChangeIndex={setViewerIndex} />
    </div>
  );
};
