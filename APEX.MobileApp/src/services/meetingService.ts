import { getSupabase } from './supabase';
import { getIsoWeekInfo } from '@/utils/dateUtils';
import { storageService, BUCKETS } from './storageService';
import { messageService } from './messageService';

export type MeetingStatus = 'scheduled' | 'completed' | 'cancelled';

export interface MeetingRoom {
  id: string;
  name: string;
  capacity: number;
  location?: string;
  isOnline: boolean;
  sortOrder: number;
}

export interface MeetingFile {
  id: string;
  meetingId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  uploadedById?: string;
  createdAt: string;
}

export interface MeetingItem {
  id: string;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  durationHours: number;
  roomId?: string;
  locationLabel: string;
  meetingLink?: string;
  organizerId: string;
  attendeeIds: string[];
  projectId: string;
  timesheetTypeId: string;
  status: MeetingStatus;
  timesheetSynced: boolean;
  chatRoomId?: string;
  autoCalled: boolean;
  layout?: string;
  createdAt: string;
  updatedAt: string;
}

const DAY_COLS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/**
 * Compute working meeting hours excluding lunch break (12:30 - 13:30)
 */
export function calcMeetingHours(startIso: string, endIso: string): number {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;

  let totalMinutes = (end.getTime() - start.getTime()) / 60000;

  const lunchStart = new Date(start);
  lunchStart.setHours(12, 30, 0, 0);
  const lunchEnd = new Date(start);
  lunchEnd.setHours(13, 30, 0, 0);

  const overlapStart = Math.max(start.getTime(), lunchStart.getTime());
  const overlapEnd = Math.min(end.getTime(), lunchEnd.getTime());
  if (overlapEnd > overlapStart) {
    totalMinutes -= (overlapEnd - overlapStart) / 60000;
  }

  if (totalMinutes <= 0) return 0;
  return Math.round((totalMinutes / 60) * 100) / 100;
}

const mapRoom = (r: any): MeetingRoom => ({
  id: r.id,
  name: r.name || '',
  capacity: Number(r.capacity || 10),
  location: r.location || undefined,
  isOnline: Boolean(r.is_online),
  sortOrder: Number(r.sort_order || 0),
});

const mapMeeting = (m: any): MeetingItem => ({
  id: m.id,
  title: m.title || '',
  description: m.description || '',
  startAt: m.start_at,
  endAt: m.end_at,
  durationHours: Number(m.duration_hours || 0),
  roomId: m.room_id || undefined,
  locationLabel: m.location_label || '',
  meetingLink: m.meeting_link || undefined,
  organizerId: m.organizer_id || '',
  attendeeIds: Array.isArray(m.attendee_ids) ? m.attendee_ids.filter(Boolean) : [],
  projectId: m.project_id || '',
  timesheetTypeId: m.timesheet_type_id || '',
  status: (m.status || 'scheduled') as MeetingStatus,
  timesheetSynced: Boolean(m.timesheet_synced),
  chatRoomId: m.chat_room_id || undefined,
  autoCalled: Boolean(m.auto_called),
  layout: m.layout || undefined,
  createdAt: m.created_at,
  updatedAt: m.updated_at || m.created_at,
});

const mapMeetingFile = (f: any): MeetingFile => ({
  id: f.id,
  meetingId: f.meeting_id,
  fileName: f.file_name,
  fileUrl: f.file_url,
  fileType: f.file_type || '',
  fileSize: Number(f.file_size || 0),
  uploadedById: f.uploaded_by_id || undefined,
  createdAt: f.created_at,
});

async function ensureMeetingGroupChat(
  existingRoomId: string | undefined,
  title: string,
  organizerId: string,
  attendeeIds: string[]
): Promise<string> {
  const supabase = getSupabase();
  if (existingRoomId) {
    await messageService.ensureRoomMembers(existingRoomId, [organizerId, ...attendeeIds]);
    return existingRoomId;
  }

  const now = new Date().toISOString();
  const { data: room, error } = await supabase
    .from('APEX_Message_Room')
    .insert([
      {
        kind: 'group',
        title: `[Meeting] ${title}`,
        create_by_id: organizerId,
        created_at: now,
        update_at: now,
      },
    ])
    .select('id')
    .single();
  if (error) throw error;

  const uniqueMembers = Array.from(new Set([organizerId, ...attendeeIds.filter(Boolean)]));
  await supabase.from('APEX_Message_Member').insert(
    uniqueMembers.map((uId) => ({
      room_id: room.id,
      user_id: uId,
      is_admin: uId === organizerId,
      pinned: false,
      created_at: now,
    }))
  );
  return room.id;
}

