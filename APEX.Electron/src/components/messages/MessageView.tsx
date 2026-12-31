import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  UserPlus,
  Phone,
  Paperclip,
  Mic,
  Send,
  X,
  Image as ImageIcon,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Pin,
  Reply,
  Edit2,
  Trash2,
  Forward,
  Download,
  Square,
  Users as UsersIcon,
  FileText,
  Link2,
  Volume2,
  PanelRight,
  Video,
  ThumbsUp,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { messageService, ChatRoom, ChatMessage, RoomFileItem } from '@/services/messageService';
import { notifyService } from '@/services/notifyService';
import { storageService, BUCKETS } from '@/services/storageService';
import { useCallStore } from '@/services/callService';
import { getSupabase } from '@/services/supabase';
import { ApexAvatar, ApexDotsLoader, ApexFileViewerModal, ApexSelect, ApexViewerItem, classifyViewerKind } from '../ui/ApexControls';

const isRoomUnread = (r: ChatRoom) =>
  Boolean(r.lastAt && (!r.lastReadAt || new Date(r.lastAt) > new Date(r.lastReadAt)));

const messageRoomsCache = new Map<string, ChatRoom[]>();
const messageRoomDataCache = new Map<string, { messages: ChatMessage[]; roomFiles: RoomFileItem[] }>();

export function invalidateMessageViewCache(roomId?: string) {
  if (roomId) {
    messageRoomDataCache.delete(roomId);
  } else {
    messageRoomsCache.clear();
    messageRoomDataCache.clear();
  }
}

