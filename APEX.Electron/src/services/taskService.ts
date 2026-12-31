import { getSupabase } from './supabase';
import { TaskItem, TaskStatus } from '@/types';
import {
  TASK_STATUS,
  normalizeTaskStatus,
  getTaskStatusName,
} from '@/utils/statusConstants';
import { workHours, addWorkHours, overtimeHours, calcTaskPerformance } from '@/utils/dateUtils';

export interface SupabaseTaskRow {
  id: string;
  name: string;
  detail?: string;
  project_id: string;
  assigned_to_id: string;
  assigned_by_id: string;
  create_by_id?: string;
  update_by_id?: string;
  created_at: string;
  update_at?: string;
  status: number;
  progress?: number;
  planned_start?: string;
  planned_end?: string;
  started_at?: string;
  checked_at?: string;
  completed_at?: string;
  seen_at?: string;
  hours_planned?: number;
  hours_complete?: number;
  hours_ot?: number;
  ot_note?: string;
  check_only?: boolean;
  folder?: string;
  area?: number;
  zone_building?: string;
  level?: string;
  eta?: string;
  option_id?: string | null;
  timesheet_type_id?: string | null;
  rd_request_id?: string | null;
  review_comment?: string;
  borrow_info?: string;
  parent_id?: string;
  layout?: string;
}

export interface TaskFileRow {
  id: string;
  taskId: string;
  fileName: string;
  storageKey: string;
  fileGroup: string;
  createdAt: string;
}