export const meetingService = {
  async fetchRooms(): Promise<MeetingRoom[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Meeting_Room')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    return (data || []).map(mapRoom);
  },

  async fetchMeetings(): Promise<MeetingItem[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Meeting')
      .select('*')
      .order('start_at', { ascending: true });
    if (error) throw error;
    return (data || [])
      .filter((r: any) => (r.layout || '').toLowerCase() !== 'delete')
      .map(mapMeeting);
  },

  async fetchFiles(): Promise<MeetingFile[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Meeting_File')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data || []).map(mapMeetingFile);
  },

  async uploadFile(meetingId: string, file: File, uploadedById?: string): Promise<MeetingFile> {
    const safeName = file.name.replace(/[<>:"/\\|?*]/g, '_');
    const storagePath = `meetings/${meetingId}/${Date.now()}_${safeName}`;
    const url = await storageService.uploadFile(BUCKETS.TASK_FILE, storagePath, file);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Meeting_File')
      .insert([
        {
          meeting_id: meetingId,
          file_name: file.name,
          file_url: url,
          file_type: file.type || '',
          file_size: file.size || 0,
          uploaded_by_id: uploadedById || null,
        },
      ])
      .select('*')
      .single();
    if (error) throw error;
    return mapMeetingFile(data);
  },

  async deleteFile(fileId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_Meeting_File').delete().eq('id', fileId);
    if (error) throw error;
  },

  async markAutoCalled(meetingId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Meeting')
      .update({ auto_called: true, updated_at: new Date().toISOString() })
      .eq('id', meetingId);
  },

  async syncMeetingToTimeSheet(meeting: MeetingItem, prevMeeting?: MeetingItem): Promise<boolean> {
    const supabase = getSupabase();
    type DayCol = (typeof DAY_COLS)[number];
    type BreakdownEntry = { day: DayCol; hours: number };

    const round2 = (n: number): number => Math.round(n * 100) / 100;
    const toNum = (v: any): number => (v !== null && v !== undefined && !isNaN(Number(v)) ? Number(v) : 0);
    const parseBreakdown = (raw: any): Record<string, BreakdownEntry> => {
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        return { ...(raw as Record<string, BreakdownEntry>) };
      }
      return {};
    };
    const isRowEmpty = (row: Record<string, any>, bd: Record<string, BreakdownEntry>): boolean => {
      if (Object.keys(bd).length > 0) return false;
      return DAY_COLS.every((d) => toNum(row[d]) <= 0);
    };

    const removeContribution = async (row: any, fallback?: { day: DayCol; hours: number }) => {
      const bd = parseBreakdown(row.meeting_breakdown);
      const entry = bd[meeting.id];
      const hasLegacyRef = row.meeting_id === meeting.id;
      if (!entry && !hasLegacyRef) return;

      const dayToSub: DayCol | undefined = entry?.day ?? (hasLegacyRef ? fallback?.day : undefined);
      const hoursToSub = entry ? toNum(entry.hours) : hasLegacyRef ? toNum(fallback?.hours) : 0;

      const patch: Record<string, any> = {};
      if (dayToSub && hoursToSub > 0) {
        const nextVal = round2(Math.max(0, toNum(row[dayToSub]) - hoursToSub));
        patch[dayToSub] = nextVal > 0 ? nextVal : null;
      }

      delete bd[meeting.id];
      const merged = { ...row, ...patch };
      if (isRowEmpty(merged, bd)) {
        const { error: delErr } = await supabase.from('APEX_TimeSheet').delete().eq('id', row.id);
        if (delErr) throw delErr;
      } else {
        const remainingIds = Object.keys(bd);
        const { error: updErr } = await supabase
          .from('APEX_TimeSheet')
          .update({
            ...patch,
            meeting_breakdown: bd,
            meeting_id: remainingIds.length > 0 ? remainingIds[0] : null,
          })
          .eq('id', row.id);
        if (updErr) throw updErr;
      }
    };

    // 1) Collect all existing rows that might contain this meeting's contribution
    const fallbackMeta = prevMeeting
      ? {
          day: DAY_COLS[new Date(prevMeeting.startAt).getDay()],
          hours: prevMeeting.durationHours,
        }
      : {
          day: DAY_COLS[new Date(meeting.startAt).getDay()],
          hours: meeting.durationHours,
        };

    const candidateRows = new Map<string, any>();

    // 1a) Rows linked via legacy meeting_id column
    const { data: legacyRows, error: legacyErr } = await supabase
      .from('APEX_TimeSheet')
      .select('*')
      .eq('meeting_id', meeting.id);
    if (legacyErr) throw legacyErr;
    (legacyRows || []).forEach((r: any) => candidateRows.set(r.id, r));

    // 1b) Rows linked via meeting_breakdown JSONB key (handles multiple meetings on 1 weekly row)
    const { data: bdRows, error: bdErr } = await supabase
      .from('APEX_TimeSheet')
      .select('*')
      .not(`meeting_breakdown->${meeting.id}`, 'is', null);
    if (!bdErr && bdRows) {
      bdRows.forEach((r: any) => candidateRows.set(r.id, r));
    }

    // 1c) Also inspect prevMeeting week/project/kind rows as a safety net
    if (prevMeeting && prevMeeting.projectId && prevMeeting.timesheetTypeId) {
      const prevDate = new Date(prevMeeting.startAt);
      const { year: prevYear, week: prevWeek } = getIsoWeekInfo(prevDate);
      const { data: prevWeekRows } = await supabase
        .from('APEX_TimeSheet')
        .select('*')
        .eq('project_id', prevMeeting.projectId)
        .eq('kind', prevMeeting.timesheetTypeId)
        .eq('year', prevYear)
        .eq('week', prevWeek);
      (prevWeekRows || []).forEach((r: any) => candidateRows.set(r.id, r));
    }

    for (const row of candidateRows.values()) {
      await removeContribution(row, fallbackMeta);
    }

    const shouldSync =
      meeting.status !== 'cancelled' &&
      (meeting.layout || '').toLowerCase() !== 'delete' &&
      meeting.durationHours > 0 &&
      Boolean(meeting.projectId) &&
      Boolean(meeting.timesheetTypeId);

    const participants = Array.from(
      new Set([meeting.organizerId, ...meeting.attendeeIds].filter(Boolean))
    );

    if (!shouldSync || participants.length === 0) {
      await supabase
        .from('APEX_Meeting')
        .update({ timesheet_synced: false, updated_at: new Date().toISOString() })
        .eq('id', meeting.id);
      return false;
    }

    const startDate = new Date(meeting.startAt);
    const { year, week } = getIsoWeekInfo(startDate);
    const dayCol = DAY_COLS[startDate.getDay()];

    // 2) Merge/UPSERT into the single UNIQUE (user_id, project_id, year, week, kind) row per user
    for (const userId of participants) {
      const applyToExisting = async (existing: any) => {
        const bd = parseBreakdown(existing.meeting_breakdown);
        const prevEntry = bd[meeting.id];
        const patch: Record<string, any> = {};

        // Safety idempotency: remove previous contribution for this meeting if still present
        if (prevEntry) {
          const restored = round2(Math.max(0, toNum(existing[prevEntry.day]) - toNum(prevEntry.hours)));
          patch[prevEntry.day] = restored > 0 ? restored : null;
        }
        const baseForDay = patch[dayCol] !== undefined ? toNum(patch[dayCol]) : toNum(existing[dayCol]);
        patch[dayCol] = round2(baseForDay + meeting.durationHours);
        bd[meeting.id] = { day: dayCol, hours: meeting.durationHours };

        const { error: updErr } = await supabase
          .from('APEX_TimeSheet')
          .update({
            ...patch,
            meeting_breakdown: bd,
            meeting_id: existing.meeting_id || meeting.id,
          })
          .eq('id', existing.id);
        if (updErr) throw updErr;
      };

      const { data: existing, error: findErr } = await supabase
        .from('APEX_TimeSheet')
        .select('*')
        .eq('user_id', userId)
        .eq('project_id', meeting.projectId)
        .eq('kind', meeting.timesheetTypeId)
        .eq('year', year)
        .eq('week', week)
        .maybeSingle();
      if (findErr) throw findErr;

      if (existing) {
        await applyToExisting(existing);
      } else {
        const newRow: Record<string, any> = {
          id: crypto.randomUUID(),
          user_id: userId,
          project_id: meeting.projectId,
          kind: meeting.timesheetTypeId,
          year,
          week,
          mon: null,
          tue: null,
          wed: null,
          thu: null,
          fri: null,
          sat: null,
          sun: null,
          [dayCol]: round2(meeting.durationHours),
          meeting_id: meeting.id,
          meeting_breakdown: {
            [meeting.id]: { day: dayCol, hours: meeting.durationHours },
          },
        };
        const { error: insErr } = await supabase.from('APEX_TimeSheet').insert([newRow]);
        if (insErr) {
          // Handle rare concurrent insert hitting UNIQUE (user_id, project_id, year, week, kind)
          if (insErr.code === '23505') {
            const { data: retryExisting, error: retryFindErr } = await supabase
              .from('APEX_TimeSheet')
              .select('*')
              .eq('user_id', userId)
              .eq('project_id', meeting.projectId)
              .eq('kind', meeting.timesheetTypeId)
              .eq('year', year)
              .eq('week', week)
              .single();
            if (retryFindErr) throw retryFindErr;
            await applyToExisting(retryExisting);
          } else {
            throw insErr;
          }
        }
      }
    }

    await supabase
      .from('APEX_Meeting')
      .update({ timesheet_synced: true, updated_at: new Date().toISOString() })
      .eq('id', meeting.id);
    return true;
  },

  async createMeeting(input: {
    title: string;
    description: string;
    startAt: string;
    endAt: string;
    roomId?: string;
    isOnline?: boolean;
    locationLabel: string;
    meetingLink?: string;
    organizerId: string;
    attendeeIds: string[];
    projectId: string;
    timesheetTypeId: string;
  }): Promise<MeetingItem> {
    const supabase = getSupabase();
    const durationHours = calcMeetingHours(input.startAt, input.endAt);
    const uniqueAttendees = Array.from(new Set(input.attendeeIds.filter(Boolean)));

    let chatRoomId: string | null = null;
    if (input.isOnline) {
      chatRoomId = await ensureMeetingGroupChat(
        undefined,
        input.title.trim(),
        input.organizerId,
        uniqueAttendees
      );
    }

    const { data, error } = await supabase
      .from('APEX_Meeting')
      .insert([
        {
          title: input.title.trim(),
          description: input.description.trim(),
          start_at: input.startAt,
          end_at: input.endAt,
          duration_hours: durationHours,
          room_id: input.roomId || null,
          location_label: input.locationLabel.trim(),
          meeting_link: input.meetingLink?.trim() || null,
          organizer_id: input.organizerId,
          attendee_ids: uniqueAttendees,
          project_id: input.projectId,
          timesheet_type_id: input.timesheetTypeId,
          status: 'scheduled',
          timesheet_synced: false,
          chat_room_id: chatRoomId,
          auto_called: false,
        },
      ])
      .select('*')
      .single();
    if (error) throw error;

    const meeting = mapMeeting(data);
    const synced = await this.syncMeetingToTimeSheet(meeting);
    return { ...meeting, timesheetSynced: synced };
  },

  async updateMeeting(
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      startAt: string;
      endAt: string;
      roomId: string | null;
      isOnline: boolean;
      locationLabel: string;
      meetingLink: string | null;
      attendeeIds: string[];
      projectId: string;
      timesheetTypeId: string;
      status: MeetingStatus;
      layout: string;
      resetAutoCall: boolean;
    }>
  ): Promise<MeetingItem> {
    const supabase = getSupabase();
    const { data: existing, error: fetchErr } = await supabase
      .from('APEX_Meeting')
      .select('*')
      .eq('id', id)
      .single();
    if (fetchErr) throw fetchErr;

    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    const nextStart = patch.startAt ?? existing.start_at;
    const nextEnd = patch.endAt ?? existing.end_at;
    const nextDuration = calcMeetingHours(nextStart, nextEnd);
    const nextAttendees =
      patch.attendeeIds !== undefined
        ? Array.from(new Set(patch.attendeeIds.filter(Boolean)))
        : Array.isArray(existing.attendee_ids)
        ? existing.attendee_ids.filter(Boolean)
        : [];

    let nextChatRoomId: string | null = existing.chat_room_id || null;
    if (patch.isOnline && patch.status !== 'cancelled' && (patch.layout || '').toLowerCase() !== 'delete') {
      nextChatRoomId = await ensureMeetingGroupChat(
        nextChatRoomId || undefined,
        nextTitle,
        existing.organizer_id,
        nextAttendees
      );
    }

    const payload: Record<string, any> = {
      updated_at: new Date().toISOString(),
      duration_hours: nextDuration,
      chat_room_id: nextChatRoomId,
    };
    if (patch.title !== undefined) payload.title = nextTitle;
    if (patch.description !== undefined) payload.description = patch.description.trim();
    if (patch.startAt !== undefined) payload.start_at = patch.startAt;
    if (patch.endAt !== undefined) payload.end_at = patch.endAt;
    if (patch.roomId !== undefined) payload.room_id = patch.roomId;
    if (patch.locationLabel !== undefined) payload.location_label = patch.locationLabel.trim();
    if (patch.meetingLink !== undefined) payload.meeting_link = patch.meetingLink ? patch.meetingLink.trim() : null;
    if (patch.attendeeIds !== undefined) payload.attendee_ids = nextAttendees;
    if (patch.projectId !== undefined) payload.project_id = patch.projectId;
    if (patch.timesheetTypeId !== undefined) payload.timesheet_type_id = patch.timesheetTypeId;
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.layout !== undefined) payload.layout = patch.layout;
    if (patch.resetAutoCall) payload.auto_called = false;

    const { data: updated, error: updErr } = await supabase
      .from('APEX_Meeting')
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (updErr) throw updErr;

    const prevMeeting = mapMeeting(existing);
    const meeting = mapMeeting(updated);
    const synced = await this.syncMeetingToTimeSheet(meeting, prevMeeting);
    return { ...meeting, timesheetSynced: synced };
  },

  async deleteMeeting(id: string): Promise<void> {
    await this.updateMeeting(id, { status: 'cancelled', layout: 'delete' });
  },
};