const formatShortTime = (iso?: string) => {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const mins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return 'now';
    if (mins < 60) return `${mins}m`;
    if (d.toDateString() === new Date().toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
};

export const MessageView: React.FC<{
  compactMode?: boolean;
  embeddedRoomId?: string;
  onRoomFilesChange?: (files: RoomFileItem[]) => void;
}> = ({ compactMode = false, embeddedRoomId, onRoomFilesChange }) => {
  const { users, currentUser, activeMessageRoomId, setActiveMessageRoomId, can, pushToast } = useAppStore();

  const canInteract = can('interact');
  const otherUsers = useMemo(
    () => users.filter((u) => u.id !== currentUser.id && (u.layout || '').toLowerCase() !== 'delete'),
    [users, currentUser.id]
  );

  const [selectedMode, setSelectedMode] = useState<'user' | 'room'>(embeddedRoomId ? 'room' : 'user');
  const [activeUserId, setActiveUserId] = useState<string>(() => otherUsers[0]?.id || '');
  const [activeRoomId, setActiveRoomId] = useState<string | null>(embeddedRoomId || null);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [searchUser, setSearchUser] = useState('');
  const [chatQuery, setChatQuery] = useState('');
  const [isSearchInChatOpen, setIsSearchInChatOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(!compactMode && !embeddedRoomId);
  const [inputText, setInputText] = useState('');
  const [draftFiles, setDraftFiles] = useState<File[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [roomFiles, setRoomFiles] = useState<RoomFileItem[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [deleteTargetMsg, setDeleteTargetMsg] = useState<ChatMessage | null>(null);
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwardTargetIds, setForwardTargetIds] = useState<string[]>([]);
  const [forwardNote, setForwardNote] = useState('');

  // Multi-image Lightbox
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Group modals
  const [isNewGroupOpen, setIsNewGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('Group chat');
  const [groupMemberSearch, setGroupMemberSearch] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);
  const [selectedGroupAdmins, setSelectedGroupAdmins] = useState<string[]>([]);
  const [isEditGroupOpen, setIsEditGroupOpen] = useState(false);
  const [editGroupTitle, setEditGroupTitle] = useState('');
  const [editGroupMembers, setEditGroupMembers] = useState<string[]>([]);
  const [editGroupAdmins, setEditGroupAdmins] = useState<string[]>([]);
  const [editGroupSearch, setEditGroupSearch] = useState('');

  // Info panel accordion
  const [infoSection, setInfoSection] = useState<Record<string, boolean>>({
    photos: false,
    videos: false,
    files: false,
    audio: false,
    voice: false,
    links: false,
    members: true,
  });
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Voice recording
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupAvatarRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRoomViewersRef = useRef<Set<string>>(new Set());

  const isChatVisible = () => {
    if (typeof document !== 'undefined' && document.hidden) return false;
    const el = containerRef.current;
    return Boolean(el && el.offsetParent !== null);
  };

  useEffect(() => {
    if (embeddedRoomId) {
      setSelectedMode('room');
      setActiveRoomId(embeddedRoomId);
    }
  }, [embeddedRoomId]);

  useEffect(() => {
    if (activeMessageRoomId && !embeddedRoomId) {
      setSelectedMode('room');
      setActiveRoomId(activeMessageRoomId);
      if (!rooms.some((r) => r.id === activeMessageRoomId)) {
        reloadRooms().catch(() => {});
      }
      setActiveMessageRoomId(null);
    }
  }, [activeMessageRoomId, setActiveMessageRoomId, embeddedRoomId, rooms]);

  useEffect(() => {
    if (!activeUserId && otherUsers.length > 0) {
      setActiveUserId(otherUsers[0].id);
    }
  }, [otherUsers, activeUserId]);

  const reloadRooms = async () => {
    if (!currentUser?.id) return;
    const list = await messageService.fetchRooms(currentUser.id);
    messageRoomsCache.set(currentUser.id, list);
    setRooms(list);
  };

  useEffect(() => {
    if (!currentUser?.id) return;
    const cachedRooms = messageRoomsCache.get(currentUser.id);
    if (cachedRooms) {
      setRooms(cachedRooms);
      return;
    }
    reloadRooms().catch(() => {});
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const supabase = getSupabase();
    const ch = supabase
      .channel(`msg-rooms-sidebar-${currentUser.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'APEX_Message_Room' }, (payload: any) => {
        const row = payload?.new;
        if (!row?.id) return;
        // Patch ONLY if this room is already in our cached list (0 DB requests!)
        setRooms((prev) => {
          if (!prev.some((r) => r.id === row.id)) return prev;
          const next = prev.map((r) =>
            r.id === row.id
              ? {
                  ...r,
                  title: r.kind === 'task' ? `[Task] ${row.title || 'Task Chat'}` : row.title ?? r.title,
                  image: row.image !== undefined ? row.image : r.image,
                  lastPreview: row.last_preview !== undefined ? row.last_preview || '' : r.lastPreview,
                  lastAt: row.last_at || row.update_at || r.lastAt,
                }
              : r
          );
          messageRoomsCache.set(currentUser.id, next);
          return next;
        });
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'APEX_Message_Member', filter: `user_id=eq.${currentUser.id}` },
        (payload: any) => {
          if (payload.eventType === 'UPDATE' && payload.new?.room_id) {
            setRooms((prev) => {
              const next = prev.map((r) =>
                r.id === payload.new.room_id
                  ? {
                      ...r,
                      pinned: payload.new.pinned !== undefined ? Boolean(payload.new.pinned) : r.pinned,
                      lastReadAt:
                        payload.new.last_read_at !== undefined ? payload.new.last_read_at : r.lastReadAt,
                    }
                  : r
              );
              messageRoomsCache.set(currentUser.id, next);
              return next;
            });
            return;
          }
          // Only reload room list when current user is actually added to / removed from a room
          reloadRooms().catch(() => {});
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [currentUser?.id]);

  const refreshActiveRoomData = async (targetRoomId: string) => {
    const [lines, files] = await Promise.all([
      messageService.fetchMessages(targetRoomId),
      messageService.fetchRoomFiles(targetRoomId),
    ]);
    const mappedLines = lines.map((l) => ({
      ...l,
      senderName: users.find((u) => u.id === l.senderId)?.name || l.senderName,
    }));
    messageRoomDataCache.set(targetRoomId, { messages: mappedLines, roomFiles: files });
    setMessages(mappedLines);
    setRoomFiles(files);
    onRoomFilesChange?.(files);
  };

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;

    (async () => {
      try {
        let targetRoomId: string | null = null;
        if (selectedMode === 'room' && activeRoomId) {
          targetRoomId = activeRoomId;
        } else if (selectedMode === 'user' && activeUserId) {
          const localDirect = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(activeUserId));
          targetRoomId = localDirect ? localDirect.id : await messageService.findDirectRoom(currentUser.id, activeUserId);
          if (!cancelled) setActiveRoomId(targetRoomId);
        }

        if (!targetRoomId) {
          if (!cancelled) {
            setMessages([]);
            setRoomFiles([]);
            setLoadingChat(false);
          }
          return;
        }

        const cached = messageRoomDataCache.get(targetRoomId);
        if (cached) {
          if (!cancelled) {
            setMessages(cached.messages);
            setRoomFiles(cached.roomFiles);
            onRoomFilesChange?.(cached.roomFiles);
            setLoadingChat(false);
          }
          messageService.markRoomRead(targetRoomId, currentUser.id).catch(() => {});
          useAppStore.getState().markNotificationsReadByContext({ roomId: targetRoomId }, true).catch(() => {});
          return;
        }

        setLoadingChat(true);
        const [lines, files] = await Promise.all([
          messageService.fetchMessages(targetRoomId),
          messageService.fetchRoomFiles(targetRoomId),
        ]);
        if (cancelled) return;

        const mappedLines = lines.map((l) => ({
          ...l,
          senderName: users.find((u) => u.id === l.senderId)?.name || l.senderName,
        }));
        messageRoomDataCache.set(targetRoomId, { messages: mappedLines, roomFiles: files });
        setMessages(mappedLines);
        setRoomFiles(files);
        onRoomFilesChange?.(files);
        await messageService.markRoomRead(targetRoomId, currentUser.id);
        useAppStore.getState().markNotificationsReadByContext({ roomId: targetRoomId }, true).catch(() => {});
        reloadRooms().catch(() => {});
      } catch (err) {
        console.error('Failed to load chat:', err);
      } finally {
        if (!cancelled) setLoadingChat(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedMode, activeUserId, selectedMode === 'room' ? activeRoomId : null, currentUser?.id, users]);

  // Realtime Presence: track who is ACTIVELY viewing this chat room so we don't spam notify when focused
  useEffect(() => {
    if (!activeRoomId || !currentUser?.id) {
      activeRoomViewersRef.current = new Set();
      return;
    }
    const supabase = getSupabase();
    const presenceCh = supabase.channel(`presence-room-${activeRoomId}`, {
      config: { presence: { key: currentUser.id } },
    });

    let isTracked = false;
    const syncPresenceState = () => {
      const state = presenceCh.presenceState();
      const viewers = new Set<string>();
      Object.keys(state).forEach((k) => {
        if (state[k] && state[k].length > 0) viewers.add(k);
      });
      activeRoomViewersRef.current = viewers;
    };

    const updateMyPresence = () => {
      const visible = isChatVisible();
      if (visible && !isTracked) {
        isTracked = true;
        presenceCh.track({ user_id: currentUser.id, at: Date.now() }).catch(() => {});
      } else if (!visible && isTracked) {
        isTracked = false;
        presenceCh.untrack().catch(() => {});
      }
    };

    presenceCh
      .on('presence', { event: 'sync' }, syncPresenceState)
      .on('presence', { event: 'join' }, syncPresenceState)
      .on('presence', { event: 'leave' }, syncPresenceState)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          updateMyPresence();
        }
      });

    const visTimer = window.setInterval(updateMyPresence, 2000);
    document.addEventListener('visibilitychange', updateMyPresence);
    window.addEventListener('focus', updateMyPresence);
    window.addEventListener('blur', updateMyPresence);

    return () => {
      window.clearInterval(visTimer);
      document.removeEventListener('visibilitychange', updateMyPresence);
      window.removeEventListener('focus', updateMyPresence);
      window.removeEventListener('blur', updateMyPresence);
      activeRoomViewersRef.current = new Set();
      supabase.removeChannel(presenceCh);
    };
  }, [activeRoomId, currentUser?.id]);

  useEffect(() => {
    if (!activeRoomId) return;
    const supabase = getSupabase();
    const channel = supabase
      .channel(`msg-room-${activeRoomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'APEX_Message_Line', filter: `room_id=eq.${activeRoomId}` },
        async (payload: any) => {
          if (payload.eventType === 'DELETE' && payload.old?.id) {
            setMessages((prev) => {
              const next = prev.filter((m) => m.id !== payload.old.id);
              const existing = messageRoomDataCache.get(activeRoomId);
              if (existing) messageRoomDataCache.set(activeRoomId, { ...existing, messages: next });
              return next;
            });
            return;
          }
          const row = payload.new;
          if (!row?.id) return;
          if (payload.eventType === 'UPDATE') {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === row.id
                  ? {
                      ...m,
                      body: row.body ?? m.body,
                      isPinned: row.is_pinned !== undefined ? Boolean(row.is_pinned) : m.isPinned,
                      likedBy: Array.isArray(row.liked_by) ? row.liked_by : m.likedBy,
                      editedAt: row.edited_at !== undefined ? row.edited_at : m.editedAt,
                    }
                  : m
              );
              const existing = messageRoomDataCache.get(activeRoomId);
              if (existing) messageRoomDataCache.set(activeRoomId, { ...existing, messages: next });
              return next;
            });
            return;
          }
          // INSERT: append single message directly from payload.new (0 DB requests!)
          const mapped: ChatMessage = {
            id: row.id,
            roomId: row.room_id,
            senderId: row.user_id,
            senderName: users.find((u) => u.id === row.user_id)?.name || 'User',
            kind: row.kind || 'text',
            body: row.body || '',
            isPinned: Boolean(row.is_pinned),
            likedBy: Array.isArray(row.liked_by) ? row.liked_by : [],
            replyToId: row.reply_to_id || null,
            editedAt: row.edited_at || null,
            createdAt: row.created_at,
          };
          setMessages((prev) => {
            if (prev.some((m) => m.id === mapped.id)) return prev;
            const next = [...prev, mapped];
            const existing = messageRoomDataCache.get(activeRoomId);
            messageRoomDataCache.set(activeRoomId, {
              messages: next,
              roomFiles: existing?.roomFiles || [],
            });
            return next;
          });
          // Only mark read when this exact chat room is actually visible to the user
          if (currentUser?.id && isChatVisible()) {
            messageService.markRoomRead(activeRoomId, currentUser.id).catch(() => {});
            useAppStore.getState().markNotificationsReadByContext({ roomId: activeRoomId }, true).catch(() => {});
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'APEX_Message_File', filter: `room_id=eq.${activeRoomId}` },
        async (payload: any) => {
          if (payload.eventType === 'DELETE' && payload.old?.id) {
            setRoomFiles((prev) => {
              const next = prev.filter((f) => f.id !== payload.old.id);
              const existing = messageRoomDataCache.get(activeRoomId);
              if (existing) messageRoomDataCache.set(activeRoomId, { ...existing, roomFiles: next });
              onRoomFilesChange?.(next);
              return next;
            });
            return;
          }
          const f = payload.new;
          if (!f?.id) return;
          const mappedFile: RoomFileItem = {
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
          };
          setRoomFiles((prev) => {
            if (prev.some((x) => x.id === mappedFile.id)) return prev;
            const next = [mappedFile, ...prev];
            const existing = messageRoomDataCache.get(activeRoomId);
            messageRoomDataCache.set(activeRoomId, {
              messages: existing?.messages || [],
              roomFiles: next,
            });
            onRoomFilesChange?.(next);
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeRoomId, currentUser?.id, users]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const activePeer = selectedMode === 'user' ? users.find((u) => u.id === activeUserId) : undefined;
  const headerTitle =
    selectedMode === 'room'
      ? activeRoom?.title || 'Group Chat'
      : activePeer?.name || 'Select a conversation';
  const headerSubtitle =
    selectedMode === 'room'
      ? `${activeRoom?.memberIds.length || 0} members`
      : activePeer?.team || activePeer?.email || '';

  const ensureRoomId = async (): Promise<string | null> => {
    if (activeRoomId) return activeRoomId;
    if (selectedMode === 'user' && activeUserId) {
      const id = await messageService.getOrCreateDirectRoom(currentUser.id, activeUserId);
      setActiveRoomId(id);
      await reloadRooms();
      return id;
    }
    return null;
  };

  const handleTogglePinRoom = async (roomId: string, currentlyPinned: boolean) => {
    if (!currentlyPinned) {
      const pinnedRooms = rooms.filter((r) => r.pinned);
      if (pinnedRooms.length >= 10 && pinnedRooms[pinnedRooms.length - 1]) {
        await messageService.togglePinRoom(pinnedRooms[pinnedRooms.length - 1].id, currentUser.id, false);
      }
    }
    await messageService.togglePinRoom(roomId, currentUser.id, !currentlyPinned);
    reloadRooms();
  };

  const notifyAbsentRoomMembers = async (roomId: string, previewText: string) => {
    try {
      let memberIds = rooms.find((r) => r.id === roomId)?.memberIds || [];
      if (memberIds.length === 0) {
        const { data } = await getSupabase()
          .from('APEX_Message_Member')
          .select('user_id')
          .eq('room_id', roomId);
        memberIds = (data || []).map((r: any) => r.user_id).filter(Boolean);
      }
      const viewers = activeRoomViewersRef.current;
      const recipients = Array.from(
        new Set(memberIds.filter((uid) => uid && uid !== currentUser.id && !viewers.has(uid)))
      );
      if (recipients.length === 0) return;

      let roomTitle = rooms.find((r) => r.id === roomId)?.title || '';
      if (!roomTitle) {
        const { data: roomRow } = await getSupabase()
          .from('APEX_Message_Room')
          .select('title')
          .eq('id', roomId)
          .maybeSingle();
        roomTitle = roomRow?.title || headerTitle || 'Message';
      }
      const isRdRoom = Boolean(embeddedRoomId) || roomTitle.startsWith('[R&D]') || roomTitle.includes('RD-');
      const isMeetingRoom = roomTitle.startsWith('[Meeting]');
      const notifyKind = isRdRoom ? 'rd' : isMeetingRoom ? 'meeting' : 'message';
      const title = selectedMode === 'room' ? `${roomTitle}` : `Message from ${currentUser.name}`;
      const body = `${currentUser.name}: ${previewText.slice(0, 120)}`;
      for (const uid of recipients) {
        await notifyService
          .insertNotify({
            send_to_id: uid,
            create_by_id: currentUser.id,
            kind: notifyKind,
            title,
            body,
            room_id: roomId,
          })
          .catch(() => {});
      }
    } catch {
      // non-fatal
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = inputText.trim();
    const filesToSend = [...draftFiles];
    const replySnapshot = replyTo;
    if (!text && filesToSend.length === 0) return;

    if (editingMsg && text) {
      const editId = editingMsg.id;
      const oldBody = editingMsg.body;
      setMessages((prev) =>
        prev.map((m) => (m.id === editId ? { ...m, body: text, editedAt: new Date().toISOString() } : m))
      );
      setEditingMsg(null);
      setInputText('');
      try {
        await messageService.editMessageLine(editId, text);
      } catch (err: any) {
        setMessages((prev) => prev.map((m) => (m.id === editId ? { ...m, body: oldBody, localStatus: 'error', localError: err?.message || 'Edit failed' } : m)));
        pushToast('Error', err?.message || 'Could not edit message.', 'error');
      }
      return;
    }

    // Clear composer IMMEDIATELY so user sees their sent items appear instantly with live progress
    setInputText('');
    setDraftFiles([]);
    setReplyTo(null);

    const nowIso = new Date().toISOString();
    const tempTextId = text ? `tmp-txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : '';
    const tempFileEntries = filesToSend.map((file, i) => {
      const isImg = file.type.startsWith('image/');
      const isVid = file.type.startsWith('video/') || /\.(mp4|mov|webm|avi)$/i.test(file.name);
      const isAud = file.type.startsWith('audio/');
      const fileKind: 'image' | 'video' | 'audio' | 'file' = isImg ? 'image' : isVid ? 'video' : isAud ? 'audio' : 'file';
      const tempId = `tmp-file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
      const previewUrl = isImg || isAud || isVid ? URL.createObjectURL(file) : undefined;
      return { file, fileKind, tempId, previewUrl };
    });

    const optimisticMsgs: ChatMessage[] = [];
    if (tempTextId) {
      optimisticMsgs.push({
        id: tempTextId,
        roomId: activeRoomId || 'pending',
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        kind: /^https?:\/\//i.test(text) ? 'link' : 'text',
        body: text,
        isPinned: false,
        replyToId: replySnapshot?.id,
        createdAt: nowIso,
        localStatus: 'uploading',
        localProgress: 30,
      });
    }
    tempFileEntries.forEach(({ file, fileKind, tempId, previewUrl }) => {
      optimisticMsgs.push({
        id: tempId,
        roomId: activeRoomId || 'pending',
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        kind: fileKind,
        body: file.name,
        isPinned: false,
        replyToId: replySnapshot?.id,
        createdAt: nowIso,
        localStatus: 'uploading',
        localProgress: 0,
        localPreviewUrl: previewUrl,
        localFileName: file.name,
        localMime: file.type,
      });
    });

    setMessages((prev) => [...prev, ...optimisticMsgs]);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

    const roomId = await ensureRoomId().catch(() => null);
    if (!roomId) {
      const failIds = new Set(optimisticMsgs.map((m) => m.id));
      setMessages((prev) =>
        prev.map((m) => (failIds.has(m.id) ? { ...m, localStatus: 'error', localError: 'Could not open chat room' } : m))
      );
      pushToast('Send Error', 'Could not open chat room.', 'error');
      return;
    }

    let anySuccess = false;
    if (tempTextId) {
      try {
        const isLink = /^https?:\/\//i.test(text);
        await messageService.sendMessage(roomId, currentUser.id, text, isLink ? 'link' : 'text', replySnapshot?.id);
        anySuccess = true;
      } catch (err: any) {
        const msg = err?.message || 'Failed to send message';
        setMessages((prev) =>
          prev.map((m) => (m.id === tempTextId ? { ...m, localStatus: 'error', localError: msg } : m))
        );
        pushToast('Send Error', msg, 'error');
      }
    }

    for (const { file, fileKind, tempId, previewUrl } of tempFileEntries) {
      try {
        const previewMap = { image: 'Photo', video: 'Video', audio: file.name, file: file.name };
        const storagePath = `rooms/${roomId}/${Date.now()}_${file.name}`;
        const publicUrl = await storageService.uploadFile(BUCKETS.MESSAGE, storagePath, file, (pct) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...m, localProgress: pct } : m))
          );
        });
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, localProgress: 100 } : m))
        );
        const lineId = await messageService.sendMessage(
          roomId,
          currentUser.id,
          file.name,
          fileKind,
          replySnapshot?.id,
          previewMap[fileKind]
        );
        await messageService.insertMessageFile({
          room_id: roomId,
          line_id: lineId,
          file_name: file.name,
          mime: file.type || 'application/octet-stream',
          bytes: file.size,
          storage_path: storagePath,
          public_url: publicUrl,
          file_kind: fileKind,
        });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        anySuccess = true;
      } catch (err: any) {
        const msg = err?.message || 'Upload failed';
        console.error('Upload chat file failed:', err);
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, localStatus: 'error', localError: msg } : m))
        );
        pushToast('Upload Error', `${file.name}: ${msg}`, 'error');
      }
    }

    if (anySuccess) {
      // Preserve any failed optimistic bubbles when refreshing server lines
      let preservedErrors: ChatMessage[] = [];
      setMessages((prev) => {
        preservedErrors = prev.filter((m) => m.id.startsWith('tmp-') && m.localStatus === 'error');
        return prev;
      });
      await refreshActiveRoomData(roomId);
      if (preservedErrors.length > 0) {
        setMessages((prev) => [...prev, ...preservedErrors]);
      }
      reloadRooms().catch(() => {});
      const lastPreview = text || (filesToSend.length > 0 ? `Sent ${filesToSend.length} file(s)` : '');
      if (lastPreview) {
        notifyAbsentRoomMembers(roomId, lastPreview).catch(() => {});
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.stopPropagation();
    const items = e.clipboardData?.items;
    const pastedFiles: File[] = [];
    if (items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const f = items[i].getAsFile();
          if (f) {
            const name = f.name && f.name !== 'image.png'
              ? f.name
              : `clipboard_${Date.now()}_${i}.${(f.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '')}`;
            pastedFiles.push(new File([f], name, { type: f.type || 'application/octet-stream' }));
          }
        }
      }
    } else if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
      pastedFiles.push(...Array.from(e.clipboardData.files));
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      setDraftFiles((prev) => [...prev, ...pastedFiles]);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const roomId = await ensureRoomId();
        if (!roomId) return;
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
        const storagePath = `rooms/${roomId}/${file.name}`;
        const publicUrl = await storageService.uploadFile(BUCKETS.MESSAGE, storagePath, file);
        const lineId = await messageService.sendMessage(roomId, currentUser.id, file.name, 'voice', replyTo?.id, 'Voice message');
        await messageService.insertMessageFile({
          room_id: roomId,
          line_id: lineId,
          file_name: file.name,
          mime: 'audio/webm',
          bytes: file.size,
          storage_path: storagePath,
          public_url: publicUrl,
          file_kind: 'audio',
        });
        await refreshActiveRoomData(roomId);
        notifyAbsentRoomMembers(roomId, 'Voice message').catch(() => {});
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setIsRecording(true);
    } catch {
      pushToast('Microphone', 'Microphone permission denied or unavailable.', 'error');
    }
  };

  const startCall = async (withVideo = false) => {
    const roomId = await ensureRoomId();
    if (!roomId) return;
    const targetUserIds =
      selectedMode === 'room' && activeRoom
        ? activeRoom.memberIds.filter((id) => id !== currentUser.id)
        : activeUserId
        ? [activeUserId]
        : [];
    if (targetUserIds.length === 0) {
      pushToast('Call', 'No recipient in this conversation.', 'info');
      return;
    }
    await useCallStore.getState().startOutgoingCall({
      roomId,
      callerId: currentUser.id,
      callerName: currentUser.name || currentUser.email,
      targetUserIds,
      peerName: headerTitle,
      withVideo,
    });
    await messageService.sendMessage(
      roomId,
      currentUser.id,
      withVideo ? 'Started a video call' : 'Started an audio call',
      'call',
      null,
      'Call'
    );
    await refreshActiveRoomData(roomId);
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim() || selectedGroupMembers.length === 0) return;
    const admins = Array.from(new Set([currentUser.id, ...selectedGroupAdmins.filter((id) => selectedGroupMembers.includes(id))]));
    const newId = await messageService.createGroup(groupName.trim(), currentUser.id, selectedGroupMembers, admins);
    await reloadRooms();
    setSelectedMode('room');
    setActiveRoomId(newId);
    setIsNewGroupOpen(false);
    setGroupName('Group chat');
    setSelectedGroupMembers([]);
    setSelectedGroupAdmins([]);
  };

  const closeForwardModal = () => {
    setForwardMsg(null);
    setForwardTargetIds([]);
    setForwardSearch('');
    setForwardNote('');
  };

  const handleForwardSubmit = async () => {
    if (!forwardMsg || forwardTargetIds.length === 0) return;
    const files = roomFiles.filter((f) => f.lineId === forwardMsg.id);
    for (const targetKey of forwardTargetIds) {
      const targetRoomId = targetKey.startsWith('user:')
        ? await messageService.getOrCreateDirectRoom(currentUser.id, targetKey.slice(5))
        : targetKey.startsWith('room:')
        ? targetKey.slice(5)
        : targetKey;
      if (forwardNote.trim()) {
        await messageService.sendMessage(targetRoomId, currentUser.id, forwardNote.trim(), 'text');
      }
      const newLineId = await messageService.sendMessage(
        targetRoomId,
        currentUser.id,
        forwardMsg.body,
        forwardMsg.kind || 'text'
      );
      for (const f of files) {
        await messageService.insertMessageFile({
          room_id: targetRoomId,
          line_id: newLineId,
          file_name: f.fileName,
          mime: f.mime,
          bytes: f.bytes,
          storage_path: f.storagePath,
          public_url: f.publicUrl,
          file_kind: f.fileKind,
        });
      }
    }
    const count = forwardTargetIds.length;
    closeForwardModal();
    reloadRooms().catch(() => {});
    pushToast('Forwarded', `Forwarded to ${count} conversation(s).`, 'success');
  };

  const visibleMessages = useMemo(() => {
    const q = chatQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.body.toLowerCase().includes(q));
  }, [messages, chatQuery]);

  const pinnedMessages = messages.filter((m) => m.isPinned);

  const groupRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.kind === 'group')
        .filter(
          (r) =>
            !searchUser.trim() ||
            r.title.toLowerCase().includes(searchUser.toLowerCase()) ||
            (r.lastPreview || '').toLowerCase().includes(searchUser.toLowerCase())
        )
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.title.localeCompare(b.title)),
    [rooms, searchUser]
  );

  const filteredUsers = useMemo(
    () =>
      otherUsers
        .filter((u) => {
          const dmRoom = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(u.id));
          if (!searchUser.trim()) return true;
          const q = searchUser.toLowerCase();
          return u.name.toLowerCase().includes(q) || (dmRoom?.lastPreview || '').toLowerCase().includes(q);
        })
        .sort((a, b) => {
          const rA = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(a.id));
          const rB = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(b.id));
          return Number(Boolean(rB?.pinned)) - Number(Boolean(rA?.pinned)) || a.name.localeCompare(b.name);
        }),
    [otherUsers, rooms, searchUser]
  );

  const photoFiles = roomFiles.filter((f) => f.fileKind === 'image');
  const videoFiles = roomFiles.filter((f) => f.fileKind === 'video');
  const voiceLineIds = useMemo(() => new Set(messages.filter((m) => m.kind === 'voice').map((m) => m.id)), [messages]);
  const voiceFiles = roomFiles.filter((f) => f.fileKind === 'audio' && voiceLineIds.has(f.lineId));
  const audioFiles = roomFiles.filter((f) => f.fileKind === 'audio' && !voiceLineIds.has(f.lineId));
  const docFiles = roomFiles.filter((f) => f.fileKind === 'file');

  const linkList = useMemo(() => {
    const urls: string[] = [];
    const regex = /(https?:\/\/[^\s]+)/g;
    messages.forEach((m) => {
      const found = m.body.match(regex);
      if (found) urls.push(...found);
    });
    return Array.from(new Set(urls));
  }, [messages]);

  const getFileNameFromUrl = (url: string) => {
    try {
      const clean = url.split('?')[0];
      const parts = clean.split('/');
      return decodeURIComponent(parts[parts.length - 1] || 'file');
    } catch {
      return 'file';
    }
  };

  const viewerItems = useMemo<ApexViewerItem[]>(() => {
    const items: ApexViewerItem[] = [];
    const seen = new Set<string>();
    const pushItem = (item: ApexViewerItem) => {
      if (!item.url || seen.has(item.url)) return;
      seen.add(item.url);
      items.push(item);
    };
    roomFiles.forEach((f) => {
      if (!f.publicUrl) return;
      pushItem({
        url: f.publicUrl,
        name: f.fileName || getFileNameFromUrl(f.publicUrl),
        kind: classifyViewerKind(f.fileName || f.publicUrl),
      });
    });
    messages.forEach((m) => {
      if (m.body && m.body.startsWith('http') && (m.kind === 'image' || m.kind === 'file' || /\.(png|jpe?g|gif|webp|pdf|mp4|webm|mov|mp3|wav|ogg|txt|md|json|csv|log|docx?|xlsx?|pptx?|zip|rar|7z|rvt|dwg)(\?|$)/i.test(m.body))) {
        const name = getFileNameFromUrl(m.body);
        pushItem({ url: m.body, name, kind: classifyViewerKind(name) });
      }
    });
    return items;
  }, [roomFiles, messages]);

  const openInViewer = (url: string, name?: string) => {
    const idx = viewerItems.findIndex((x) => x.url === url);
    if (idx >= 0) {
      setLightboxIdx(idx);
      return;
    }
    const resolved = name || getFileNameFromUrl(url);
    const fallbackIdx = viewerItems.length;
    viewerItems.push({ url, name: resolved, kind: classifyViewerKind(resolved) });
    setLightboxIdx(fallbackIdx);
  };

  const compactOptions = useMemo(() => {
    const grpOpts = rooms
      .filter((r) => r.kind === 'group')
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.title.localeCompare(b.title))
      .map((r) => ({
        value: `room:${r.id}`,
        label: r.title,
        searchText: `${r.title} group`,
      }));
    const userOpts = otherUsers
      .slice()
      .sort((a, b) => {
        const rA = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(a.id));
        const rB = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(b.id));
        return Number(Boolean(rB?.pinned)) - Number(Boolean(rA?.pinned)) || a.name.localeCompare(b.name);
      })
      .map((u) => ({
        value: `user:${u.id}`,
        label: u.name,
        searchText: `${u.name} ${u.team || ''} ${u.email || ''}`,
      }));
    return [...grpOpts, ...userOpts];
  }, [rooms, otherUsers]);

  const compactSelectedValue =
    selectedMode === 'room' && activeRoomId ? `room:${activeRoomId}` : `user:${activeUserId}`;

  return (
    <div
      ref={containerRef}
      className={`flex-1 flex ${
        compactMode ? 'flex-col relative' : 'flex-row'
      } h-full min-h-0 overflow-hidden bg-white dark:bg-[#2A2A2A] select-none text-[#1F1F1F] dark:text-[#F3F3F3]`}
    >
      {embeddedRoomId ? null : compactMode ? (
        /* Compact Top Card Combobox with Filter for Quick Review */
        <div className="p-2 border-b border-[#E5E5E5] dark:border-[#4E4E4E] bg-[#F3F3F3] dark:bg-[#3A3A3A] flex items-center space-x-1.5 shrink-0">
          <div className="flex-1 min-w-0">
            <ApexSelect
              value={compactSelectedValue}
              searchable
              itemVariant="card"
              onChange={(val) => {
                if (val.startsWith('room:')) {
                  setSelectedMode('room');
                  setActiveRoomId(val.slice(5));
                } else if (val.startsWith('user:')) {
                  setSelectedMode('user');
                  setActiveUserId(val.slice(5));
                }
              }}
              options={compactOptions}
              renderOption={(opt) => {
                if (opt.value.startsWith('room:')) {
                  const r = rooms.find((x) => x.id === opt.value.slice(5));
                  return (
                    <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                      <div className="flex items-center space-x-2 min-w-0">
                        {r?.image ? (
                          <img src={r.image} alt={opt.label} className="w-7 h-7 rounded-full object-cover shrink-0" />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                            <UsersIcon size={13} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold truncate">{opt.label}</div>
                          <div className="text-[10px] text-[#9A9A9A] truncate">Group · {r?.memberIds.length || 0} members</div>
                        </div>
                      </div>
                      {r && isRoomUnread(r) && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                    </div>
                  );
                }
                const u = otherUsers.find((x) => x.id === opt.value.slice(5));
                const dmRoom = u ? rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(u.id)) : undefined;
                return (
                  <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                    <div className="flex items-center space-x-2 min-w-0">
                      <ApexAvatar
                        src={u?.avatar}
                        name={u?.name || opt.label}
                        initials={u?.initials}
                        color={u?.color || '#1E3A8A'}
                        size={28}
                      />
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          u?.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium truncate">{opt.label}</div>
                        {u?.team && <div className="text-[10px] text-[#9A9A9A] truncate">{u.team}</div>}
                      </div>
                    </div>
                    {dmRoom && isRoomUnread(dmRoom) && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                  </div>
                );
              }}
            />
          </div>
          {canInteract && (
            <button
              type="button"
              onClick={() => setIsNewGroupOpen(true)}
              className="apex-icon-btn shrink-0"
              title="New Group"
            >
              <UserPlus size={16} />
            </button>
          )}
        </div>
      ) : (
      /* Left Sidebar: Groups & Users */
      <div className="w-[280px] border-r border-[#E5E5E5] dark:border-[#4E4E4E] flex flex-col bg-[#F3F3F3] dark:bg-[#3A3A3A]">
        <div className="p-2.5 border-b border-[#E5E5E5] dark:border-[#4E4E4E] flex items-center space-x-2">
          <div className="relative flex-1">
            <Search size={13} className="absolute left-2.5 top-2 text-[#9A9A9A]" />
            <input
              type="text"
              value={searchUser}
              onChange={(e) => setSearchUser(e.target.value)}
              placeholder="Search people or groups..."
              className="w-full h-[30px] pl-8 pr-2 bg-white dark:bg-[#2A2A2A] border border-[#EDEDED] dark:border-[#1F1F1F] rounded-[4px] text-xs focus:outline-none"
            />
          </div>
          {canInteract && (
            <button
              onClick={() => setIsNewGroupOpen(true)}
              className="apex-icon-btn"
              title="New Group"
            >
              <UserPlus size={18} />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {groupRooms.length > 0 && (
            <div className="py-1">
              <div className="px-3 py-1 text-[10px] font-bold text-gray-400 uppercase">Groups</div>
              {groupRooms.map((r) => (
                <div
                  key={r.id}
                  onClick={() => {
                    setSelectedMode('room');
                    setActiveRoomId(r.id);
                  }}
                  className={`px-3 py-2 flex items-center justify-between cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 ${
                    selectedMode === 'room' && activeRoomId === r.id ? 'bg-blue-50 dark:bg-blue-950/40' : ''
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    {r.image ? (
                      <img src={r.image} alt={r.title} className="w-8 h-[30px] rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-8 h-[30px] rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                        <UsersIcon size={14} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate flex items-center space-x-1">
                        {r.pinned && <Pin size={10} className="text-amber-500 shrink-0" />}
                        <span className="truncate">{r.title}</span>
                      </div>
                      <div className="text-[11px] text-gray-400 truncate">{r.lastPreview || 'No messages'}</div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1 shrink-0">
                    <span className="text-[10px] text-gray-400">{formatShortTime(r.lastAt)}</span>
                    {isRoomUnread(r) && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePinRoom(r.id, r.pinned);
                      }}
                      className="p-1 text-gray-400 hover:text-amber-500"
                      title={r.pinned ? 'Unpin' : 'Pin'}
                    >
                      <Pin size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="py-1">
            <div className="px-3 py-1 text-[10px] font-bold text-gray-400 uppercase">People</div>
            {filteredUsers.map((u) => {
              const dmRoom = rooms.find((r) => r.kind === 'direct' && r.memberIds.includes(u.id));
              return (
                <div
                  key={u.id}
                  onClick={() => {
                    setSelectedMode('user');
                    setActiveUserId(u.id);
                  }}
                  className={`px-2 h-[40px] mx-1 rounded-[4px] flex items-center justify-between cursor-pointer hover:bg-[#D0D0D0]/60 dark:hover:bg-[#4E4E4E]/60 ${
                    selectedMode === 'user' && activeUserId === u.id ? 'bg-[#D6D6D6] dark:bg-[#4A4A4A]' : ''
                  }`}
                >
                  <div className="flex items-center space-x-2 min-w-0">
                    <div className="relative shrink-0">
                      {u.avatar ? (
                        <img src={u.avatar} alt={u.name} className="w-[30px] h-[30px] rounded-full object-cover" />
                      ) : (
                        <div
                          className="w-[30px] h-[30px] rounded-full text-white flex items-center justify-center text-[11px] font-bold"
                          style={{ backgroundColor: u.color }}
                        >
                          {u.initials}
                        </div>
                      )}
                    </div>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        u.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    <div className="text-xs font-medium truncate flex items-center space-x-1 min-w-0">
                      {dmRoom?.pinned && <Pin size={10} className="text-amber-500 shrink-0" />}
                      <span className="truncate">{u.name}</span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1 shrink-0">
                    {dmRoom?.lastAt && <span className="text-[10px] text-gray-400">{formatShortTime(dmRoom.lastAt)}</span>}
                    {dmRoom && isRoomUnread(dmRoom) && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (dmRoom) {
                          handleTogglePinRoom(dmRoom.id, dmRoom.pinned);
                        } else {
                          const roomId = await messageService.getOrCreateDirectRoom(currentUser.id, u.id);
                          await handleTogglePinRoom(roomId, false);
                        }
                      }}
                      className={`p-1 ${dmRoom?.pinned ? 'text-amber-500' : 'text-gray-400 hover:text-amber-500'}`}
                      title={dmRoom?.pinned ? 'Unpin' : 'Pin'}
                    >
                      <Pin size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}

      {/* Center Chat Area */}
      <div
        className="flex-1 flex flex-col min-w-0 min-h-0"
        onPaste={handlePaste}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (canInteract && e.dataTransfer.files?.length) {
            setDraftFiles((prev) => [...prev, ...Array.from(e.dataTransfer.files)]);
          }
        }}
      >
        <div className="h-14 px-4 border-b border-gray-200 dark:border-[#4E4E4E] flex items-center justify-between bg-white dark:bg-[#2A2A2A]">
          <div className="min-w-0">
            <div className="font-semibold text-sm truncate">{headerTitle}</div>
            <div className="text-[11px] text-gray-400 truncate">{headerSubtitle}</div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                setIsSearchInChatOpen(!isSearchInChatOpen);
                if (isSearchInChatOpen) setChatQuery('');
              }}
              className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300"
              title="Search in chat"
            >
              <Search size={16} />
            </button>
            <button onClick={() => startCall(false)} className="apex-icon-btn" title="Audio Call">
              <Phone size={17} />
            </button>
            <button onClick={() => startCall(true)} className="apex-icon-btn" title="Video Call / Screen Share">
              <Video size={17} />
            </button>
            {!embeddedRoomId && selectedMode === 'room' && activeRoom && (
              <button
                onClick={() => {
                  setEditGroupTitle(activeRoom.title);
                  setEditGroupMembers(activeRoom.memberIds || [currentUser.id]);
                  setEditGroupAdmins(activeRoom.adminIds || [currentUser.id]);
                  setEditGroupSearch('');
                  setIsEditGroupOpen(true);
                }}
                className="px-2.5 py-1 rounded border border-gray-300 dark:border-[#6A6A6A] text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Group Settings
              </button>
            )}
            {!embeddedRoomId && (
              <button
                onClick={() => setIsInfoOpen(!isInfoOpen)}
                className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300"
                title="Toggle Info"
              >
                <PanelRight size={16} />
              </button>
            )}
          </div>
        </div>

        {isSearchInChatOpen && (
          <div className="px-4 py-1.5 bg-gray-50 dark:bg-[#242424] border-b border-gray-200 dark:border-[#4E4E4E] flex items-center space-x-2">
            <Search size={13} className="text-gray-400" />
            <input
              type="text"
              value={chatQuery}
              onChange={(e) => setChatQuery(e.target.value)}
              placeholder="Search messages..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
            {chatQuery && (
              <button onClick={() => setChatQuery('')} className="text-gray-400 hover:text-black">
                <X size={13} />
              </button>
            )}
          </div>
        )}

        {pinnedMessages.length > 0 && (
          <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800 space-y-1 max-h-24 overflow-y-auto">
            {pinnedMessages.map((pm) => (
              <div key={pm.id} className="flex items-center justify-between text-xs space-x-2">
                <button
                  onClick={() => messageRefs.current[pm.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  className="flex items-center space-x-1.5 text-amber-800 dark:text-amber-300 truncate hover:underline text-left"
                >
                  <Pin size={12} className="shrink-0" />
                  <span className="truncate">{pm.body}</span>
                </button>
                <button
                  onClick={async () => {
                    await messageService.togglePinLine(pm.id, false);
                    setMessages((prev) => prev.map((x) => (x.id === pm.id ? { ...x, isPinned: false } : x)));
                  }}
                  className="text-amber-600 hover:text-amber-900 shrink-0"
                  title="Unpin"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#F8F9FA] dark:bg-[#161616]">
          {loadingChat ? (
            <div className="flex items-center justify-center py-10">
              <ApexDotsLoader dotSize={8} />
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="text-center text-xs text-gray-400 py-12">Say hello to start the conversation!</div>
          ) : (
            visibleMessages.map((m, idx) => {
              const isMe = m.senderId === currentUser.id;
              const prev = idx > 0 ? visibleMessages[idx - 1] : null;
              const isSameSender = prev && prev.senderId === m.senderId;
              const senderUser = users.find((u) => u.id === m.senderId);
              const attached = roomFiles.filter((f) => f.lineId === m.id);
              const quoted = m.replyToId ? messages.find((x) => x.id === m.replyToId) : undefined;
              const hasMedia = attached.length > 0 || /^https?:\/\//i.test(m.body || '');
              const trimmedBody = (m.body || '').trim();
              const isShortMsg = !hasMedia && !quoted && trimmedBody.length > 0 && trimmedBody.length <= 26 && !trimmedBody.includes('\n');

              return (
                <div
                  key={m.id}
                  ref={(el) => {
                    messageRefs.current[m.id] = el;
                  }}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group`}
                >
                  {!isSameSender && (
                    <div className="text-[10px] text-[#9A9A9A] mb-1 px-1 flex items-center space-x-2">
                      {senderUser?.avatar ? (
                        <img src={senderUser.avatar} alt={m.senderName} className="w-[30px] h-[30px] rounded-full object-cover" />
                      ) : (
                        <span
                          className="w-[30px] h-[30px] rounded-full text-[11px] text-white flex items-center justify-center font-bold"
                          style={{ backgroundColor: senderUser?.color || '#1E3A8A' }}
                        >
                          {senderUser?.initials || 'U'}
                        </span>
                      )}
                      <span>
                        {m.senderName} · {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {m.editedAt && ' (edited)'}
                      </span>
                    </div>
                  )}
                  <div
                    className={
                      isShortMsg
                        ? `flex items-center space-x-1 max-w-[88%] ${isMe ? 'flex-row-reverse space-x-reverse' : ''}`
                        : 'relative max-w-[88%] pb-2.5'
                    }
                  >
                    <div
                      className={`px-3 py-2 rounded-[4px] text-xs break-words select-text cursor-text ${
                        isMe
                          ? 'bg-[#1A1A1A] dark:bg-white text-white dark:text-[#1F1F1F]'
                          : 'bg-white dark:bg-[#2A2A2A] border border-[#E5E5E5] dark:border-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3]'
                      }`}
                    >
                      {quoted && (
                        <button
                          onClick={() => messageRefs.current[quoted.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                          className="mb-1.5 pl-2 border-l-2 border-blue-400 text-[10px] opacity-80 truncate block text-left hover:underline"
                        >
                          Reply to {quoted.senderName}: {quoted.body}
                        </button>
                      )}
                      {m.localPreviewUrl ? (
                        m.kind === 'image' ? (
                          <img
                            src={m.localPreviewUrl}
                            alt={m.localFileName || m.body}
                            className="max-w-[240px] max-h-[180px] object-contain rounded-[4px] mb-1 opacity-85"
                          />
                        ) : m.kind === 'audio' ? (
                          <audio controls src={m.localPreviewUrl} className="max-w-[220px] mb-1" />
                        ) : (
                          <div className="px-2.5 py-1.5 rounded-[4px] border border-gray-300 dark:border-[#555] bg-white/80 dark:bg-[#1F1F1F] text-[#1F1F1F] dark:text-[#F3F3F3] inline-flex items-center space-x-2 text-left mb-1">
                            <span className="text-xs max-w-[220px] truncate">{m.localFileName || m.body}</span>
                          </div>
                        )
                      ) : attached.length > 0 ? (
                        <>
                          {attached.map((f) => {
                            const vKind = classifyViewerKind(f.fileName || f.publicUrl);
                            if (vKind === 'image') {
                              return (
                                <img
                                  key={f.id}
                                  src={f.publicUrl}
                                  alt={f.fileName}
                                  title={f.fileName}
                                  onClick={() => openInViewer(f.publicUrl, f.fileName)}
                                  className="max-w-[240px] max-h-[180px] object-contain rounded-[4px] mb-1 cursor-pointer hover:opacity-90"
                                />
                              );
                            }
                            if (vKind === 'audio') {
                              return <audio key={f.id} controls src={f.publicUrl} className="max-w-[220px] mb-1" />;
                            }
                            const ext = f.fileName.includes('.') ? f.fileName.split('.').pop()?.toUpperCase() : 'FILE';
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => openInViewer(f.publicUrl, f.fileName)}
                                title={f.fileName}
                                className="px-2.5 py-1.5 rounded-[4px] border border-gray-300 dark:border-[#555] bg-white/90 dark:bg-[#1F1F1F] text-[#1F1F1F] dark:text-[#F3F3F3] hover:opacity-90 inline-flex items-center space-x-2 text-left mb-1"
                              >
                                <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-[#2E2E2E] border border-gray-300 dark:border-[#4E4E4E] text-[9px] font-bold shrink-0">
                                  {(ext || 'FILE').slice(0, 4)}
                                </span>
                                <span className="text-xs max-w-[220px] truncate">{f.fileName}</span>
                              </button>
                            );
                          })}
                          {m.body && !/^https?:\/\//i.test(m.body) && m.kind !== 'image' && m.kind !== 'file' && (
                            <div>{m.body}</div>
                          )}
                        </>
                      ) : /^https?:\/\//i.test(m.body) ? (
                        classifyViewerKind(getFileNameFromUrl(m.body)) === 'image' ? (
                          <img
                            src={m.body}
                            alt={getFileNameFromUrl(m.body)}
                            title={getFileNameFromUrl(m.body)}
                            onClick={() => openInViewer(m.body)}
                            className="max-w-[240px] max-h-[180px] object-contain rounded-[4px] cursor-pointer hover:opacity-90"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => openInViewer(m.body)}
                            title={getFileNameFromUrl(m.body)}
                            className="px-2.5 py-1.5 rounded-[4px] border border-gray-300 dark:border-[#555] bg-white/90 dark:bg-[#1F1F1F] text-[#1F1F1F] dark:text-[#F3F3F3] hover:opacity-90 inline-flex items-center space-x-2 text-left"
                          >
                            <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-[#2E2E2E] border border-gray-300 dark:border-[#4E4E4E] text-[9px] font-bold shrink-0">
                              {(getFileNameFromUrl(m.body).split('.').pop() || 'FILE').toUpperCase().slice(0, 4)}
                            </span>
                            <span className="text-xs max-w-[220px] truncate">{getFileNameFromUrl(m.body)}</span>
                          </button>
                        )
                      ) : (
                        <div>{m.body}</div>
                      )}
                      {m.localStatus === 'uploading' && (
                        <div className="mt-1.5 space-y-0.5 min-w-[140px]">
                          <div className="h-1 w-full rounded bg-gray-400/30 overflow-hidden">
                            <div
                              className="h-full bg-blue-500 transition-all duration-150"
                              style={{ width: `${Math.max(8, m.localProgress ?? 0)}%` }}
                            />
                          </div>
                          <div className="text-[10px] opacity-75">
                            Uploading{typeof m.localProgress === 'number' ? ` ${m.localProgress}%` : '...'}
                          </div>
                        </div>
                      )}
                      {m.localStatus === 'error' && (
                        <div className="mt-1 text-[10px] font-medium text-red-400 dark:text-red-600">
                          Failed: {m.localError || 'Upload error'}
                        </div>
                      )}
                    </div>

                    <div
                      className={
                        isShortMsg
                          ? `${
                              m.isPinned || (m.likedBy?.length || 0) > 0
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100'
                            } flex items-center space-x-0.5 transition-opacity shrink-0`
                          : `absolute bottom-0 ${
                              isMe ? 'left-1' : 'right-1'
                            } ${
                              m.isPinned || (m.likedBy?.length || 0) > 0
                                ? 'opacity-100 pointer-events-auto'
                                : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
                            } flex items-center space-x-0.5 px-1 py-0.5 rounded-[4px] bg-white/95 dark:bg-[#2E2E2E]/95 border border-gray-200 dark:border-[#555] shadow-sm transition-opacity z-10`
                      }
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          const nextLiked = await messageService.toggleLikeLine(m.id, m.likedBy || [], currentUser.id);
                          setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, likedBy: nextLiked } : x)));
                        }}
                        className={`p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 flex items-center space-x-0.5 ${
                          (m.likedBy || []).includes(currentUser.id)
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-gray-500'
                        }`}
                        title={
                          (m.likedBy?.length || 0) > 0
                            ? `Liked by: ${(m.likedBy || [])
                                .map((uid) => users.find((u) => u.id === uid)?.name || 'User')
                                .join(', ')}`
                            : 'Like'
                        }
                      >
                        <ThumbsUp size={12} />
                        {(m.likedBy?.length || 0) > 0 && (
                          <span className="text-[10px] font-semibold">{m.likedBy?.length}</span>
                        )}
                      </button>
                      <button onClick={() => setReplyTo(m)} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500" title="Reply">
                        <Reply size={12} />
                      </button>
                      <button
                        onClick={async () => {
                          await messageService.togglePinLine(m.id, !m.isPinned);
                          setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, isPinned: !x.isPinned } : x)));
                        }}
                        className={`p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 ${m.isPinned ? 'text-amber-500' : 'text-gray-500'}`}
                        title={m.isPinned ? 'Unpin' : 'Pin'}
                      >
                        <Pin size={12} />
                      </button>
                      {attached.length > 0 && (
                        <>
                          <button onClick={() => setForwardMsg(m)} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500" title="Forward">
                            <Forward size={12} />
                          </button>
                          <a
                            href={attached[0].publicUrl}
                            download={attached[0].fileName}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500"
                            title="Download"
                          >
                            <Download size={12} />
                          </a>
                        </>
                      )}
                      {isMe && (
                        <>
                          <button
                            onClick={() => {
                              setEditingMsg(m);
                              setInputText(m.body);
                            }}
                            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500"
                            title="Edit"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            onClick={() => setDeleteTargetMsg(m)}
                            className="p-1 rounded hover:bg-red-100 text-red-500"
                            title="Delete"
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {(replyTo || editingMsg) && (
          <div className="px-4 py-1.5 bg-gray-100 dark:bg-[#2A2A2A] border-t border-gray-200 dark:border-[#4E4E4E] flex items-center justify-between text-xs">
            <span className="truncate">
              {editingMsg ? `Editing: ${editingMsg.body}` : `Replying to ${replyTo?.senderName}: ${replyTo?.body}`}
            </span>
            <button
              onClick={() => {
                if (editingMsg) setInputText('');
                setReplyTo(null);
                setEditingMsg(null);
              }}
              className="text-gray-500 hover:text-black dark:hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {draftFiles.length > 0 && (
          <div className="px-4 py-1.5 bg-gray-50 dark:bg-[#2A2A2A] border-t border-gray-200 dark:border-[#4E4E4E] flex flex-wrap gap-2">
            {draftFiles.map((f, idx) => {
              const isImg = f.type.startsWith('image/');
              return (
                <span key={`${f.name}-${idx}`} className="inline-flex items-center space-x-1.5 px-2 py-1 bg-white dark:bg-[#333] border rounded text-[11px]">
                  {isImg && (
                    <img
                      src={URL.createObjectURL(f)}
                      alt={f.name}
                      className="h-8 w-8 rounded object-cover shrink-0"
                    />
                  )}
                  <span className="truncate max-w-[140px]">{f.name}</span>
                  <button
                    onClick={() => setDraftFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-gray-400 hover:text-red-500"
                  >
                    <X size={11} />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {canInteract && (
          <form onSubmit={handleSend} className="p-3 border-t border-gray-200 dark:border-[#4E4E4E] bg-white dark:bg-[#2A2A2A] flex items-center space-x-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) setDraftFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300"
              title="Attach File"
            >
              <Paperclip size={16} />
            </button>
            <button
              type="button"
              onClick={toggleVoiceRecording}
              className={`p-2 rounded transition-colors ${
                isRecording ? 'bg-red-600 text-white animate-pulse' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300'
              }`}
              title={isRecording ? 'Stop Recording' : 'Record Voice'}
            >
              {isRecording ? <Square size={16} /> : <Mic size={16} />}
            </button>
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type a message or paste an image (Ctrl+V)..."
              className="flex-1 h-[30px] px-3 bg-gray-100 dark:bg-[#2A2A2A] rounded-[4px] text-xs focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputText.trim() && draftFiles.length === 0}
              className="px-4 h-[30px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] rounded-[4px] text-xs font-medium flex items-center space-x-1 disabled:opacity-40 transition-colors"
            >
              <Send size={14} />
            </button>
          </form>
        )}
      </div>

      {/* Right Sidebar: Chat Info */}
      {isInfoOpen && (
        <div
          className={
            compactMode
              ? 'absolute inset-0 z-20 bg-[#FAFAFA] dark:bg-[#202020] flex flex-col overflow-y-auto p-3 space-y-3'
              : 'w-[240px] border-l border-gray-200 dark:border-[#4E4E4E] bg-[#FAFAFA] dark:bg-[#202020] flex flex-col overflow-y-auto p-3 space-y-3'
          }
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold uppercase text-gray-400">Chat Info</div>
            {compactMode && (
              <button
                type="button"
                onClick={() => setIsInfoOpen(false)}
                className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500"
                title="Close"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {selectedMode === 'user' && activePeer && (
            <div className="p-2.5 border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] bg-white dark:bg-[#2A2A2A] flex items-center space-x-2.5">
              {activePeer.avatar ? (
                <img src={activePeer.avatar} alt={activePeer.name} className="w-9 h-[30px] rounded-full object-cover" />
              ) : (
                <div className="w-9 h-[30px] rounded-full text-white flex items-center justify-center text-xs font-bold" style={{ backgroundColor: activePeer.color }}>
                  {activePeer.initials}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{activePeer.name}</div>
                <div className="text-[10px] text-gray-400 truncate">{activePeer.position || activePeer.team}</div>
              </div>
            </div>
          )}

          {selectedMode === 'room' && activeRoom && (
            <div className="border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] bg-white dark:bg-[#2A2A2A]">
              <button
                onClick={() => setInfoSection((p) => ({ ...p, members: !p.members }))}
                className="w-full px-2.5 py-2 flex items-center justify-between text-xs font-medium"
              >
                <span>Members ({activeRoom.memberIds.length})</span>
                {infoSection.members ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
              {infoSection.members && (
                <div className="px-2.5 pb-2 space-y-1 text-[11px] max-h-36 overflow-y-auto">
                  {activeRoom.memberIds.map((uid) => {
                    const u = users.find((x) => x.id === uid);
                    const isAdmin = activeRoom.adminIds.includes(uid);
                    return (
                      <div key={uid} className="flex items-center justify-between">
                        <span className="truncate">{u?.name || uid}</span>
                        {isAdmin && <span className="text-[9px] px-1 rounded bg-blue-100 text-blue-700">admin</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {[
            { key: 'photos', label: `Photos (${photoFiles.length})`, icon: ImageIcon },
            { key: 'videos', label: `Videos (${videoFiles.length})`, icon: Video },
            { key: 'files', label: `Files (${docFiles.length})`, icon: FileText },
            { key: 'audio', label: `Audio (${audioFiles.length})`, icon: Volume2 },
            { key: 'voice', label: `Voice (${voiceFiles.length})`, icon: Mic },
            { key: 'links', label: `Links (${linkList.length})`, icon: Link2 },
          ].map((sec) => {
            const Icon = sec.icon;
            const open = !!infoSection[sec.key];
            return (
              <div key={sec.key} className="border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] bg-white dark:bg-[#2A2A2A]">
                <button
                  onClick={() => setInfoSection((prev) => ({ ...prev, [sec.key]: !prev[sec.key] }))}
                  className="w-full px-2.5 py-2 flex items-center justify-between text-xs font-medium"
                >
                  <span className="flex items-center space-x-1.5">
                    <Icon size={13} />
                    <span>{sec.label}</span>
                  </span>
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                {open && (
                  <div className="px-2.5 pb-2 space-y-1 text-[11px]">
                    {sec.key === 'photos' &&
                      (photoFiles.length === 0 ? (
                        <div className="text-gray-400">None</div>
                      ) : (
                        <div className="grid grid-cols-3 gap-1">
                          {photoFiles.map((f) => (
                            <img
                              key={f.id}
                              src={f.publicUrl}
                              alt={f.fileName}
                              title={f.fileName}
                              onClick={() => openInViewer(f.publicUrl, f.fileName)}
                              className="w-full h-14 object-cover rounded cursor-pointer"
                            />
                          ))}
                        </div>
                      ))}
                    {sec.key === 'videos' &&
                      (videoFiles.length === 0 ? (
                        <div className="text-gray-400">None</div>
                      ) : (
                        videoFiles.map((f) => <video key={f.id} controls src={f.publicUrl} className="w-full rounded" />)
                      ))}
                    {sec.key === 'files' &&
                      (docFiles.length === 0 ? (
                        <div className="text-gray-400">None</div>
                      ) : (
                        docFiles.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => openInViewer(f.publicUrl, f.fileName)}
                            title={f.fileName}
                            className="block w-full text-left truncate text-blue-600 hover:underline"
                          >
                            {f.fileName}
                          </button>
                        ))
                      ))}
                    {sec.key === 'links' &&
                      (linkList.length === 0 ? (
                        <div className="text-gray-400">None</div>
                      ) : (
                        linkList.map((u) => (
                          <a key={u} href={u} target="_blank" rel="noreferrer" className="block truncate text-blue-600 hover:underline">
                            {u}
                          </a>
                        ))
                      ))}
                    {(sec.key === 'audio' || sec.key === 'voice') &&
                      ((sec.key === 'audio' ? audioFiles : voiceFiles).length === 0 ? (
                        <div className="text-gray-400">None</div>
                      ) : (
                        (sec.key === 'audio' ? audioFiles : voiceFiles).map((f) => <audio key={f.id} controls src={f.publicUrl} className="w-full h-7" />)
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Group Modal */}
      {isNewGroupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] p-5 w-[380px] space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-sm">New Group Chat</h3>
              <button onClick={() => setIsNewGroupOpen(false)}><X size={16} /></button>
            </div>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name"
              className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
            />
            <input
              type="text"
              value={groupMemberSearch}
              onChange={(e) => setGroupMemberSearch(e.target.value)}
              placeholder="Search members..."
              className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
            />
            <div className="max-h-52 overflow-y-auto space-y-1 border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-2">
              {otherUsers
                .filter((u) => !groupMemberSearch.trim() || u.name.toLowerCase().includes(groupMemberSearch.toLowerCase()))
                .map((u) => {
                  const isChecked = selectedGroupMembers.includes(u.id);
                  const isAdm = selectedGroupAdmins.includes(u.id);
                  return (
                    <div key={u.id} className="flex items-center justify-between text-xs py-1">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedGroupMembers((prev) => [...prev, u.id]);
                            } else {
                              setSelectedGroupMembers((prev) => prev.filter((id) => id !== u.id));
                              setSelectedGroupAdmins((prev) => prev.filter((id) => id !== u.id));
                            }
                          }}
                        />
                        <span>{u.name}</span>
                      </label>
                      {isChecked && (
                        <label className="flex items-center space-x-1 text-[11px] text-gray-500 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isAdm}
                            onChange={(e) =>
                              setSelectedGroupAdmins((prev) =>
                                e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                              )
                            }
                          />
                          <span>Admin</span>
                        </label>
                      )}
                    </div>
                  );
                })}
            </div>
            <div className="flex justify-end space-x-2">
              <button onClick={() => setIsNewGroupOpen(false)} className="px-3 py-1.5 border rounded text-xs">Cancel</button>
              <button onClick={handleCreateGroup} className="px-4 py-1.5 bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] rounded text-xs transition-colors">Create</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Group Modal */}
      {isEditGroupOpen && activeRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] p-5 w-[420px] space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-sm">Group Settings</h3>
              <button onClick={() => setIsEditGroupOpen(false)}><X size={16} /></button>
            </div>
            <input
              type="text"
              value={editGroupTitle}
              onChange={(e) => setEditGroupTitle(e.target.value)}
              className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
            />
            <input
              ref={groupAvatarRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const url = await storageService.uploadFile(BUCKETS.MESSAGE, `rooms/${activeRoom.id}/${Date.now()}_${file.name}`, file);
                await messageService.updateGroupImage(activeRoom.id, url);
                await reloadRooms();
              }}
            />
            <button
              onClick={() => groupAvatarRef.current?.click()}
              className="w-full py-1.5 border border-[#EDEDED] dark:border-[#1F1F1F] rounded-[4px] text-xs hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              Change Group Avatar
            </button>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-gray-500">Members &amp; Admins</div>
              <input
                type="text"
                value={editGroupSearch}
                onChange={(e) => setEditGroupSearch(e.target.value)}
                placeholder="Search members..."
                className="w-full h-[30px] px-2 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
              />
              <div className="max-h-44 overflow-y-auto space-y-1 border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-2">
                {users
                  .filter((u) => u.layout !== 'delete' && (!editGroupSearch.trim() || u.name.toLowerCase().includes(editGroupSearch.toLowerCase())))
                  .map((u) => {
                    const isMember = editGroupMembers.includes(u.id);
                    const isAdm = editGroupAdmins.includes(u.id);
                    return (
                      <div key={u.id} className="flex items-center justify-between text-xs py-1">
                        <label className="flex items-center space-x-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isMember}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setEditGroupMembers((prev) => Array.from(new Set([...prev, u.id])));
                              } else {
                                setEditGroupMembers((prev) => prev.filter((id) => id !== u.id));
                                setEditGroupAdmins((prev) => prev.filter((id) => id !== u.id));
                              }
                            }}
                          />
                          <span className="truncate">{u.name}</span>
                        </label>
                        {isMember && (
                          <label className="flex items-center space-x-1 text-[11px] text-gray-500 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isAdm}
                              onChange={(e) =>
                                setEditGroupAdmins((prev) =>
                                  e.target.checked ? Array.from(new Set([...prev, u.id])) : prev.filter((id) => id !== u.id)
                                )
                              }
                            />
                            <span>Admin</span>
                          </label>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
            <div className="flex justify-end space-x-2">
              <button onClick={() => setIsEditGroupOpen(false)} className="px-3 py-1.5 border rounded text-xs">Cancel</button>
              <button
                onClick={async () => {
                  if (editGroupTitle.trim()) {
                    await messageService.renameGroup(activeRoom.id, editGroupTitle.trim());
                  }
                  const nextMembers = editGroupMembers.length > 0 ? editGroupMembers : [currentUser.id];
                  const nextAdmins = editGroupAdmins.filter((id) => nextMembers.includes(id));
                  await messageService.syncGroupMembers(activeRoom.id, nextMembers, nextAdmins);
                  await reloadRooms();
                  setIsEditGroupOpen(false);
                }}
                className="px-4 py-1.5 bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] rounded text-xs transition-colors"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTargetMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] p-5 w-[340px] space-y-3">
            <h3 className="font-semibold text-sm">Delete Message</h3>
            <p className="text-xs text-gray-600 dark:text-gray-300 truncate">{deleteTargetMsg.body}</p>
            <div className="flex justify-end space-x-2">
              <button onClick={() => setDeleteTargetMsg(null)} className="px-3 py-1.5 border rounded text-xs">Cancel</button>
              <button
                onClick={async () => {
                  await messageService.deleteMessageLine(deleteTargetMsg.id);
                  setMessages((prev) => prev.filter((x) => x.id !== deleteTargetMsg.id));
                  setDeleteTargetMsg(null);
                }}
                className="px-4 py-1.5 bg-red-600 text-white rounded text-xs"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Forward Modal (Search + Multi-select + Note) */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] p-5 w-[380px] space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-sm">Forward Message</h3>
              <button onClick={closeForwardModal}><X size={16} /></button>
            </div>
            <input
              type="text"
              value={forwardSearch}
              onChange={(e) => setForwardSearch(e.target.value)}
              placeholder="Search conversations..."
              className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
            />
            <div className="max-h-48 overflow-y-auto space-y-1 border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-2">
              {(() => {
                const dmPeerIdsWithRoom = new Set(
                  rooms
                    .filter((r) => r.kind === 'direct')
                    .flatMap((r) => r.memberIds || [])
                    .filter((id) => id !== currentUser.id)
                );
                const targets = [
                  ...rooms.map((r) => ({ key: `room:${r.id}`, label: r.title || 'Direct Chat' })),
                  ...otherUsers
                    .filter((u) => !dmPeerIdsWithRoom.has(u.id))
                    .map((u) => ({ key: `user:${u.id}`, label: u.name })),
                ];
                return targets
                  .filter((t) => !forwardSearch.trim() || t.label.toLowerCase().includes(forwardSearch.toLowerCase()))
                  .map((t) => (
                    <label key={t.key} className="flex items-center space-x-2 text-xs py-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={forwardTargetIds.includes(t.key)}
                        onChange={(e) =>
                          setForwardTargetIds((prev) =>
                            e.target.checked ? [...prev, t.key] : prev.filter((id) => id !== t.key)
                          )
                        }
                      />
                      <span className="truncate">{t.label}</span>
                    </label>
                  ));
              })()}
            </div>
            <input
              type="text"
              value={forwardNote}
              onChange={(e) => setForwardNote(e.target.value)}
              placeholder="Add a note (optional)..."
              className="w-full h-[30px] px-2.5 border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
            />
            <div className="flex justify-end space-x-2">
              <button onClick={closeForwardModal} className="px-3 py-1.5 border rounded text-xs">Cancel</button>
              <button
                onClick={handleForwardSubmit}
                disabled={forwardTargetIds.length === 0}
                className="px-4 py-1.5 bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] rounded text-xs disabled:opacity-40 transition-colors"
              >
                Forward ({forwardTargetIds.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified In-App File Viewer Modal */}
      <ApexFileViewerModal
        items={viewerItems}
        index={lightboxIdx}
        onChangeIndex={setLightboxIdx}
      />
    </div>
  );
};
