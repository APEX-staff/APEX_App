import { getSupabase } from './supabase';
import { NotificationItem } from '@/types';

export const notifyService = {
  async fetchNotifications(userId: string): Promise<NotificationItem[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Notify')
      .select('id, created_at, update_at, send_to_id, create_by_id, kind, title, body, is_read, task_id, room_id, line_id, borrow_id')
      .eq('send_to_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      console.error('Error fetching notifications:', error);
      throw error;
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      title: row.title || 'APEX Notification',
      body: row.body || '',
      createdAt: row.created_at,
      updateAt: row.update_at,
      isRead: Boolean(row.is_read),
      kind: row.kind || 'task',
      taskId: row.task_id || undefined,
      roomId: row.room_id || undefined,
      lineId: row.line_id || undefined,
      borrowId: row.borrow_id || undefined,
      sendToId: row.send_to_id,
      createById: row.create_by_id || undefined,
    }));
  },

  async insertNotify(payload: {
    send_to_id: string;
    create_by_id?: string;
    kind: string;
    title: string;
    body: string;
    task_id?: string;
    room_id?: string;
    line_id?: string;
    borrow_id?: string;
  }): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_Notify').insert([
      {
        ...payload,
        is_read: false,
        created_at: new Date().toISOString(),
      },
    ]);
    if (error) console.error('Error inserting notification:', error);
  },

  async markAsRead(id: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Notify')
      .update({ is_read: true })
      .eq('id', id);

    if (error) throw error;
  },

  async markAllAsRead(userId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Notify')
      .update({ is_read: true })
      .eq('send_to_id', userId)
      .eq('is_read', false);

    if (error) throw error;
  },

  async markContextRead(
    userId: string,
    opts: { roomId?: string; taskId?: string; borrowId?: string; kind?: string; kinds?: string[] }
  ): Promise<void> {
    if (!userId) return;
    const supabase = getSupabase();
    let q = supabase
      .from('APEX_Notify')
      .update({ is_read: true })
      .eq('send_to_id', userId)
      .eq('is_read', false);

    if (opts.roomId) {
      q = q.eq('room_id', opts.roomId);
    } else if (opts.borrowId) {
      q = q.eq('borrow_id', opts.borrowId);
    } else if (opts.taskId) {
      q = q.eq('task_id', opts.taskId);
      if (opts.kinds && opts.kinds.length > 0) {
        q = q.in('kind', opts.kinds);
      }
    } else if (opts.kind) {
      q = q.eq('kind', opts.kind);
    } else if (opts.kinds && opts.kinds.length > 0) {
      q = q.in('kind', opts.kinds);
    } else {
      return;
    }

    await q;
  },
};
