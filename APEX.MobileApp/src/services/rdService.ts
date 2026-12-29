import { getSupabase } from './supabase';
import { storageService, BUCKETS } from './storageService';

export type RdCategory = 'new' | 'fix' | 'update' | 'research' | 'tool';
export type RdPriority = 'low' | 'medium' | 'high' | 'urgent';
export type RdStatus = 'new' | 'triage' | 'in_progress' | 'review' | 'done' | 'rejected';
export type RdMemberRole = 'manager' | 'handler' | 'viewer';

export interface RdRequest {
  id: string;
  code: string;
  title: string;
  description: string;
  category: RdCategory;
  priority: RdPriority;
  status: RdStatus;
  targetApp: string;
  createdById: string;
  assignedToId?: string;
  assigneeIds: string[];
  assignmentLocked: boolean;
  chatRoomId?: string;
  dueDate?: string;
  layout?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RdFile {
  id: string;
  requestId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  uploadedById?: string;
  source: 'initial' | 'chat';
  commentId?: string;
  createdAt: string;
}

export interface RdComment {
  id: string;
  requestId: string;
  userId?: string;
  body: string;
  createdAt: string;
}

export type RdOptionKind = 'target_app' | 'category' | 'priority';

export interface RdOption {
  id: string;
  kind: RdOptionKind;
  value: string;
  label: string;
  color?: string;
  sortOrder: number;
}

export interface RdMember {
  userId: string;
  role: RdMemberRole;
  addedById?: string;
  createdAt: string;
}

export const RD_CATEGORIES: { value: RdCategory; label: string; color: string }[] = [
  { value: 'new', label: 'New', color: '#2563EB' },
  { value: 'fix', label: 'Fix', color: '#DC2626' },
  { value: 'update', label: 'Update', color: '#7C3AED' },
  { value: 'research', label: 'Research', color: '#0891B2' },
  { value: 'tool', label: 'Tool', color: '#059669' },
];

export const RD_PRIORITIES: { value: RdPriority; label: string; color: string }[] = [
  { value: 'low', label: 'Low', color: '#64748B' },
  { value: 'medium', label: 'Medium', color: '#2563EB' },
  { value: 'high', label: 'High', color: '#D97706' },
  { value: 'urgent', label: 'Urgent', color: '#ED1C24' },
];

export const RD_STATUSES: { value: RdStatus; label: string; color: string }[] = [
  { value: 'new', label: 'New', color: '#2563EB' },
  { value: 'triage', label: 'Triage', color: '#7C3AED' },
  { value: 'in_progress', label: 'In Progress', color: '#D97706' },
  { value: 'review', label: 'Review / QA', color: '#0891B2' },
  { value: 'done', label: 'Done', color: '#16A34A' },
  { value: 'rejected', label: 'Rejected', color: '#64748B' },
];

export const RD_TARGET_APPS = ['APEX App', 'APEX Web', 'APEX Mobile', 'Revit Add-in', 'AutoCAD / Tool', 'Other'];

const mapRequest = (r: any): RdRequest => {
  const rawIds = Array.isArray(r.assignee_ids) ? r.assignee_ids.filter(Boolean) : [];
  const assigneeIds = rawIds.length > 0 ? rawIds : r.assigned_to_id ? [r.assigned_to_id] : [];
  return {
    id: r.id,
    code: r.code || 'RD-000',
    title: r.title || '',
    description: r.description || '',
    category: (r.category || 'new') as RdCategory,
    priority: (r.priority || 'medium') as RdPriority,
    status: (r.status || 'new') as RdStatus,
    targetApp: r.target_app || 'APEX App',
    createdById: r.created_by_id || '',
    assignedToId: assigneeIds[0] || undefined,
    assigneeIds,
    assignmentLocked: Boolean(r.assignment_locked),
    chatRoomId: r.chat_room_id || undefined,
    dueDate: r.due_date || undefined,
    layout: r.layout || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at || r.created_at,
  };
};

export const rdService = {
  async fetchRequests(): Promise<RdRequest[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_RD_Request')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || [])
      .filter((r: any) => (r.layout || '').toLowerCase() !== 'delete')
      .map(mapRequest);
  },

  async fetchFiles(): Promise<RdFile[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_RD_File')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data || []).map((f: any) => ({
      id: f.id,
      requestId: f.request_id,
      fileName: f.file_name,
      fileUrl: f.file_url,
      fileType: f.file_type || '',
      fileSize: Number(f.file_size || 0),
      uploadedById: f.uploaded_by_id || undefined,
      source: (f.source === 'chat' ? 'chat' : 'initial') as 'initial' | 'chat',
      commentId: f.comment_id || undefined,
      createdAt: f.created_at,
    }));
  },

  async fetchComments(requestId?: string): Promise<RdComment[]> {
    const supabase = getSupabase();
    let q = supabase.from('APEX_RD_Comment').select('*').order('created_at', { ascending: true });
    if (requestId) q = q.eq('request_id', requestId);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map((c: any) => ({
      id: c.id,
      requestId: c.request_id,
      userId: c.user_id || undefined,
      body: c.body || '',
      createdAt: c.created_at,
    }));
  },

  async fetchMembers(): Promise<RdMember[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_RD_Member')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data || []).map((m: any) => ({
      userId: m.user_id,
      role: (m.role || 'handler') as RdMemberRole,
      addedById: m.added_by_id || undefined,
      createdAt: m.created_at,
    }));
  },

  async createRequest(input: {
    title: string;
    description: string;
    category: RdCategory;
    priority: RdPriority;
    targetApp: string;
    createdById: string;
    assignedToId?: string;
    dueDate?: string;
    existingCount: number;
  }): Promise<RdRequest> {
    const supabase = getSupabase();
    const code = `RD-${String(input.existingCount + 1).padStart(3, '0')}`;
    const { data, error } = await supabase
      .from('APEX_RD_Request')
      .insert([
        {
          code,
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category,
          priority: input.priority,
          status: 'new',
          target_app: input.targetApp,
          created_by_id: input.createdById || null,
          assigned_to_id: input.assignedToId || null,
          due_date: input.dueDate || null,
        },
      ])
      .select('*')
      .single();
    if (error) throw error;
    return mapRequest(data);
  },

  async updateRequest(
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      category: RdCategory;
      priority: RdPriority;
      status: RdStatus;
      targetApp: string;
      assignedToId: string | null;
      assigneeIds: string[];
      assignmentLocked: boolean;
      chatRoomId: string | null;
      dueDate: string | null;
      layout: string;
    }>
  ): Promise<void> {
    const supabase = getSupabase();
    const payload: Record<string, any> = { updated_at: new Date().toISOString() };
    if (patch.title !== undefined) payload.title = patch.title;
    if (patch.description !== undefined) payload.description = patch.description;
    if (patch.category !== undefined) payload.category = patch.category;
    if (patch.priority !== undefined) payload.priority = patch.priority;
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.targetApp !== undefined) payload.target_app = patch.targetApp;
    if (patch.assigneeIds !== undefined) {
      payload.assignee_ids = patch.assigneeIds;
      payload.assigned_to_id = patch.assigneeIds[0] || null;
    } else if (patch.assignedToId !== undefined) {
      payload.assigned_to_id = patch.assignedToId;
      payload.assignee_ids = patch.assignedToId ? [patch.assignedToId] : [];
    }
    if (patch.assignmentLocked !== undefined) payload.assignment_locked = patch.assignmentLocked;
    if (patch.chatRoomId !== undefined) payload.chat_room_id = patch.chatRoomId;
    if (patch.dueDate !== undefined) payload.due_date = patch.dueDate;
    if (patch.layout !== undefined) payload.layout = patch.layout;

    const { error } = await supabase.from('APEX_RD_Request').update(payload).eq('id', id);
    if (error) throw error;
  },

  async deleteRequest(id: string): Promise<void> {
    await this.updateRequest(id, { layout: 'delete' });
  },

  async uploadFile(
    requestId: string,
    file: File,
    uploadedById?: string,
    source: 'initial' | 'chat' = 'initial',
    commentId?: string
  ): Promise<RdFile> {
    const safeName = file.name.replace(/[<>:"/\\|?*]/g, '_');
    const storagePath = `rd/${requestId}/${Date.now()}_${safeName}`;
    const url = await storageService.uploadFile(BUCKETS.TASK_FILE, storagePath, file);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_RD_File')
      .insert([
        {
          request_id: requestId,
          file_name: file.name,
          file_url: url,
          file_type: file.type || '',
          file_size: file.size || 0,
          uploaded_by_id: uploadedById || null,
          source,
          comment_id: commentId || null,
        },
      ])
      .select('*')
      .single();
    if (error) throw error;
    return {
      id: data.id,
      requestId: data.request_id,
      fileName: data.file_name,
      fileUrl: data.file_url,
      fileType: data.file_type || '',
      fileSize: Number(data.file_size || 0),
      uploadedById: data.uploaded_by_id || undefined,
      source: (data.source === 'chat' ? 'chat' : 'initial') as 'initial' | 'chat',
      commentId: data.comment_id || undefined,
      createdAt: data.created_at,
    };
  },

  async deleteFile(id: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_RD_File').delete().eq('id', id);
    if (error) throw error;
  },

  async addComment(requestId: string, userId: string, body: string): Promise<RdComment> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_RD_Comment')
      .insert([{ request_id: requestId, user_id: userId, body: body.trim() }])
      .select('*')
      .single();
    if (error) throw error;
    return {
      id: data.id,
      requestId: data.request_id,
      userId: data.user_id || undefined,
      body: data.body,
      createdAt: data.created_at,
    };
  },

  async upsertMember(userId: string, role: RdMemberRole, addedById?: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_RD_Member')
      .upsert([{ user_id: userId, role, added_by_id: addedById || null }], { onConflict: 'user_id' });
    if (error) throw error;
  },

  async removeMember(userId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_RD_Member').delete().eq('user_id', userId);
    if (error) throw error;
  },

  async fetchOptions(): Promise<RdOption[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_RD_Option')
      .select('id, kind, value, label, color, sort_order')
      .order('sort_order', { ascending: true })
      .order('label', { ascending: true });
    if (error) throw error;
    return (data || []).map((o: any) => ({
      id: o.id,
      kind: o.kind as RdOptionKind,
      value: o.value,
      label: o.label,
      color: o.color || undefined,
      sortOrder: o.sort_order ?? 0,
    }));
  },

  async upsertOption(opt: Partial<RdOption> & { kind: RdOptionKind; value: string; label: string }): Promise<RdOption> {
    const supabase = getSupabase();
    const payload = {
      id: opt.id || crypto.randomUUID(),
      kind: opt.kind,
      value: opt.value.trim(),
      label: opt.label.trim(),
      color: opt.color || null,
      sort_order: opt.sortOrder ?? 0,
    };
    const { data, error } = await supabase
      .from('APEX_RD_Option')
      .upsert([payload], { onConflict: 'id' })
      .select('id, kind, value, label, color, sort_order')
      .single();
    if (error) throw error;
    return {
      id: data.id,
      kind: data.kind as RdOptionKind,
      value: data.value,
      label: data.label,
      color: data.color || undefined,
      sortOrder: data.sort_order ?? 0,
    };
  },

  async deleteOption(id: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_RD_Option').delete().eq('id', id);
    if (error) throw error;
  },
};