async function fetchPaged<T>(
  table: string,
  select: string,
  buildQuery: (q: any) => any
): Promise<T[]> {
  const supabase = getSupabase();
  const pageSize = 1000;
  let from = 0;
  const all: T[] = [];

  while (true) {
    let q = supabase.from(table).select(select).range(from, from + pageSize - 1);
    q = buildQuery(q);
    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...(data as unknown as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return all;
}

function mapTaskRows(rows: SupabaseTaskRow[]): TaskItem[] {
  return rows.map((row) => {
    const status = normalizeTaskStatus(row.status);
    let deadlineStr = '';
    if (row.planned_end) {
      try {
        const d = new Date(row.planned_end);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        deadlineStr = `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
      } catch {
        deadlineStr = row.planned_end;
      }
    }

    const isComplete = status === TASK_STATUS.COMPLETE;
    const planned = row.hours_planned ?? 0;
    const complete = row.hours_complete ?? 0;

    return {
      id: row.id,
      name: row.name || 'Untitled Task',
      detail: row.detail || '',
      projectId: row.project_id || '',
      projectName: '',
      projectKey: '',
      parentId: row.parent_id || null,
      status: status as TaskStatus,
      statusName: getTaskStatusName(status),
      assignedToId: row.assigned_to_id || '',
      assignedToName: '',
      assignedToInitials: '',
      assignedToColor: '#1E3A8A',
      assignedById: row.assigned_by_id || '',
      assignedByName: '',
      createById: row.create_by_id || '',
      deadlineText: deadlineStr,
      plannedStart: row.planned_start,
      plannedEnd: row.planned_end,
      hoursPlanned: planned,
      hoursReport: isComplete ? complete : planned,
      hoursComplete: complete,
      hoursOt: row.hours_ot || 0,
      otNote: row.ot_note || '',
      progress: row.progress ?? (isComplete ? 100 : 0),
      performance: isComplete
        ? calcTaskPerformance(row.planned_start, row.planned_end, row.started_at, row.completed_at, 0)
        : 0,
      checkOnly: Boolean(row.check_only),
      hasLike: false,
      isHeld: status === TASK_STATUS.HOLD,
      fileCount: 0,
      chatCount: 0,
      folder: row.folder || '',
      area: row.area,
      zoneBuilding: row.zone_building || '',
      level: row.level || '',
      eta: row.eta || '',
      optionId: row.option_id || null,
      timesheetTypeId: row.timesheet_type_id || null,
      rdRequestId: row.rd_request_id || null,
      reviewComment: row.review_comment || '',
      borrowInfo: row.borrow_info || '',
      layout: row.layout || '',
      isDeleted: (row.layout || '').toLowerCase() === 'delete',
      seenAt: row.seen_at,
      startedAt: row.started_at,
      checkedAt: row.checked_at,
      completedAt: row.completed_at,
      createdAt: row.created_at,
    };
  });
}

export const taskService = {
  async fetchTasks(includeDeleted = false): Promise<TaskItem[]> {
    const rows = await fetchPaged<SupabaseTaskRow>('APEX_Task', '*', (q) => {
      if (!includeDeleted) {
        q = q.or('layout.is.null,layout.neq.delete');
      }
      return q.order('created_at', { ascending: true });
    });

    return mapTaskRows(rows);
  },

  /**
   * Sliding-window query matching APEXApp F_Supabase.GetTasksAsync:
   * Fetches only tasks whose planned_start, planned_end, or created_at falls within [startIso, endIso)
   * (plus optionally active non-completed tasks on initial load).
   */
  async fetchTasksInRange(
    startIso: string,
    endIso: string,
    includeDeleted = false,
    includeActive = false
  ): Promise<TaskItem[]> {
    const rangeFilter = includeActive
      ? `and(planned_start.gte.${startIso},planned_start.lt.${endIso}),and(planned_end.gte.${startIso},planned_end.lt.${endIso}),and(created_at.gte.${startIso},created_at.lt.${endIso}),status.in.(1,2,3,4,5)`
      : `and(planned_start.gte.${startIso},planned_start.lt.${endIso}),and(planned_end.gte.${startIso},planned_end.lt.${endIso}),and(created_at.gte.${startIso},created_at.lt.${endIso})`;

    const rows = await fetchPaged<SupabaseTaskRow>('APEX_Task', '*', (q) => {
      q = q.or(rangeFilter);
      return q.order('created_at', { ascending: true });
    });

    const filtered = includeDeleted
      ? rows
      : rows.filter((r) => (r.layout || '').toLowerCase() !== 'delete');

    return mapTaskRows(filtered);
  },

  async fetchTaskById(taskId: string): Promise<TaskItem | null> {
    if (!taskId) return null;
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task')
      .select('*')
      .eq('id', taskId)
      .maybeSingle();
    if (error || !data) return null;
    return mapTaskRows([data as SupabaseTaskRow])[0] || null;
  },

  async createTask(payload: Partial<SupabaseTaskRow>): Promise<string> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task')
      .insert([
        {
          ...payload,
          status: payload.status ?? TASK_STATUS.NEW,
          progress: payload.progress ?? 0,
          created_at: new Date().toISOString(),
        },
      ])
      .select('id')
      .single();

    if (error) {
      console.error('Error inserting task:', error);
      throw error;
    }
    return data.id;
  },

  async updateTask(taskId: string, payload: Partial<SupabaseTaskRow>): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Task')
      .update({
        ...payload,
        update_at: new Date().toISOString(),
      })
      .eq('id', taskId);

    if (error) {
      console.error('Error updating task:', error);
      throw error;
    }
  },

  async updateTaskStatus(
    task: TaskItem,
    status: TaskStatus,
    userId: string,
    comment?: string,
    overrideHoursComplete?: number
  ): Promise<void> {
    const supabase = getSupabase();
    const now = new Date().toISOString();
    const norm = normalizeTaskStatus(status);
    const updatePayload: Record<string, any> = {
      status: norm,
      update_at: now,
      update_by_id: userId,
    };

    if (norm === TASK_STATUS.START) {
      if (!task.startedAt) {
        updatePayload.started_at = now;
      }
    } else if (norm === TASK_STATUS.CHECKED) {
      updatePayload.checked_at = now;
    } else if (norm === TASK_STATUS.COMPLETE) {
      const from = task.startedAt || task.plannedStart || now;
      const weekend = Boolean(task.otNote && task.otNote.trim().length > 0);
      const hrs = overrideHoursComplete !== undefined ? overrideHoursComplete : workHours(from, now, weekend);
      const ot = weekend ? hrs : overtimeHours(from, now);

      updatePayload.completed_at = now;
      updatePayload.progress = 100;
      updatePayload.hours_complete = hrs;
      updatePayload.hours_ot = ot;
      if (!task.startedAt) updatePayload.started_at = from;
      if (comment !== undefined) updatePayload.review_comment = comment;
    }

    const { error } = await supabase
      .from('APEX_Task')
      .update(updatePayload)
      .eq('id', task.id);

    if (error) {
      console.error('Error updating task status:', error);
      throw error;
    }

    // Reset reactions on status change matching TaskViewModel.PatchStatusAsync
    await supabase
      .from('APEX_Task_Reaction')
      .delete()
      .eq('task_id', task.id)
      .eq('user_id', userId);
  },

  async updateTaskHoursComplete(taskId: string, hoursComplete: number, userId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Task')
      .update({
        hours_complete: hoursComplete,
        update_at: new Date().toISOString(),
        update_by_id: userId,
      })
      .eq('id', taskId);
    if (error) {
      console.error('Error updating task hours_complete:', error);
    }
  },

  async updateTaskProgress(taskId: string, progress: number, userId: string): Promise<void> {
    const supabase = getSupabase();
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
    await supabase
      .from('APEX_Task')
      .update({ progress: clamped, update_at: new Date().toISOString(), update_by_id: userId })
      .eq('id', taskId);
  },

  async updateTaskReviewComment(taskId: string, reviewComment: string, userId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Task')
      .update({ review_comment: reviewComment, update_at: new Date().toISOString(), update_by_id: userId })
      .eq('id', taskId);
  },

  async toggleTaskHold(task: TaskItem, userId: string): Promise<number> {
    const supabase = getSupabase();
    const now = new Date().toISOString();
    const currentlyHeld = normalizeTaskStatus(task.status) === TASK_STATUS.HOLD;

    if (currentlyHeld) {
      // Find open hold row (APEX_Task_Hold has id, task_id, caused_by_task_id, status, start, end)
      const { data: openHold } = await supabase
        .from('APEX_Task_Hold')
        .select('*')
        .eq('task_id', task.id)
        .is('end', null)
        .order('start', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openHold) {
        await supabase
          .from('APEX_Task_Hold')
          .update({ end: now })
          .eq('id', openHold.id);
      }

      const restoredStatus =
        openHold?.status !== null && openHold?.status !== undefined
          ? normalizeTaskStatus(openHold.status)
          : task.startedAt
          ? TASK_STATUS.START
          : TASK_STATUS.NEW;

      const patch: Record<string, any> = {
        status: restoredStatus,
        update_at: now,
        update_by_id: userId,
      };

      // Extend planned_end by hold duration (TaskViewModel.cs:599-608)
      if (openHold?.start && task.plannedEnd) {
        const holdHrs = workHours(openHold.start, now);
        if (holdHrs > 0) {
          patch.planned_end = addWorkHours(task.plannedEnd, holdHrs).toISOString();
        }
      }

      await supabase.from('APEX_Task').update(patch).eq('id', task.id);
      return restoredStatus;
    } else {
      await supabase.from('APEX_Task_Hold').insert([
        {
          task_id: task.id,
          status: normalizeTaskStatus(task.status),
          start: now,
        },
      ]);

      await supabase
        .from('APEX_Task')
        .update({ status: TASK_STATUS.HOLD, update_at: now, update_by_id: userId })
        .eq('id', task.id);

      return TASK_STATUS.HOLD;
    }
  },

  async fetchTaskHoldHoursForTask(taskId: string): Promise<number> {
    if (!taskId) return 0;
    const supabase = getSupabase();
    const { data } = await supabase
      .from('APEX_Task_Hold')
      .select('start, end')
      .eq('task_id', taskId);
    const nowIso = new Date().toISOString();
    return (data || []).reduce((sum: number, h: any) => {
      if (!h.start) return sum;
      return sum + workHours(h.start, h.end || nowIso);
    }, 0);
  },

  /**
   * Single POST RPC replacing chunked fetchTaskMeta (4×24 GETs) + fetchTaskHolds (36 GETs) + APEX_Task_Read GET.
   * Falls back safely to legacy helpers if RPC is missing on a secondary DB.
   */
  async fetchTaskMetaAndHolds(
    taskIds: string[],
    currentUserId: string
  ): Promise<{
    fileCounts: Record<string, number>;
    chatCounts: Record<string, number>;
    likedTaskIds: Set<string>;
    reactionKinds: Record<string, string>;
    holdsMap: Record<string, number>;
  }> {
    const fileCounts: Record<string, number> = {};
    const chatCounts: Record<string, number> = {};
    const likedTaskIds = new Set<string>();
    const reactionKinds: Record<string, string> = {};
    const holdsMap: Record<string, number> = {};
    if (taskIds.length === 0) {
      return { fileCounts, chatCounts, likedTaskIds, reactionKinds, holdsMap };
    }

    const supabase = getSupabase();
    const { data, error } = await supabase.rpc('get_task_meta_and_holds', {
      p_user_id: currentUserId,
      p_task_ids: taskIds,
    });

    if (error || !Array.isArray(data)) {
      console.warn('RPC get_task_meta_and_holds fallback:', error?.message);
      const [meta, legacyHolds] = await Promise.all([
        this.fetchTaskMeta(taskIds, currentUserId),
        this.fetchTaskHolds(taskIds),
      ]);
      return { ...meta, holdsMap: legacyHolds };
    }

    const nowIso = new Date().toISOString();
    data.forEach((row: any) => {
      const tid = row.task_id as string;
      if (!tid) return;
      if (row.file_count > 0) fileCounts[tid] = Number(row.file_count);
      if (row.chat_count > 0) chatCounts[tid] = Number(row.chat_count);
      if (row.has_like) {
        likedTaskIds.add(tid);
        reactionKinds[tid] = row.reaction_kind || 'like';
      }
      if (Array.isArray(row.hold_spans) && row.hold_spans.length > 0) {
        let total = 0;
        row.hold_spans.forEach((h: any) => {
          if (h?.start) total += workHours(h.start, h.end || nowIso);
        });
        if (total > 0) holdsMap[tid] = total;
      }
    });

    return { fileCounts, chatCounts, likedTaskIds, reactionKinds, holdsMap };
  },

  async fetchTaskHolds(taskIds: string[]): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    if (taskIds.length === 0) return result;
    const supabase = getSupabase();

    for (let i = 0; i < taskIds.length; i += 40) {
      const chunk = taskIds.slice(i, i + 40);
      const { data } = await supabase
        .from('APEX_Task_Hold')
        .select('task_id, start, end')
        .in('task_id', chunk);

      (data || []).forEach((h: any) => {
        if (!h.start) return;
        const hrs = workHours(h.start, h.end || new Date().toISOString());
        result[h.task_id] = (result[h.task_id] || 0) + hrs;
      });
    }
    return result;
  },

  async setTaskReaction(taskId: string, userId: string, kind: string | null): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Task_Reaction')
      .delete()
      .eq('task_id', taskId)
      .eq('user_id', userId);

    if (kind) {
      const { error } = await supabase
        .from('APEX_Task_Reaction')
        .insert([{ task_id: taskId, user_id: userId, kind }]);
      if (error) console.error('Error inserting task reaction:', error);
    }
  },

  async deleteTaskTree(taskIds: string[]): Promise<void> {
    const supabase = getSupabase();
    // Delete leaves first, root last matching TaskViewModel.ConfirmDeleteAsync
    for (const id of taskIds) {
      await supabase.from('APEX_Task').delete().eq('id', id);
    }
  },

  async fetchTaskMeta(
    taskIds: string[],
    currentUserId: string
  ): Promise<{
    fileCounts: Record<string, number>;
    chatCounts: Record<string, number>;
    likedTaskIds: Set<string>;
    reactionKinds: Record<string, string>;
  }> {
    const fileCounts: Record<string, number> = {};
    const chatCounts: Record<string, number> = {};
    const likedTaskIds = new Set<string>();
    const reactionKinds: Record<string, string> = {};
    if (taskIds.length === 0) return { fileCounts, chatCounts, likedTaskIds, reactionKinds };

    const supabase = getSupabase();

    // Fetch read timestamps for currentUser
    const { data: readsData } = await supabase
      .from('APEX_Task_Read')
      .select('task_id, chat_read_at, file_read_at')
      .eq('user_id', currentUserId);

    const readMap = new Map<string, { chatReadAt?: string; fileReadAt?: string }>();
    (readsData || []).forEach((r: any) => {
      readMap.set(r.task_id, { chatReadAt: r.chat_read_at, fileReadAt: r.file_read_at });
    });

    for (let i = 0; i < taskIds.length; i += 60) {
      const chunk = taskIds.slice(i, i + 60);
      const [filesRes, reactsRes, roomsRes] = await Promise.all([
        supabase.from('APEX_Task_File').select('task_id, created_at').in('task_id', chunk),
        supabase.from('APEX_Task_Reaction').select('task_id, user_id, kind').in('task_id', chunk),
        supabase.from('APEX_Message_Room').select('id, task_id').in('task_id', chunk),
      ]);

      (filesRes.data || []).forEach((r: { task_id: string; created_at: string }) => {
        const read = readMap.get(r.task_id)?.fileReadAt;
        if (!read || r.created_at > read) {
          fileCounts[r.task_id] = (fileCounts[r.task_id] || 0) + 1;
        }
      });

      (reactsRes.data || []).forEach((r: { task_id: string; user_id: string; kind: string }) => {
        if (r.user_id === currentUserId) {
          likedTaskIds.add(r.task_id);
          reactionKinds[r.task_id] = r.kind || 'like';
        }
      });

      const roomToTask = new Map<string, string>();
      (roomsRes.data || []).forEach((rm: { id: string; task_id: string }) => {
        if (rm.task_id) roomToTask.set(rm.id, rm.task_id);
      });
      if (roomToTask.size > 0) {
        const { data: lines } = await supabase
          .from('APEX_Message_Line')
          .select('room_id, user_id, created_at')
          .in('room_id', Array.from(roomToTask.keys()));

        (lines || []).forEach((ln: any) => {
          const tid = roomToTask.get(ln.room_id);
          if (!tid || ln.user_id === currentUserId) return;
          const read = readMap.get(tid)?.chatReadAt;
          if (!read || ln.created_at > read) {
            chatCounts[tid] = (chatCounts[tid] || 0) + 1;
          }
        });
      }
    }

    return { fileCounts, chatCounts, likedTaskIds, reactionKinds };
  },

  async fetchTaskFiles(taskId: string): Promise<TaskFileRow[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task_File')
      .select('id, task_id, file_name, storage_key, file_group, created_at')
      .eq('task_id', taskId)
      .order('created_at', { ascending: true })
      .order('file_name', { ascending: true });

    if (error) {
      console.error('Error fetching task files:', error);
      return [];
    }

    return (data || []).map((r: any) => ({
      id: r.id,
      taskId: r.task_id,
      fileName: r.file_name || 'Attachment',
      storageKey: r.storage_key || '',
      fileGroup: r.file_group || 'New',
      createdAt: r.created_at,
    }));
  },

  async insertTaskFile(
    taskId: string,
    fileName: string,
    storageKey: string,
    fileGroup = 'New'
  ): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_Task_File').insert([
      {
        task_id: taskId,
        file_name: fileName,
        storage_key: storageKey,
        file_group: fileGroup,
        created_at: new Date().toISOString(),
      },
    ]);

    if (error) {
      console.error('Error inserting task file:', error);
      throw error;
    }
  },

  async deleteTaskFile(fileId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_Task_File').delete().eq('id', fileId);
    if (error) {
      console.error('Error deleting task file:', error);
      throw error;
    }
  },

  async markTaskAsRead(userId: string, taskId: string, kind: 'chat' | 'file'): Promise<void> {
    const supabase = getSupabase();
    const now = new Date().toISOString();
    const payload =
      kind === 'chat'
        ? { user_id: userId, task_id: taskId, chat_read_at: now }
        : { user_id: userId, task_id: taskId, file_read_at: now };

    await supabase
      .from('APEX_Task_Read')
      .upsert([payload], { onConflict: 'user_id,task_id' });
  },

  async insertTaskBorrow(payload: {
    task_id: string;
    requester_id: string;
    user_id: string;
    approver_id?: string;
    reason: string;
    task_name: string;
    project_name: string;
  }): Promise<string> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task_Borrow')
      .insert([
        {
          ...payload,
          status: 'pending',
          update_at: new Date().toISOString(),
        },
      ])
      .select('id')
      .single();
    if (error) throw error;
    return data.id;
  },

  async decideTaskBorrow(borrowId: string, status: 'approved' | 'rejected'): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Task_Borrow')
      .update({ status, update_at: new Date().toISOString() })
      .eq('id', borrowId);
    if (error) throw error;
  },

  async fetchTaskSharesByTask(taskId: string): Promise<{ userId: string; isReadOnly: boolean; message: string }[]> {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('APEX_Task_Share')
      .select('user_id, is_read_only, message')
      .eq('task_id', taskId);
    return (data || []).map((r: any) => ({
      userId: r.user_id,
      isReadOnly: Boolean(r.is_read_only),
      message: r.message || '',
    }));
  },

  async addTaskCcMembers(taskId: string, userIds: string[], creatorId: string): Promise<void> {
    if (!taskId || userIds.length === 0) return;
    const supabase = getSupabase();
    const { data: existing } = await supabase
      .from('APEX_Task_Share')
      .select('user_id')
      .eq('task_id', taskId);
    const existingSet = new Set((existing || []).map((r: any) => r.user_id));
    const toInsert = Array.from(new Set(userIds)).filter((uid) => uid && !existingSet.has(uid));
    if (toInsert.length === 0) return;
    const nowIso = new Date().toISOString();
    await supabase.from('APEX_Task_Share').insert(
      toInsert.map((user_id) => ({
        task_id: taskId,
        user_id,
        create_by_id: creatorId,
        is_read_only: true,
        message: 'CC',
        created_at: nowIso,
      }))
    );
  },

  async saveTaskCcMembers(taskId: string, ccUserIds: string[], creatorId: string): Promise<void> {
    if (!taskId) return;
    const supabase = getSupabase();
    // Preserve non-CC shares; replace only CC rows (message='CC' & is_read_only=true)
    await supabase
      .from('APEX_Task_Share')
      .delete()
      .eq('task_id', taskId)
      .eq('is_read_only', true)
      .eq('message', 'CC');
    const unique = Array.from(new Set(ccUserIds.filter(Boolean)));
    if (unique.length === 0) return;
    const { data: existing } = await supabase
      .from('APEX_Task_Share')
      .select('user_id')
      .eq('task_id', taskId);
    const existingSet = new Set((existing || []).map((r: any) => r.user_id));
    const toInsert = unique.filter((uid) => !existingSet.has(uid));
    if (toInsert.length === 0) return;
    const nowIso = new Date().toISOString();
    await supabase.from('APEX_Task_Share').insert(
      toInsert.map((user_id) => ({
        task_id: taskId,
        user_id,
        create_by_id: creatorId,
        is_read_only: true,
        message: 'CC',
        created_at: nowIso,
      }))
    );
  },

  async fetchTasksByRdRequest(rdRequestId: string): Promise<TaskItem[]> {
    if (!rdRequestId) return [];
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task')
      .select('*')
      .eq('rd_request_id', rdRequestId)
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    return mapTaskRows(data as SupabaseTaskRow[]);
  },

  async fetchTaskShares(userId: string): Promise<{ taskId: string; isReadOnly: boolean }[]> {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('APEX_Task_Share')
      .select('task_id, is_read_only')
      .eq('user_id', userId);
    return (data || []).map((r: any) => ({
      taskId: r.task_id,
      isReadOnly: Boolean(r.is_read_only),
    }));
  },

  async saveTaskShares(
    taskId: string,
    userIds: string[],
    creatorId: string,
    isReadOnly = false,
    message = ''
  ): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Task_Share').delete().eq('task_id', taskId);
    if (userIds.length > 0) {
      await supabase.from('APEX_Task_Share').insert(
        userIds.map((user_id) => ({
          task_id: taskId,
          user_id,
          create_by_id: creatorId,
          is_read_only: isReadOnly,
          message,
          created_at: new Date().toISOString(),
        }))
      );
    }
  },

  async updateTaskOnlyCheck(taskId: string, checkOnly: boolean): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Task')
      .update({ check_only: checkOnly, update_at: new Date().toISOString() })
      .eq('id', taskId);
  },
};
