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

  async syncMeetingToTimeSheet(meeting: MeetingItem): Promise<void> {
    const supabase = getSupabase();
    const { error: delErr } = await supabase
      .from('APEX_TimeSheet')
      .delete()
      .eq('meeting_id', meeting.id);
    if (delErr) throw delErr;

    if (
      meeting.status === 'cancelled' ||
      (meeting.layout || '').toLowerCase() === 'delete' ||
      meeting.durationHours <= 0 ||
      !meeting.projectId ||
      !meeting.timesheetTypeId
    ) {
      await supabase
        .from('APEX_Meeting')
        .update({ timesheet_synced: false, updated_at: new Date().toISOString() })
        .eq('id', meeting.id);
      return;
    }

    const participants = Array.from(
      new Set([meeting.organizerId, ...meeting.attendeeIds].filter(Boolean))
    );
    if (participants.length === 0) return;

    const startDate = new Date(meeting.startAt);
    const { year, week } = getIsoWeekInfo(startDate);
    const dayCol = DAY_COLS[startDate.getDay()];

    const rows = participants.map((userId) => ({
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
      [dayCol]: meeting.durationHours,
      meeting_id: meeting.id,
    }));

    const { error: insErr } = await supabase.from('APEX_TimeSheet').insert(rows);
    if (insErr) throw insErr;

    await supabase
      .from('APEX_Meeting')
      .update({ timesheet_synced: true, updated_at: new Date().toISOString() })
      .eq('id', meeting.id);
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
    await this.syncMeetingToTimeSheet(meeting);
    return { ...meeting, timesheetSynced: meeting.durationHours > 0 };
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

    const meeting = mapMeeting(updated);
    await this.syncMeetingToTimeSheet(meeting);
    return meeting;
  },

  async deleteMeeting(id: string): Promise<void> {
    await this.updateMeeting(id, { status: 'cancelled', layout: 'delete' });
  },
};
