import { getSupabase } from './supabase';

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  kind: string;
  body: string;
  isPinned: boolean;
  likedBy?: string[];
  replyToId?: string | null;
  editedAt?: string | null;
  createdAt: string;
}

export interface ChatRoom {
  id: string;
  kind: 'direct' | 'group' | 'task';
  title: string;
  isGroup: boolean;
  taskId?: string | null;
  image?: string | null;
  lastPreview: string;
  lastAt: string;
  createById?: string;
  memberIds: string[];
  adminIds: string[];
  pinned: boolean;
  lastReadAt?: string | null;
}

export interface RoomFileItem {
  id: string;
  lineId: string;
  roomId: string;
  fileName: string;
  mime: string;
  bytes: number;
  storagePath: string;
  publicUrl: string;
  fileKind: 'image' | 'video' | 'audio' | 'file';
  createdAt: string;
}

export const messageService = {
  async fetchRooms(userId: string): Promise<ChatRoom[]> {
    const supabase = getSupabase();
    const { data: memberRows, error: memberErr } = await supabase
      .from('APEX_Message_Member')
      .select('room_id, user_id, is_admin, pinned, last_read_at')
      .eq('user_id', userId);

    if (memberErr || !memberRows || memberRows.length === 0) {
      return [];
    }

    const myMemberMap = new Map<string, { is_admin: boolean; pinned: boolean; last_read_at: string | null }>();
    memberRows.forEach((r: any) => {
      myMemberMap.set(r.room_id, {
        is_admin: Boolean(r.is_admin),
        pinned: Boolean(r.pinned),
        last_read_at: r.last_read_at || null,
      });
    });

    const roomIds = Array.from(myMemberMap.keys());
    const { data: rooms, error: roomErr } = await supabase
      .from('APEX_Message_Room')
      .select('id, kind, title, last_preview, last_at, create_by_id, created_at, update_at, image, task_id')
      .in('id', roomIds)
      .order('last_at', { ascending: false, nullsFirst: false });

    if (roomErr) throw roomErr;

    const { data: allMembers } = await supabase
      .from('APEX_Message_Member')
      .select('room_id, user_id, is_admin')
      .in('room_id', roomIds);

    const memberMap = new Map<string, string[]>();
    const adminMap = new Map<string, string[]>();
    (allMembers || []).forEach((m: { room_id: string; user_id: string; is_admin: boolean }) => {
      const list = memberMap.get(m.room_id) || [];
      list.push(m.user_id);
      memberMap.set(m.room_id, list);

      if (m.is_admin) {
        const admins = adminMap.get(m.room_id) || [];
        admins.push(m.user_id);
        adminMap.set(m.room_id, admins);
      }
    });

    // For task chat rooms where this user was explicitly added by someone else as an external member
    // (not assigned_to, assigned_by, task creator, or room creator), expose the task chat as a Group Chat in Message tab.
    const taskRoomIds = (rooms || [])
      .filter((r: any) => r.kind === 'task' || Boolean(r.task_id))
      .map((r: any) => r.task_id)
      .filter(Boolean);

    const taskInfoMap = new Map<string, { owners: Set<string>; isDeleted: boolean }>();
    if (taskRoomIds.length > 0) {
      try {
        const { data: taskRows } = await supabase
          .from('APEX_Task')
          .select('id, assigned_to_id, assigned_by_id, create_by_id, layout')
          .in('id', taskRoomIds);
        (taskRows || []).forEach((t: any) => {
          const owners = new Set<string>(
            [t.assigned_to_id, t.assigned_by_id, t.create_by_id].filter(Boolean)
          );
          taskInfoMap.set(t.id, {
            owners,
            isDeleted: (t.layout || '').toLowerCase() === 'delete',
          });
        });
      } catch {
        // ignore lookup failure
      }
    }

    return (rooms || [])
      .filter((r: any) => {
        const titleStr = String(r.title || '');
        // Hide R&D chat rooms from Message tab Groups list (they open inside the R&D tab)
        if (titleStr.startsWith('[R&D]')) return false;
        const isTaskRoom = r.kind === 'task' || Boolean(r.task_id);
        if (!isTaskRoom) return true;
        if (!r.task_id) return false;
        // Hide if user created this task room themselves
        if (r.create_by_id === userId) return false;
        const info = taskInfoMap.get(r.task_id);
        if (!info || info.isDeleted) return false;
        // Only show in Message tab if user is NOT a core participant of the task
        return !info.owners.has(userId);
      })
      .map((r: any) => {
        const isTaskRoom = r.kind === 'task' || Boolean(r.task_id);
        const myMeta = myMemberMap.get(r.id);
        return {
          id: r.id,
          kind: (isTaskRoom ? 'group' : r.kind || 'direct') as 'direct' | 'group' | 'task',
          title: isTaskRoom ? `[Task] ${r.title || 'Task Chat'}` : (r.title || 'Chat Room'),
          isGroup: isTaskRoom || r.kind === 'group',
          taskId: r.task_id || null,
          image: r.image || null,
          lastPreview: r.last_preview || '',
          lastAt: r.last_at || r.update_at || r.created_at || '',
          createById: r.create_by_id,
          memberIds: memberMap.get(r.id) || [],
          adminIds: adminMap.get(r.id) || [],
          pinned: Boolean(myMeta?.pinned),
          lastReadAt: myMeta?.last_read_at || null,
        };
      });
  },

  async fetchMessages(roomId: string, limit = 150): Promise<ChatMessage[]> {
    const supabase = getSupabase();
    let { data, error } = await supabase
      .from('APEX_Message_Line')
      .select('id, room_id, user_id, kind, body, created_at, is_pinned, reply_to_id, edited_at, liked_by')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error && /liked_by/i.test(error.message || '')) {
      const retry = await supabase
        .from('APEX_Message_Line')
        .select('id, room_id, user_id, kind, body, created_at, is_pinned, reply_to_id, edited_at')
        .eq('room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(limit);
      data = retry.data as any;
      error = retry.error;
    }

    if (error) throw error;

    return (data || [])
      .slice()
      .reverse()
      .map((row: any) => ({
      id: row.id,
      roomId: row.room_id,
      senderId: row.user_id,
      senderName: 'User',
      kind: row.kind || 'text',
      body: row.body || '',
      isPinned: Boolean(row.is_pinned),
      likedBy: Array.isArray(row.liked_by) ? row.liked_by : [],
      replyToId: row.reply_to_id || null,
      editedAt: row.edited_at || null,
      createdAt: row.created_at,
    }));
  },

  async toggleLikeLine(lineId: string, currentLikedBy: string[], userId: string): Promise<string[]> {
    const exists = currentLikedBy.includes(userId);
    const next = exists ? currentLikedBy.filter((id) => id !== userId) : [...currentLikedBy, userId];
    try {
      const supabase = getSupabase();
      await supabase
        .from('APEX_Message_Line')
        .update({ liked_by: next })
        .eq('id', lineId);
    } catch {
      // ignore if liked_by column not yet migrated
    }
    return next;
  },

  async sendMessage(
    roomId: string,
    senderId: string,
    body: string,
    kind = 'text',
    replyToId?: string | null,
    previewOverride?: string
  ): Promise<string> {
    const supabase = getSupabase();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('APEX_Message_Line')
      .insert([
        {
          room_id: roomId,
          user_id: senderId,
          kind,
          body,
          reply_to_id: replyToId || null,
          created_at: now,
        },
      ])
      .select('id')
      .single();

    if (error) throw error;

    const preview = (previewOverride || body || `[${kind}]`).slice(0, 120);
    await supabase
      .from('APEX_Message_Room')
      .update({
        last_preview: preview,
        last_at: now,
        update_at: now,
      })
      .eq('id', roomId);

    return data.id;
  },

  async editMessageLine(lineId: string, body: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Message_Line')
      .update({ body, edited_at: new Date().toISOString() })
      .eq('id', lineId);
    if (error) throw error;
  },

  async deleteMessageLine(lineId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Message_File').delete().eq('line_id', lineId);
    const { error } = await supabase.from('APEX_Message_Line').delete().eq('id', lineId);
    if (error) throw error;
  },

  async togglePinLine(lineId: string, isPinned: boolean): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Message_Line').update({ is_pinned: isPinned }).eq('id', lineId);
  },

  async togglePinRoom(roomId: string, userId: string, pinned: boolean): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Message_Member')
      .update({ pinned })
      .eq('room_id', roomId)
      .eq('user_id', userId);
  },

  async markRoomRead(roomId: string, userId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Message_Member')
      .update({ last_read_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('user_id', userId);
  },

  async createGroup(
    title: string,
    creatorId: string,
    memberIds: string[],
    adminIds: string[] = []
  ): Promise<string> {
    const supabase = getSupabase();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('APEX_Message_Room')
      .insert([
        {
          kind: 'group',
          title,
          create_by_id: creatorId,
          created_at: now,
          update_at: now,
        },
      ])
      .select('id')
      .single();

    if (error) throw error;

    const uniqueMembers = Array.from(new Set([creatorId, ...memberIds]));
    const adminSet = new Set([creatorId, ...adminIds]);
    const memberRows = uniqueMembers.map((uId) => ({
      room_id: data.id,
      user_id: uId,
      is_admin: adminSet.has(uId),
      pinned: false,
      created_at: now,
    }));

    await supabase.from('APEX_Message_Member').insert(memberRows);
    return data.id;
  },

  async renameGroup(roomId: string, title: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Message_Room')
      .update({ title, update_at: new Date().toISOString() })
      .eq('id', roomId);
  },

  async updateGroupImage(roomId: string, imageUrl: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_Message_Room')
      .update({ image: imageUrl, update_at: new Date().toISOString() })
      .eq('id', roomId);
  },

  async syncGroupMembers(roomId: string, memberIds: string[], adminIds: string[]): Promise<void> {
    const supabase = getSupabase();
    const { data: existing } = await supabase
      .from('APEX_Message_Member')
      .select('user_id, is_admin')
      .eq('room_id', roomId);

    const existingRows = (existing || []) as { user_id: string; is_admin: boolean }[];
    const existingSet = new Set(existingRows.map((r) => r.user_id));
    const nextSet = new Set(memberIds);
    const adminSet = new Set(adminIds);

    const toRemove = existingRows.filter((r) => !nextSet.has(r.user_id)).map((r) => r.user_id);
    if (toRemove.length > 0) {
      await supabase.from('APEX_Message_Member').delete().eq('room_id', roomId).in('user_id', toRemove);
    }

    const toInsert = memberIds
      .filter((uId) => !existingSet.has(uId))
      .map((uId) => ({
        room_id: roomId,
        user_id: uId,
        is_admin: adminSet.has(uId),
        pinned: false,
        created_at: new Date().toISOString(),
      }));
    if (toInsert.length > 0) {
      await supabase.from('APEX_Message_Member').insert(toInsert);
    }

    for (const row of existingRows) {
      if (!nextSet.has(row.user_id)) continue;
      const shouldBeAdmin = adminSet.has(row.user_id);
      if (!!row.is_admin !== shouldBeAdmin) {
        await supabase
          .from('APEX_Message_Member')
          .update({ is_admin: shouldBeAdmin })
          .eq('room_id', roomId)
          .eq('user_id', row.user_id);
      }
    }
  },

  async findDirectRoom(userA: string, userB: string): Promise<string | null> {
    const supabase = getSupabase();
    const [lo, hi] = userA < userB ? [userA, userB] : [userB, userA];
    const { data } = await supabase
      .from('APEX_Message_Direct')
      .select('room_id')
      .eq('user_lo', lo)
      .eq('user_hi', hi)
      .maybeSingle();
    return data?.room_id || null;
  },

  async getOrCreateDirectRoom(userA: string, userB: string): Promise<string> {
    const existing = await this.findDirectRoom(userA, userB);
    if (existing) return existing;

    const supabase = getSupabase();
    const [lo, hi] = userA < userB ? [userA, userB] : [userB, userA];
    const now = new Date().toISOString();

    const { data: room, error } = await supabase
      .from('APEX_Message_Room')
      .insert([{ kind: 'direct', title: null, create_by_id: userA, created_at: now, update_at: now }])
      .select('id')
      .single();

    if (error) throw error;

    await supabase.from('APEX_Message_Direct').insert([{ user_lo: lo, user_hi: hi, room_id: room.id }]);
    await supabase.from('APEX_Message_Member').insert([
      { room_id: room.id, user_id: userA, is_admin: false, pinned: false, created_at: now },
      ...(userA !== userB
        ? [{ room_id: room.id, user_id: userB, is_admin: false, pinned: false, created_at: now }]
        : []),
    ]);

    return room.id;
  },

  async openOrCreateTaskRoom(
    taskId: string,
    taskTitle: string,
    creatorId: string,
    memberIds: string[]
  ): Promise<string> {
    const supabase = getSupabase();
    const { data: existing } = await supabase
      .from('APEX_Message_Room')
      .select('id')
      .eq('task_id', taskId)
      .maybeSingle();

    if (existing?.id) return existing.id;

    const now = new Date().toISOString();
    const { data: room, error } = await supabase
      .from('APEX_Message_Room')
      .insert([
        {
          kind: 'task',
          title: taskTitle,
          task_id: taskId,
          create_by_id: creatorId,
          created_at: now,
          update_at: now,
        },
      ])
      .select('id')
      .single();

    if (error) throw error;

    const uniqueMembers = Array.from(new Set([creatorId, ...memberIds.filter(Boolean)]));
    await supabase.from('APEX_Message_Member').insert(
      uniqueMembers.map((uId) => ({
        room_id: room.id,
        user_id: uId,
        is_admin: uId === creatorId,
        pinned: false,
        created_at: now,
      }))
    );

    return room.id;
  },

  async openOrCreateRdRoom(
    existingRoomId: string | undefined,
    rdTitle: string,
    creatorId: string,
    memberIds: string[]
  ): Promise<string> {
    const supabase = getSupabase();
    if (existingRoomId) {
      await this.ensureRoomMembers(existingRoomId, [creatorId, ...memberIds]);
      return existingRoomId;
    }

    const now = new Date().toISOString();
    const { data: room, error } = await supabase
      .from('APEX_Message_Room')
      .insert([
        {
          kind: 'group',
          title: `[R&D] ${rdTitle}`,
          create_by_id: creatorId,
          created_at: now,
          update_at: now,
        },
      ])
      .select('id')
      .single();

    if (error) throw error;

    const uniqueMembers = Array.from(new Set([creatorId, ...memberIds.filter(Boolean)]));
    await supabase.from('APEX_Message_Member').insert(
      uniqueMembers.map((uId) => ({
        room_id: room.id,
        user_id: uId,
        is_admin: uId === creatorId,
        pinned: false,
        created_at: now,
      }))
    );

    return room.id;
  },

  async ensureRoomMembers(roomId: string, memberIds: string[]): Promise<void> {
    const cleanIds = Array.from(new Set(memberIds.filter(Boolean)));
    if (!roomId || cleanIds.length === 0) return;
    const supabase = getSupabase();
    const { data: existing } = await supabase
      .from('APEX_Message_Member')
      .select('user_id')
      .eq('room_id', roomId);
    const have = new Set((existing || []).map((r: any) => r.user_id));
    const missing = cleanIds.filter((id) => !have.has(id));
    if (missing.length === 0) return;
    const now = new Date().toISOString();
    await supabase.from('APEX_Message_Member').insert(
      missing.map((uId) => ({
        room_id: roomId,
        user_id: uId,
        is_admin: false,
        pinned: false,
        created_at: now,
      }))
    );
  },

  async fetchRoomFiles(roomId: string): Promise<RoomFileItem[]> {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('APEX_Message_File')
      .select('id, line_id, room_id, file_name, mime, bytes, storage_path, public_url, file_kind, created_at')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false });

    return (data || []).map((f: any) => ({
      id: f.id,
      lineId: f.line_id,
      roomId: f.room_id,
      fileName: f.file_name || 'file',
      mime: f.mime || 'application/octet-stream',
      bytes: f.bytes || 0,
      storagePath: f.storage_path || '',
      publicUrl: f.public_url || '',
      fileKind: (f.file_kind || 'file') as 'image' | 'video' | 'audio' | 'file',
      createdAt: f.created_at,
    }));
  },

  async insertMessageFile(payload: {
    room_id: string;
    line_id: string;
    file_name: string;
    mime: string;
    bytes: number;
    storage_path: string;
    public_url: string;
    file_kind: 'image' | 'video' | 'audio' | 'file';
  }): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_Message_File').insert([
      {
        ...payload,
        created_at: new Date().toISOString(),
      },
    ]);
    if (error) throw error;
  },
};
