import { getSupabase } from './supabase';

export interface LeaveSpanItem {
  id?: string;
  leaveId?: string;
  startAt: string;
  endAt: string;
}

export interface LeaveItem {
  id: string;
  userId: string;
  approverId?: string;
  ccIds: string[];
  type: string; // lowercase: annual | sick | unpaid | public | personal | parental | compassionate
  reason: string;
  status: 'draft' | 'pending' | 'approved' | 'rejected';
  reply: string;
  createdAt: string;
  updatedAt?: string;
  spans: LeaveSpanItem[];
}

export const leaveService = {
  async fetchLeavesForUser(userId: string): Promise<LeaveItem[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Leave')
      .select('id, user_id, approver_id, cc_id, kind, reason, status, reply, created_at, updated_at')
      .or(`user_id.eq.${userId},approver_id.eq.${userId},cc_id.ilike.*${userId}*`)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return this.attachSpans(data || []);
  },

  async fetchCoverageLeaves(): Promise<LeaveItem[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Leave')
      .select('id, user_id, approver_id, cc_id, kind, reason, status, reply, created_at, updated_at')
      .in('status', ['pending', 'approved'])
      .order('created_at', { ascending: false });

    if (error) throw error;
    return this.attachSpans(data || []);
  },

  async fetchAllLeaves(): Promise<LeaveItem[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Leave')
      .select('id, user_id, approver_id, cc_id, kind, reason, status, reply, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return this.attachSpans(data || []);
  },

  async attachSpans(rows: any[]): Promise<LeaveItem[]> {
    const supabase = getSupabase();
    const leaveIds = rows.map((l) => l.id);
    const spanMap = new Map<string, LeaveSpanItem[]>();

    for (let i = 0; i < leaveIds.length; i += 40) {
      const chunk = leaveIds.slice(i, i + 40);
      const { data: spans } = await supabase
        .from('APEX_Leave_Span')
        .select('id, leave_id, start_at, end_at')
        .in('leave_id', chunk)
        .order('start_at', { ascending: true });

      (spans || []).forEach((s: any) => {
        const list = spanMap.get(s.leave_id) || [];
        list.push({ id: s.id, leaveId: s.leave_id, startAt: s.start_at, endAt: s.end_at });
        spanMap.set(s.leave_id, list);
      });
    }

    return rows.map((row) => {
      const status = (row.status || 'pending').toLowerCase() as LeaveItem['status'];
      return {
        id: row.id,
        userId: row.user_id,
        approverId: row.approver_id || undefined,
        ccIds: (row.cc_id || '')
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean),
        type: (row.kind || 'annual').toLowerCase(),
        reason: row.reason || '',
        status,
        reply: status === 'rejected' ? row.reply || '' : '',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        spans: spanMap.get(row.id) || [],
      };
    });
  },

  async createLeave(payload: {
    userId: string;
    approverId?: string;
    ccIds?: string[];
    type: string;
    reason: string;
    status?: 'draft' | 'pending';
    spans: { startAt: string; endAt: string }[];
  }): Promise<string> {
    const supabase = getSupabase();
    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from('APEX_Leave')
      .insert([
        {
          user_id: payload.userId,
          approver_id: payload.approverId || null,
          cc_id: payload.ccIds && payload.ccIds.length > 0 ? payload.ccIds.join(',') : null,
          kind: payload.type.toLowerCase(),
          reason: payload.reason,
          status: payload.status || 'pending',
          created_at: now,
          updated_at: now,
        },
      ])
      .select('id')
      .single();

    if (error) throw error;

    if (payload.spans.length > 0) {
      await supabase.from('APEX_Leave_Span').insert(
        payload.spans.map((s) => ({
          leave_id: data.id,
          start_at: s.startAt,
          end_at: s.endAt,
        }))
      );
    }

    return data.id;
  },

  async updateLeave(
    leaveId: string,
    payload: {
      approverId?: string;
      ccIds?: string[];
      type?: string;
      reason?: string;
      status?: 'draft' | 'pending' | 'approved' | 'rejected';
      reply?: string;
      spans?: { startAt: string; endAt: string }[];
    }
  ): Promise<void> {
    const supabase = getSupabase();
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (payload.approverId !== undefined) patch.approver_id = payload.approverId || null;
    if (payload.ccIds !== undefined) patch.cc_id = payload.ccIds.length > 0 ? payload.ccIds.join(',') : null;
    if (payload.type !== undefined) patch.kind = payload.type.toLowerCase();
    if (payload.reason !== undefined) patch.reason = payload.reason;
    if (payload.status !== undefined) patch.status = payload.status;
    if (payload.reply !== undefined) patch.reply = payload.reply;

    const { error } = await supabase.from('APEX_Leave').update(patch).eq('id', leaveId);
    if (error) throw error;

    if (payload.spans) {
      await supabase.from('APEX_Leave_Span').delete().eq('leave_id', leaveId);
      if (payload.spans.length > 0) {
        await supabase.from('APEX_Leave_Span').insert(
          payload.spans.map((s) => ({
            leave_id: leaveId,
            start_at: s.startAt,
            end_at: s.endAt,
          }))
        );
      }
    }
  },

  async updateLeaveStatus(
    leaveId: string,
    status: 'draft' | 'pending' | 'approved' | 'rejected',
    reply?: string
  ): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Leave')
      .update({
        status,
        reply: reply ?? '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', leaveId);

    if (error) throw error;
  },

  async deleteLeave(leaveId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Leave_Span').delete().eq('leave_id', leaveId);
    const { error } = await supabase.from('APEX_Leave').delete().eq('id', leaveId);
    if (error) throw error;
  },
};
