import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  X,
  Send,
  Paperclip,
  Trash2,
  CheckCircle2,
  FileText,
  Upload,
  ExternalLink,
  FolderOpen,
  Share2,
  Edit3,
  Copy,
  Search,
  Users,
  Reply,
  Forward,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Download,
  ThumbsUp,
  Play,
  Check,
  CheckCheck,
  Pause,
  MessageSquare,
  MoreVertical,
} from 'lucide-react';
import { TaskItem } from '@/types';
import { getTaskStatusColor, TASK_STATUS } from '@/utils/statusConstants';
import { taskService, TaskFileRow } from '@/services/taskService';
import {
  taskPointService,
  computeTimelinePoint,
  isModelingTeam,
  QaMissLevel,
  qaLevelToPoint,
} from '@/services/taskPointService';
import { messageService, ChatMessage, RoomFileItem } from '@/services/messageService';
import { notifyService } from '@/services/notifyService';
import { setupService, SetupTeam } from '@/services/setupService';
import { buildTaskNasFolder, uploadTaskFilesWithWorkflow } from '@/services/taskFileWorkflow';
import { storageService, BUCKETS } from '@/services/storageService';
import { useAppStore } from '@/store/useAppStore';
import { getTaskCapabilities } from '@/utils/taskPermissionUtils';
import { isEngineerTeam } from '@/utils/permissionUtils';
import { getSupabase } from '@/services/supabase';
import {
  ApexAvatar,
  ApexDotsLoader,
  ApexFileViewerModal,
  ApexTextBox,
  ApexUserCard,
  ApexViewerItem,
  classifyViewerKind,
} from '@/components/ui/ApexControls';

const taskChatCache = new Map<string, { roomId: string; messages: ChatMessage[]; roomFiles: RoomFileItem[] }>();

interface TaskChatDrawerProps {
  task: TaskItem | null;
  onClose: () => void;
}

export const TaskChatDrawer: React.FC<TaskChatDrawerProps> = ({ task, onClose }) => {
  const { users, projects, currentUser, markTaskRead, pushToast } = useAppStore();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [roomFiles, setRoomFiles] = useState<RoomFileItem[]>([]);
  const [drawerWidth, setDrawerWidth] = useState<number>(410);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [composeFiles, setComposeFiles] = useState<File[]>([]);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatMessage | null>(null);
  const [loading, setLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isAwayFromEnd, setIsAwayFromEnd] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Members modal
  const [showMembers, setShowMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [pickedMemberIds, setPickedMemberIds] = useState<string[]>([]);
  const [adminMemberIds, setAdminMemberIds] = useState<string[]>([]);

  // Forward modal
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);
  const [forwardNote, setForwardNote] = useState('');
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwardUserIds, setForwardUserIds] = useState<string[]>([]);

  // Image viewer
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const resizingRef = useRef(false);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.max(320, Math.min(window.innerWidth - 40, window.innerWidth - ev.clientX));
      setDrawerWidth(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const activeUsers = useMemo(
    () => users.filter((u) => (u.layout || '').toLowerCase() !== 'delete'),
    [users]
  );

  const proj = useMemo(
    () => (task ? projects.find((p) => p.id === task.projectId) : undefined),
    [projects, task]
  );

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      setIsAwayFromEnd(false);
    }
  }, []);

  const reloadMessages = useCallback(async (rId: string) => {
    const [lines, files] = await Promise.all([
      messageService.fetchMessages(rId),
      messageService.fetchRoomFiles(rId),
    ]);
    setMessages(lines);
    setRoomFiles(files);
    if (task?.id) {
      taskChatCache.set(task.id, { roomId: rId, messages: lines, roomFiles: files });
    }
  }, [task?.id]);

  useEffect(() => {
    if (!task) return;
    let cancelled = false;
    setReplyTo(null);
    setEditingMsg(null);
    setComposeFiles([]);
    setInput('');
    markTaskRead(task.id, 'chat');
    taskService.markTaskAsRead(currentUser.id, task.id, 'chat').catch(() => {});

    const cached = taskChatCache.get(task.id);
    if (cached) {
      setRoomId(cached.roomId);
      setMessages(cached.messages);
      setRoomFiles(cached.roomFiles);
      setLoading(false);
      setTimeout(scrollToBottom, 30);
      return;
    }

    setLoading(true);
    (async () => {
      try {
        const members = Array.from(
          new Set([currentUser.id, task.assignedToId, task.assignedById, task.createById].filter(Boolean))
        ) as string[];
        const rId = await messageService.openOrCreateTaskRoom(task.id, task.name, currentUser.id, members);
        if (cancelled) return;
        setRoomId(rId);
        await reloadMessages(rId);
        setTimeout(scrollToBottom, 50);
      } catch (err) {
        console.error('Failed to open task chat room:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [task?.id, currentUser.id, markTaskRead, reloadMessages, scrollToBottom]);

  useEffect(() => {
    if (!roomId) return;
    const supabase = getSupabase();
    const ch = supabase
      .channel(`task-chat-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'APEX_Message_Line', filter: `room_id=eq.${roomId}` },
        async () => {
          await reloadMessages(roomId);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'APEX_Message_File', filter: `room_id=eq.${roomId}` },
        async () => {
          await reloadMessages(roomId);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [roomId, reloadMessages]);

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
    messages.forEach((m) => {
      const attached = roomFiles.filter((f) => f.lineId === m.id && f.publicUrl);
      attached.forEach((f) => {
        pushItem({
          url: f.publicUrl,
          name: f.fileName || getFileNameFromUrl(f.publicUrl),
          kind: classifyViewerKind(f.fileName || f.publicUrl),
        });
      });
      if (m.body && m.body.startsWith('http') && (m.kind === 'image' || m.kind === 'file' || /\.(png|jpe?g|gif|webp|pdf|mp4|webm|mov|mp3|wav|ogg|txt|md|json|csv|log|docx?|xlsx?|pptx?|zip|rar|7z|rvt|dwg)(\?|$)/i.test(m.body))) {
        const name = getFileNameFromUrl(m.body);
        pushItem({
          url: m.body,
          name,
          kind: classifyViewerKind(name),
        });
      }
    });
    return items;
  }, [messages, roomFiles]);

  const openInViewer = (url: string, name?: string, mime?: string) => {
    const idx = viewerItems.findIndex((x) => x.url === url);
    if (idx >= 0) {
      setViewerIndex(idx);
      return;
    }
    const resolvedName = name || getFileNameFromUrl(url);
    const fallbackIdx = viewerItems.length;
    viewerItems.push({ url, name: resolvedName, kind: classifyViewerKind(resolvedName, mime) });
    setViewerIndex(fallbackIdx);
  };

  if (!task) return null;

  const openMembersModal = async () => {
    if (!roomId) return;
    try {
      const supabase = getSupabase();
      const { data } = await supabase
        .from('APEX_Message_Member')
        .select('user_id, role')
        .eq('room_id', roomId);
      const ids = (data || []).map((m: any) => m.user_id).filter(Boolean);
      const admins = (data || []).filter((m: any) => m.role === 'admin').map((m: any) => m.user_id);
      setPickedMemberIds(ids.length > 0 ? ids : ([currentUser.id, task.assignedToId, task.assignedById].filter(Boolean) as string[]));
      setAdminMemberIds(admins.length > 0 ? admins : [currentUser.id]);
    } catch {
      setPickedMemberIds([currentUser.id, task.assignedToId, task.assignedById].filter(Boolean) as string[]);
      setAdminMemberIds([currentUser.id]);
    }
    setMemberSearch('');
    setShowMembers(true);
  };

  const handleSaveMembers = async () => {
    if (!roomId) return;
    try {
      await messageService.syncGroupMembers(roomId, pickedMemberIds, adminMemberIds);
      const taskOwnerIds = new Set([task.assignedToId, task.assignedById, task.createById].filter(Boolean));
      const externalMembers = pickedMemberIds.filter((uid) => uid !== currentUser.id && !taskOwnerIds.has(uid));
      // Treat any user added to Task Chat as CC (read-only + chat only, visible in Task tab — NOT Message tab)
      if (externalMembers.length > 0) {
        await taskService.addTaskCcMembers(task.id, externalMembers, currentUser.id);
      }
      for (const uid of externalMembers) {
        notifyService
          .insertNotify({
            send_to_id: uid,
            create_by_id: currentUser.id,
            kind: 'task_chat',
            title: `CC on Task: ${task.name}`,
            body: `${currentUser.name} added you to "${task.name}" (view & chat only).`,
            task_id: task.id,
          })
          .catch(() => {});
      }
      setShowMembers(false);
      pushToast('Saved', 'Members updated.', 'success');
    } catch (err) {
      console.error('Failed to update task chat members:', err);
    }
  };

  const notifyTaskChatRecipients = async (preview: string, lineId?: string) => {
    const recipients = Array.from(
      new Set([task.assignedToId, task.assignedById, task.createById].filter((id) => id && id !== currentUser.id))
    ) as string[];
    for (const uid of recipients) {
      notifyService
        .insertNotify({
          send_to_id: uid,
          create_by_id: currentUser.id,
          kind: 'task_chat',
          title: `${currentUser.name} · ${task.name}`,
          body: preview.slice(0, 120),
          task_id: task.id,
          room_id: roomId || undefined,
          line_id: lineId,
        })
        .catch(() => {});
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!roomId || isSending) return;
    const text = input.trim();
    const filesToSend = [...composeFiles];
    const replySnapshot = replyTo;
    if (!text && filesToSend.length === 0) return;

    if (editingMsg) {
      if (text) {
        const editId = editingMsg.id;
        const oldBody = editingMsg.body;
        setMessages((prev) =>
          prev.map((m) => (m.id === editId ? { ...m, body: text, editedAt: new Date().toISOString() } : m))
        );
        setEditingMsg(null);
        setInput('');
        try {
          await messageService.editMessageLine(editId, text);
        } catch (err: any) {
          setMessages((prev) =>
            prev.map((m) => (m.id === editId ? { ...m, body: oldBody, localStatus: 'error', localError: err?.message || 'Edit failed' } : m))
          );
          pushToast('Error', err?.message || 'Could not edit message.', 'error');
        }
      }
      return;
    }

    // Clear composer & show optimistic bubbles IMMEDIATELY with live upload progress
    setInput('');
    setComposeFiles([]);
    setReplyTo(null);
    setIsSending(true);

    const nowIso = new Date().toISOString();
    const tempTextId = text ? `tmp-txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : '';
    const tempFileEntries = filesToSend.map((file, i) => {
      const isImg = file.type.startsWith('image/');
      const tempId = `tmp-file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
      const previewUrl = isImg ? URL.createObjectURL(file) : undefined;
      return { file, isImg, tempId, previewUrl };
    });

    const optimisticMsgs: ChatMessage[] = [];
    if (tempTextId) {
      optimisticMsgs.push({
        id: tempTextId,
        roomId,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        kind: 'text',
        body: text,
        isPinned: false,
        replyToId: replySnapshot?.id || null,
        createdAt: nowIso,
        localStatus: 'uploading',
        localProgress: 30,
      });
    }
    tempFileEntries.forEach(({ file, isImg, tempId, previewUrl }) => {
      optimisticMsgs.push({
        id: tempId,
        roomId,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        kind: isImg ? 'image' : 'file',
        body: file.name,
        isPinned: false,
        replyToId: replySnapshot?.id || null,
        createdAt: nowIso,
        localStatus: 'uploading',
        localProgress: 0,
        localPreviewUrl: previewUrl,
        localFileName: file.name,
        localMime: file.type,
      });
    });

    setMessages((prev) => [...prev, ...optimisticMsgs]);
    setTimeout(scrollToBottom, 30);

    let anySuccess = false;
    try {
      if (tempTextId) {
        try {
          const lineId = await messageService.sendMessage(roomId, currentUser.id, text, 'text', replySnapshot?.id || null);
          notifyTaskChatRecipients(text, lineId);
          anySuccess = true;
        } catch (err: any) {
          const msg = err?.message || 'Failed to send message';
          setMessages((prev) =>
            prev.map((m) => (m.id === tempTextId ? { ...m, localStatus: 'error', localError: msg } : m))
          );
          pushToast('Send Error', msg, 'error');
        }
      }

      for (const { file, isImg, tempId, previewUrl } of tempFileEntries) {
        try {
          const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '.bin';
          const storagePath = `${roomId}/${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`;
          const publicUrl = await storageService.uploadFile(BUCKETS.MESSAGE, storagePath, file, (pct) => {
            setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, localProgress: pct } : m)));
          });
          setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, localProgress: 100 } : m)));
          const lineId = await messageService.sendMessage(
            roomId,
            currentUser.id,
            publicUrl,
            isImg ? 'image' : 'file',
            replySnapshot?.id || null,
            isImg ? `[Photo] ${file.name}` : `[File] ${file.name}`
          );
          await messageService.insertMessageFile({
            room_id: roomId,
            line_id: lineId,
            file_name: file.name,
            mime: file.type || 'application/octet-stream',
            bytes: file.size,
            storage_path: storagePath,
            public_url: publicUrl,
            file_kind: isImg ? 'image' : 'file',
          });
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          notifyTaskChatRecipients(isImg ? `[Photo] ${file.name}` : `[File] ${file.name}`, lineId);
          anySuccess = true;
        } catch (err: any) {
          const msg = err?.message || 'Upload failed';
          setMessages((prev) =>
            prev.map((m) => (m.id === tempId ? { ...m, localStatus: 'error', localError: msg } : m))
          );
          pushToast('Upload Error', `${file.name}: ${msg}`, 'error');
        }
      }

      if (anySuccess) {
        let preservedErrors: ChatMessage[] = [];
        setMessages((prev) => {
          preservedErrors = prev.filter((m) => m.id.startsWith('tmp-') && m.localStatus === 'error');
          return prev;
        });
        await reloadMessages(roomId);
        if (preservedErrors.length > 0) {
          setMessages((prev) => [...prev, ...preservedErrors]);
        }
        setTimeout(scrollToBottom, 50);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.stopPropagation();
    const items = e.clipboardData?.items;
    const files: File[] = [];
    if (items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const blob = items[i].getAsFile();
          if (blob) {
            const name = blob.name && blob.name !== 'image.png'
              ? blob.name
              : `clipboard_${Date.now()}_${i}.${(blob.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '')}`;
            files.push(new File([blob], name, { type: blob.type || 'application/octet-stream' }));
          }
        }
      }
    } else if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
      files.push(...Array.from(e.clipboardData.files));
    }
    if (files.length > 0) {
      e.preventDefault();
      setComposeFiles((prev) => [...prev, ...files]);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await messageService.deleteMessageLine(deleteTarget.id);
      setMessages((prev) => prev.filter((m) => m.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      console.error('Failed to delete message:', err);
    }
  };

  const handleConfirmForward = async () => {
    if (!forwardMsg || forwardUserIds.length === 0) return;
    try {
      const note = forwardNote.trim();
      for (const uid of forwardUserIds) {
        const dmRoomId = await messageService.getOrCreateDirectRoom(currentUser.id, uid);
        if (note) {
          await messageService.sendMessage(dmRoomId, currentUser.id, note, 'text');
        }
        await messageService.sendMessage(dmRoomId, currentUser.id, forwardMsg.body, forwardMsg.kind);
      }
      pushToast('Forwarded', `Sent to ${forwardUserIds.length} recipient(s).`, 'success');
      setForwardMsg(null);
      setForwardNote('');
      setForwardUserIds([]);
    } catch (err) {
      console.error('Forward failed:', err);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end select-none"
    >
      <div
        style={{ width: drawerWidth }}
        onClick={(e) => e.stopPropagation()}
        onPaste={handlePaste}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const dropped = Array.from(e.dataTransfer?.files || []);
          if (dropped.length > 0) setComposeFiles((prev) => [...prev, ...dropped]);
        }}
        className={`relative h-full max-w-full bg-[var(--apex-control-bg)] border-l ${
          isDragging ? 'border-[var(--apex-theme-action-bg)] ring-2 ring-[var(--apex-theme-action-bg)]/30' : 'border-[var(--apex-base-border)]'
        } flex flex-col text-[var(--apex-base-fg)]`}
      >
      {/* Left resize handle */}
      <div
        onMouseDown={startResize}
        className="absolute left-0 inset-y-0 w-1.5 cursor-ew-resize hover:bg-[var(--apex-theme-action-bg)]/30 z-20"
        title="Drag to resize"
      />
      {/* Header (Dialog.xaml:826-886) */}
      <div className="px-3 py-2.5 border-b border-[var(--apex-base-border)] flex items-center justify-between bg-[var(--apex-control-bg)] shrink-0">
        <div className="flex items-center space-x-2 min-w-0 flex-1 pr-2">
          <ApexAvatar
            src={proj?.image}
            name={proj?.name || task.projectName || 'P'}
            initials={proj?.badge || proj?.key?.slice(0, 2) || task.projectKey?.slice(0, 2)}
            color={proj?.color || '#16A34A'}
            size={30}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold leading-tight truncate">
              {proj?.key ? `${proj.key} - ${proj.name}` : task.projectName || '-'}
            </div>
            <div className="text-[11px] text-[#9A9A9A] truncate">{task.name || '-'}</div>
          </div>
        </div>
        <div className="flex items-center space-x-1 shrink-0">
          <button
            type="button"
            onClick={openMembersModal}
            className="apex-icon-btn"
            title="Members"
          >
            <Users size={18} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="apex-icon-btn"
            title="Close"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Chat Feed (TaskChatPane.xaml:109-132) */}
      <div className="relative flex-1 min-h-0 bg-[var(--apex-base-bg)]">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            setIsAwayFromEnd(el.scrollHeight - el.scrollTop - el.clientHeight > 80);
          }}
          className="h-full overflow-y-auto p-3 space-y-2"
        >
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <ApexDotsLoader dotSize={8} />
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center text-xs text-[#9A9A9A] py-8">No messages yet.</div>
          ) : (
            messages.map((m, idx) => {
              const isMe = m.senderId === currentUser.id;
              const sender = users.find((u) => u.id === m.senderId);
              const prev = idx > 0 ? messages[idx - 1] : null;
              const isSameSender =
                prev &&
                prev.senderId === m.senderId &&
                new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 120000;
              const repliedMsg = m.replyToId ? messages.find((x) => x.id === m.replyToId) : null;
              const repliedUser = repliedMsg ? users.find((u) => u.id === repliedMsg.senderId) : null;
              const attached = roomFiles.filter((f) => f.lineId === m.id);
              const isImage = m.kind === 'image' || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(m.body);
              const isFile = m.kind === 'file' && m.body.startsWith('http');
              const isHighlighted = highlightedMsgId === m.id;
              const trimmedBody = (m.body || '').trim();
              const isShortMsg =
                attached.length === 0 &&
                !isImage &&
                !isFile &&
                !repliedMsg &&
                trimmedBody.length > 0 &&
                trimmedBody.length <= 26 &&
                !trimmedBody.includes('\n');

              const scrollToReply = (targetId: string) => {
                messageRefs.current[targetId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setHighlightedMsgId(targetId);
                window.setTimeout(() => {
                  setHighlightedMsgId((cur) => (cur === targetId ? null : cur));
                }, 1800);
              };

              return (
                <div
                  key={m.id}
                  ref={(el) => {
                    messageRefs.current[m.id] = el;
                  }}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group rounded-[4px] transition-colors ${
                    isHighlighted ? 'ring-2 ring-blue-500 bg-blue-500/10 p-1' : ''
                  }`}
                >
                  {!isSameSender && (
                    <div className="flex items-center space-x-2 text-[11px] text-[#9A9A9A] mb-1 mt-1">
                      <ApexAvatar
                        src={sender?.avatar}
                        name={sender?.name || m.senderName}
                        initials={sender?.initials}
                        color={sender?.color || '#1E3A8A'}
                        size={30}
                      />
                      <span className="font-medium text-[var(--apex-base-fg)]">{sender?.name || m.senderName}</span>
                      <span>
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                        {m.editedAt ? ' (edited)' : ''}
                      </span>
                    </div>
                  )}

                  <div
                    className={
                      isShortMsg
                        ? `flex items-center space-x-1 max-w-[90%] ${isMe ? 'flex-row-reverse space-x-reverse' : ''}`
                        : 'relative max-w-[90%] pb-2.5'
                    }
                  >
                    <div className="flex flex-col">
                      {repliedMsg && (
                        <button
                          type="button"
                          onClick={() => scrollToReply(repliedMsg.id)}
                          className="text-left text-[10px] px-2 py-1 mb-0.5 rounded-[4px] bg-[var(--apex-control-bg)]/80 border-l-2 border-blue-500 text-[#9A9A9A] hover:text-[var(--apex-base-fg)] truncate max-w-[260px] cursor-pointer"
                          title="Click to jump to replied message"
                        >
                          <span className="font-semibold">{repliedUser?.name || 'User'}:</span>{' '}
                          {repliedMsg.body ||
                            (roomFiles.some((f) => f.lineId === repliedMsg.id && f.fileKind === 'image')
                              ? '[Photo]'
                              : roomFiles.some((f) => f.lineId === repliedMsg.id)
                              ? '[File]'
                              : '-')}
                        </button>
                      )}
                      {m.localPreviewUrl ? (
                        <img
                          src={m.localPreviewUrl}
                          alt={m.localFileName || m.body}
                          className="max-w-[240px] max-h-[180px] rounded-[4px] object-contain opacity-85"
                        />
                      ) : attached.length > 0 ? (
                        <>
                          {attached.map((f) => {
                            const vKind = classifyViewerKind(f.fileName, f.mime);
                            if (vKind === 'image') {
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => openInViewer(f.publicUrl, f.fileName)}
                                  title={f.fileName}
                                  className="rounded-[4px] overflow-hidden text-left mb-1 hover:opacity-90 block"
                                >
                                  <img src={f.publicUrl} alt={f.fileName} className="max-w-[240px] max-h-[180px] rounded-[4px] object-contain" />
                                </button>
                              );
                            }
                            if (vKind === 'video') {
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => openInViewer(f.publicUrl, f.fileName)}
                                  title={f.fileName}
                                  className="px-2.5 py-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:border-[var(--apex-control-hover-border)] inline-flex items-center space-x-2 text-left mb-1"
                                >
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--apex-base-bg)] border border-[var(--apex-base-border)] text-[9px] font-bold shrink-0">VIDEO</span>
                                  <span className="text-[12px] max-w-[220px] truncate">{f.fileName}</span>
                                </button>
                              );
                            }
                            const ext = f.fileName.includes('.') ? f.fileName.split('.').pop()?.toUpperCase() : 'FILE';
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => openInViewer(f.publicUrl, f.fileName)}
                                title={f.fileName}
                                className="px-2.5 py-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:border-[var(--apex-control-hover-border)] inline-flex items-center space-x-2 text-left mb-1"
                              >
                                <span className="px-1.5 py-0.5 rounded bg-[var(--apex-base-bg)] border border-[var(--apex-base-border)] text-[9px] font-bold shrink-0">
                                  {(ext || 'FILE').slice(0, 4)}
                                </span>
                                <span className="text-[12px] max-w-[220px] truncate">{f.fileName}</span>
                              </button>
                            );
                          })}
                          {m.body && !/^https?:\/\//i.test(m.body) && m.kind !== 'image' && m.kind !== 'file' && (
                            <div
                              className={`px-3 py-2 rounded-[4px] text-[12px] break-words whitespace-pre-wrap ${
                                isMe
                                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
                                  : 'bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] text-[var(--apex-control-fg)]'
                              }`}
                            >
                              {m.body}
                            </div>
                          )}
                        </>
                      ) : isImage && m.body.startsWith('http') ? (
                        <button
                          type="button"
                          onClick={() => openInViewer(m.body)}
                          title={getFileNameFromUrl(m.body)}
                          className="rounded-[4px] overflow-hidden text-left hover:opacity-90 block"
                        >
                          <img src={m.body} alt={getFileNameFromUrl(m.body)} className="max-w-[240px] max-h-[180px] rounded-[4px] object-contain" />
                        </button>
                      ) : isFile ? (
                        <button
                          type="button"
                          onClick={() => openInViewer(m.body)}
                          title={getFileNameFromUrl(m.body)}
                          className="px-2.5 py-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:border-[var(--apex-control-hover-border)] inline-flex items-center space-x-2 text-left"
                        >
                          <span className="px-1.5 py-0.5 rounded bg-[var(--apex-base-bg)] border border-[var(--apex-base-border)] text-[9px] font-bold shrink-0">
                            {(getFileNameFromUrl(m.body).split('.').pop() || 'FILE').toUpperCase().slice(0, 4)}
                          </span>
                          <span className="text-[12px] max-w-[220px] truncate">{getFileNameFromUrl(m.body)}</span>
                        </button>
                      ) : m.body ? (
                        <div
                          className={`px-3 py-2 rounded-[4px] text-[12px] break-words whitespace-pre-wrap select-text cursor-text ${
                            isMe
                              ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
                              : 'bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] text-[var(--apex-control-fg)]'
                          }`}
                        >
                          {m.body}
                        </div>
                      ) : null}
                      {m.localStatus === 'uploading' && (
                        <div className="mt-1 space-y-0.5 min-w-[140px]">
                          <div className="h-1 w-full rounded bg-gray-400/30 overflow-hidden">
                            <div
                              className="h-full bg-blue-500 transition-all duration-150"
                              style={{ width: `${Math.max(8, m.localProgress ?? 0)}%` }}
                            />
                          </div>
                          <div className="text-[10px] text-[#9A9A9A]">
                            Uploading{typeof m.localProgress === 'number' ? ` ${m.localProgress}%` : '...'}
                          </div>
                        </div>
                      )}
                      {m.localStatus === 'error' && (
                        <div className="mt-1 text-[10px] font-medium text-red-500">
                          Failed: {m.localError || 'Upload error'}
                        </div>
                      )}
                    </div>

                    {/* Hover Actions: side-by-side for short messages, bottom-corner pill for longer messages */}
                    <div
                      className={
                        isShortMsg
                          ? `${
                              (m.likedBy?.length || 0) > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                            } flex items-center space-x-0.5 transition-opacity shrink-0`
                          : `absolute bottom-0 ${
                              isMe ? 'left-1' : 'right-1'
                            } ${
                              (m.likedBy?.length || 0) > 0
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
                        className={`p-1 rounded hover:bg-[var(--apex-control-hover-bg)] flex items-center space-x-0.5 ${
                          (m.likedBy || []).includes(currentUser.id)
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-[#9A9A9A] hover:text-[var(--apex-base-fg)]'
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
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsg(null);
                          setReplyTo(m);
                        }}
                        className="p-1 rounded hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A] hover:text-[var(--apex-base-fg)]"
                        title="Reply"
                      >
                        <Reply size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForwardMsg(m);
                          setForwardNote('');
                          setForwardSearch('');
                          setForwardUserIds([]);
                        }}
                        className="p-1 rounded hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A] hover:text-[var(--apex-base-fg)]"
                        title="Forward"
                      >
                        <Forward size={12} />
                      </button>
                      {isMe && m.kind === 'text' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(null);
                            setEditingMsg(m);
                            setInput(m.body);
                          }}
                          className="p-1 rounded hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A] hover:text-[var(--apex-base-fg)]"
                          title="Edit"
                        >
                          <Edit3 size={12} />
                        </button>
                      )}
                      {isMe && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          className="p-1 rounded hover:bg-[var(--apex-control-hover-bg)] text-[#9A9A9A] hover:text-red-500"
                          title="Delete"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {isAwayFromEnd && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute right-4 bottom-3 w-[30px] h-[30px] rounded-[4px] bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] flex items-center justify-center shadow hover:bg-[var(--apex-control-hover-bg)]"
            title="Latest"
          >
            <ChevronDown size={15} />
          </button>
        )}
      </div>

      {/* Composer (TaskChatPane.xaml:28-108) */}
      <form
        onSubmit={handleSend}
        className="px-2.5 py-2 border-t border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] shrink-0"
      >
        {composeFiles.length > 0 && (
          <div className="mb-2 space-y-1 max-h-[120px] overflow-y-auto">
            {composeFiles.map((f, idx) => {
              const isImg = f.type.startsWith('image/');
              return (
                <div key={`${f.name}-${idx}`} className="flex items-center justify-between text-[11px] text-[#9A9A9A] gap-2">
                  <div className="flex items-center space-x-2 min-w-0 flex-1">
                    {isImg ? (
                      <img
                        src={URL.createObjectURL(f)}
                        alt={f.name}
                        className="h-8 w-8 rounded object-cover border border-[var(--apex-base-border)] shrink-0"
                      />
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--apex-base-bg)] border border-[var(--apex-base-border)] text-[9px] font-bold shrink-0">
                        {(f.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 4)}
                      </span>
                    )}
                    <span className="truncate" title={f.name}>{f.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setComposeFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="w-6 h-6 flex items-center justify-center rounded hover:bg-[var(--apex-control-hover-bg)] hover:text-red-500 shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {(replyTo || editingMsg) && (
          <div className="mb-2 flex items-center justify-between text-[11px] text-[#9A9A9A]">
            <span className="truncate">
              {editingMsg
                ? 'Editing message'
                : `Reply to ${users.find((u) => u.id === replyTo?.senderId)?.name || replyTo?.senderName || 'User'}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                if (editingMsg) {
                  setEditingMsg(null);
                  setInput('');
                }
              }}
              className="w-6 h-6 flex items-center justify-center rounded hover:bg-[var(--apex-control-hover-bg)]"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <div className="flex items-center space-x-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length > 0) setComposeFiles((prev) => [...prev, ...files]);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="apex-icon-btn"
            title="Attach"
          >
            <Paperclip size={18} />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Your message..."
            className="flex-1 h-[30px] px-3 border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] rounded-[4px] text-[12px] focus:outline-none focus:border-[var(--apex-control-hover-border)]"
          />
          <button
            type="submit"
            disabled={isSending || (!input.trim() && composeFiles.length === 0)}
            className="apex-icon-btn"
            title="Send"
          >
            <Send size={17} />
          </button>
        </div>
      </form>

      {/* Members Modal (TaskChatPane.xaml:134-202) */}
      {showMembers && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-[340px] max-h-[80vh] bg-[var(--apex-control-bg)] border border-[var(--apex-popup-border)] rounded-[4px] p-4 flex flex-col">
            <div className="text-[14px] font-semibold mb-2.5">Members</div>
            <div className="mb-2.5">
              <ApexTextBox value={memberSearch} onChange={setMemberSearch} isSearch hint="Search" className="w-full" />
            </div>
            <div className="flex-1 overflow-y-auto max-h-[300px] space-y-1.5 mb-3">
              {activeUsers
                .filter((u) => !memberSearch.trim() || u.name.toLowerCase().includes(memberSearch.toLowerCase()))
                .map((u) => {
                  const picked = pickedMemberIds.includes(u.id);
                  const isAdmin = adminMemberIds.includes(u.id);
                  return (
                    <div key={u.id} className="flex items-center justify-between space-x-2">
                      <label className="flex items-center space-x-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={picked}
                          onChange={(e) =>
                            setPickedMemberIds((prev) =>
                              e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                            )
                          }
                        />
                        <ApexUserCard size="sm" avatar={u.avatar} name={u.name} initials={u.initials} color={u.color} />
                      </label>
                      <label className="flex items-center space-x-1 text-[11px] shrink-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isAdmin}
                          onChange={(e) =>
                            setAdminMemberIds((prev) =>
                              e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                            )
                          }
                        />
                        <span>Admin</span>
                      </label>
                    </div>
                  );
                })}
            </div>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowMembers(false)}
                className="px-3 h-[30px] rounded-[4px] border border-[var(--apex-control-border)] text-[12px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveMembers}
                className="px-4 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] text-[12px] font-medium"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Forward Modal (TaskChatPane.xaml:203-268) */}
      {forwardMsg && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-[340px] max-h-[80vh] bg-[var(--apex-control-bg)] border border-[var(--apex-popup-border)] rounded-[4px] p-4 flex flex-col">
            <div className="text-[14px] font-semibold mb-2.5">Share / Forward</div>
            <div className="mb-2">
              <ApexTextBox value={forwardNote} onChange={setForwardNote} hint="Add a message" className="w-full" />
            </div>
            <div className="mb-2.5">
              <ApexTextBox value={forwardSearch} onChange={setForwardSearch} isSearch hint="Search" className="w-full" />
            </div>
            <div className="flex-1 overflow-y-auto max-h-[260px] space-y-1.5 mb-3">
              {activeUsers
                .filter(
                  (u) =>
                    u.id !== currentUser.id &&
                    (!forwardSearch.trim() || u.name.toLowerCase().includes(forwardSearch.toLowerCase()))
                )
                .map((u) => (
                  <label key={u.id} className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={forwardUserIds.includes(u.id)}
                      onChange={(e) =>
                        setForwardUserIds((prev) =>
                          e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                        )
                      }
                    />
                    <ApexUserCard size="sm" avatar={u.avatar} name={u.name} initials={u.initials} color={u.color} />
                  </label>
                ))}
            </div>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setForwardMsg(null)}
                className="px-3 h-[30px] rounded-[4px] border border-[var(--apex-control-border)] text-[12px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={forwardUserIds.length === 0}
                onClick={handleConfirmForward}
                className="px-4 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] text-[12px] font-medium disabled:opacity-40"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal (TaskChatPane.xaml:269-305) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-[300px] bg-[var(--apex-control-bg)] border border-[var(--apex-popup-border)] rounded-[4px] p-4">
            <div className="text-[13px] font-semibold mb-3">Delete message?</div>
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3 h-[30px] rounded-[4px] border border-[var(--apex-control-border)] text-[12px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 h-[30px] rounded-[4px] bg-[#DC2626] text-white text-[12px] font-medium"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified In-App File Viewer Modal */}
      <ApexFileViewerModal
        items={viewerItems}
        index={viewerIndex}
        onChangeIndex={setViewerIndex}
      />
      </div>
    </div>
  );
};

interface TaskFilesDrawerProps {
  task: TaskItem | null;
  onClose: () => void;
}

export const TaskFilesDrawer: React.FC<TaskFilesDrawerProps> = ({ task, onClose }) => {
  const { currentUser, users, projects, appSettings, statusColors, markTaskRead, updateTaskStatus, initData, pushToast } = useAppStore();
  const [files, setFiles] = useState<TaskFileRow[]>([]);
  const [teams, setTeams] = useState<SetupTeam[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingUploads, setPendingUploads] = useState<
    Array<{ id: string; fileName: string; group: string; stage: string; pct: number; error?: string }>
  >([]);
  const [isDragging, setIsDragging] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!task) return;
    let cancelled = false;
    setLoading(true);
    setViewerIndex(null);
    markTaskRead(task.id, 'file');
    taskService.markTaskAsRead(currentUser.id, task.id, 'file').catch(() => {});
    setupService.fetchTeams().then((t) => { if (!cancelled) setTeams(t); }).catch(() => {});
    taskService
      .fetchTaskFiles(task.id)
      .then((rows) => { if (!cancelled) setFiles(rows); })
      .finally(() => { if (!cancelled) setLoading(false); });

    const supabase = getSupabase();
    const ch = supabase
      .channel(`task-files-${task.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'APEX_Task_File', filter: `task_id=eq.${task.id}` },
        async () => {
          const updated = await taskService.fetchTaskFiles(task.id).catch(() => null);
          if (!cancelled && updated) setFiles(updated);
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(ch);
    };
  }, [task?.id, currentUser.id]);

  const resolveUrl = useCallback((storageKey: string) => {
    if (!storageKey) return '';
    if (storageKey.startsWith('http://') || storageKey.startsWith('https://')) return storageKey;
    return storageService.getPublicUrl(BUCKETS.TASK_FILE, storageKey);
  }, []);

  const fileViewerItems = useMemo<ApexViewerItem[]>(() => {
    const items: ApexViewerItem[] = [];
    const seen = new Set<string>();
    files.forEach((f) => {
      const url = resolveUrl(f.storageKey);
      if (!url || seen.has(url)) return;
      seen.add(url);
      items.push({
        url,
        name: f.fileName || 'file',
        kind: classifyViewerKind(f.fileName || url),
      });
    });
    return items;
  }, [files, resolveUrl]);

  const openFileInViewer = (url: string, name?: string) => {
    const idx = fileViewerItems.findIndex((x) => x.url === url);
    if (idx >= 0) {
      setViewerIndex(idx);
      return;
    }
    const fallbackIdx = fileViewerItems.length;
    fileViewerItems.push({ url, name: name || 'file', kind: classifyViewerKind(name || url) });
    setViewerIndex(fallbackIdx);
  };

  if (!task) return null;

  const isComplete = task.status === 0;

  const handleDeleteFile = async (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    try {
      await taskService.deleteTaskFile(id);
    } catch (err) {
      console.error('Failed to delete task file:', err);
    }
  };

  const openNasFolder = async (isDrawing: boolean) => {
    let activeTeams = teams;
    if (activeTeams.length === 0) {
      activeTeams = await setupService.fetchTeams().catch(() => []);
      if (activeTeams.length > 0) setTeams(activeTeams);
    }
    const fullPath = buildTaskNasFolder({
      task,
      isDrawing,
      projects,
      users,
      teams: activeTeams,
      fallbackNasRoot: appSettings.nas_path,
      currentUser,
    });
    if (!fullPath) {
      pushToast('NAS Path', 'Team NAS path is empty in Setup.', 'error');
      return;
    }
    if (window.electronAPI?.openPath) {
      const err = await window.electronAPI.openPath(fullPath);
      if (err) pushToast('NAS Path', `${err} (${fullPath})`, 'error');
    } else {
      navigator.clipboard?.writeText(fullPath).catch(() => {});
      pushToast('NAS Path', `Copied path (Desktop app required to open): ${fullPath}`, 'info');
    }
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isComplete || uploading) return;
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length === 0) return;
    setUploading(true);
    const optimisticIds = dropped.map((f, idx) => ({
      id: `tmp-taskfile-${Date.now()}-${idx}`,
      fileName: f.name,
      group: 'Uploading',
      stage: 'uploading',
      pct: 0,
    }));
    // Show pending files IMMEDIATELY before waiting for Supabase / NAS sync
    setPendingUploads((prev) => [...optimisticIds, ...prev]);
    try {
      const res = await uploadTaskFilesWithWorkflow({
        task,
        files: dropped,
        currentUser,
        projects,
        users,
        teams,
        fallbackNasRoot: appSettings.nas_path,
        nasEnabled: appSettings.nas,
        existingFiles: files,
        updateTaskStatus,
        onFileProgress: (_f, idx, stage, pct, error) => {
          const targetId = optimisticIds[idx]?.id;
          if (!targetId) return;
          setPendingUploads((prev) =>
            prev.map((item) => (item.id === targetId ? { ...item, stage, pct, error } : item))
          );
        },
      });
      const updated = await taskService.fetchTaskFiles(task.id);
      setFiles(updated);
      // Remove completed rows; keep any errored ones visible with explicit error message
      setPendingUploads((prev) =>
        prev.filter((item) => !optimisticIds.some((o) => o.id === item.id) || item.stage === 'error')
      );
      if (res.errors.length > 0) {
        pushToast('Upload / NAS Warning', res.errors.join(' | '), 'error');
      } else {
        pushToast('Uploaded', `Uploaded ${res.count} file(s) to ${res.group}.`, 'success');
      }
    } catch (err: any) {
      console.error('Failed to upload dropped task files:', err);
      const msg = err?.message || 'Could not upload file(s).';
      setPendingUploads((prev) =>
        prev.map((item) =>
          optimisticIds.some((o) => o.id === item.id) ? { ...item, stage: 'error', error: msg } : item
        )
      );
      pushToast('Upload Failed', msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  // Group files by fileGroup
  const groupedFiles = files.reduce<Record<string, TaskFileRow[]>>((acc, f) => {
    const g = f.fileGroup || 'New';
    if (!acc[g]) acc[g] = [];
    acc[g].push(f);
    return acc;
  }, {});

  const projInfo = projects.find((p) => p.id === task.projectId);
  const groupColor = (g: string) => {
    const lower = g.trim().toLowerCase();
    if (lower.startsWith('recheck')) return getTaskStatusColor(4, statusColors);
    if (lower.startsWith('check')) return getTaskStatusColor(3, statusColors);
    if (lower.startsWith('new')) return getTaskStatusColor(1, statusColors);
    if (lower.startsWith('start')) return getTaskStatusColor(2, statusColors);
    if (lower.startsWith('complete')) return getTaskStatusColor(0, statusColors);
    if (lower.startsWith('hold')) return getTaskStatusColor(5, statusColors);
    if (lower === 'queue') return '#9CA3AF';
    return getTaskStatusColor(1, statusColors);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isComplete) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragging(false);
        }}
        onDrop={handleDropFiles}
        className={`relative w-[390px] h-full max-w-full bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] border-l ${
          isDragging ? 'border-[var(--apex-theme-action-bg)] ring-2 ring-[var(--apex-theme-action-bg)]/30' : 'border-[var(--apex-base-border)]'
        } flex flex-col p-4`}
      >
      {/* Header (Dialog.xaml:616-640, Add File hidden — drag & drop to upload) */}
      <div className="flex items-center justify-between mb-2 shrink-0">
        <div className="text-[15px] font-semibold">Files {uploading ? '(Uploading...)' : ''}</div>
        <button
          type="button"
          onClick={onClose}
          className="apex-icon-btn"
          title="Close"
        >
          <X size={18} />
        </button>
      </div>

      {/* Action buttons right-aligned (Dialog.xaml:641-657) */}
      <div className="flex items-center justify-end space-x-2 mb-2 shrink-0">
        <button
          type="button"
          onClick={() => openNasFolder(false)}
          className="h-[28px] px-3 rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)] text-[12px] text-[var(--apex-control-fg)]"
        >
          Open Markup
        </button>
        <button
          type="button"
          onClick={() => openNasFolder(true)}
          className="h-[28px] px-3 rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)] text-[12px] text-[var(--apex-control-fg)]"
        >
          Open Drawing
        </button>
      </div>

      {/* Project & Task info (Dialog.xaml:658-669) */}
      <div className="mb-3 shrink-0 space-y-0.5">
        <div className="text-[12px] font-semibold truncate">{projInfo?.key || task.projectKey || '-'}</div>
        <div className="text-[12px] break-words text-[var(--apex-base-fg)]">{task.name || '-'}</div>
      </div>

      {/* Grouped File List (Dialog.xaml:670-765) */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
        {pendingUploads.length > 0 && (
          <div className="mb-2 space-y-1">
            {pendingUploads.map((p) => (
              <div
                key={p.id}
                className="px-2 py-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/50 space-y-1 text-[11px]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-medium">{p.fileName}</span>
                  {p.stage === 'error' && (
                    <button
                      type="button"
                      onClick={() => setPendingUploads((prev) => prev.filter((x) => x.id !== p.id))}
                      className="text-[#9A9A9A] hover:text-red-500 shrink-0"
                      title="Dismiss"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                {p.stage !== 'error' && (
                  <div className="h-1 w-full rounded bg-gray-300 dark:bg-[#444] overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-150"
                      style={{ width: `${p.stage === 'syncing_db' || p.stage === 'syncing_nas' ? 100 : Math.max(8, p.pct)}%` }}
                    />
                  </div>
                )}
                <div className={`text-[10px] ${p.stage === 'error' ? 'text-red-500 font-medium' : 'text-[#9A9A9A]'}`}>
                  {p.stage === 'uploading' && `Uploading ${p.pct}%...`}
                  {p.stage === 'syncing_db' && 'Saving to database...'}
                  {p.stage === 'syncing_nas' && 'Copying to NAS...'}
                  {p.stage === 'done' && 'Done'}
                  {p.stage === 'error' && `Failed: ${p.error || 'Error'}`}
                </div>
              </div>
            ))}
          </div>
        )}
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <ApexDotsLoader dotSize={8} />
          </div>
        ) : files.length === 0 && pendingUploads.length === 0 ? (
          <div className="text-center text-xs text-[#9A9A9A] py-8">No files attached.</div>
        ) : (
          Object.entries(groupedFiles).map(([grp, list]) => (
            <div key={grp} className="mb-2">
              <div
                className="text-[12px] font-semibold py-1"
                style={{ color: groupColor(grp) }}
              >
                {grp}
              </div>
              <div className="space-y-0.5">
                {list.map((f) => {
                  const url = resolveUrl(f.storageKey);
                  return (
                    <div
                      key={f.id}
                      className="group flex items-center justify-between py-1 px-1 rounded-[4px] hover:bg-[var(--apex-control-hover-bg)] text-[12px] gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => url && openFileInViewer(url, f.fileName)}
                        disabled={!url}
                        title={f.fileName}
                        className="flex-1 min-w-0 text-left truncate cursor-pointer hover:underline text-[var(--apex-base-fg)]"
                      >
                        {f.fileName}
                      </button>
                      <div className="flex items-center space-x-0.5 shrink-0">
                        {url && (
                          <a
                            href={url}
                            download={f.fileName}
                            onClick={(e) => e.stopPropagation()}
                            className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded flex items-center justify-center text-[#9A9A9A] hover:text-[var(--apex-base-fg)] transition-opacity"
                            title="Download"
                          >
                            <Download size={13} />
                          </a>
                        )}
                        {!isComplete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(f.id)}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#9A9A9A] hover:text-red-500"
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <ApexFileViewerModal
        items={fileViewerItems}
        index={viewerIndex}
        onChangeIndex={setViewerIndex}
      />
      </div>
    </div>
  );
};

interface CompleteTaskDialogProps {
  task: TaskItem | null;
  onClose: () => void;
  onConfirm: (comment: string) => void;
}

export const CompleteTaskDialog: React.FC<CompleteTaskDialogProps> = ({ task, onClose, onConfirm }) => {
  const { currentUser, users, pushToast } = useAppStore();
  const [comment, setComment] = useState('Very good!');
  const [otApproved, setOtApproved] = useState(false);
  const [qaLevel, setQaLevel] = useState<QaMissLevel>('none');
  const [loadingPoint, setLoadingPoint] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const assignee = task?.assignedToId ? users.find((u) => u.id === task.assignedToId) : undefined;
  const requiresModelingPoint = Boolean(task && isModelingTeam(assignee?.team));

  const planHours = Number(task?.hoursPlanned || 0);
  const actualHours = Number(task?.hoursComplete || 0);
  const autoTimeline = useMemo(() => computeTimelinePoint(planHours, actualHours), [planHours, actualHours]);
  const otPoint = otApproved ? 3 : 0;
  const qaPoint = qaLevelToPoint(qaLevel);
  const totalPoint = autoTimeline.point + otPoint + qaPoint;

  useEffect(() => {
    if (!task) return;
    setComment(task.reviewComment?.trim() ? task.reviewComment : 'Very good!');
    setOtApproved(false);
    setQaLevel('none');
    if (!requiresModelingPoint) return;
    let cancelled = false;
    setLoadingPoint(true);
    taskPointService
      .fetchPoint(task.id)
      .then((rec) => {
        if (cancelled || !rec) return;
        setOtApproved(rec.otApproved);
        setQaLevel(rec.qaLevel);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPoint(false);
      });
    return () => {
      cancelled = true;
    };
  }, [task?.id, requiresModelingPoint]);

  if (!task) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
      <div className={`bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-4 ${requiresModelingPoint ? 'w-[420px]' : 'w-[400px]'} max-w-[94vw] text-[#1F1F1F] dark:text-[#F3F3F3]`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <CheckCircle2 size={18} className="text-green-700 dark:text-green-400" />
            <h3 className="text-[14px] font-semibold">
              Complete Task{requiresModelingPoint ? ' · MODELLING Point' : ''}
            </h3>
          </div>
          <button
            disabled={isSaving}
            onClick={onClose}
            className="text-[#9A9A9A] hover:text-[#1F1F1F] dark:hover:text-white disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        <p className="text-xs text-[#9A9A9A] mb-3">
          Task: <span className="font-semibold text-[#1F1F1F] dark:text-[#F3F3F3]">{task.name}</span>
        </p>

        {requiresModelingPoint && (
          <div className="mb-3 p-3 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/60 space-y-2.5 text-[12px]">
            {/* Auto Timeline info */}
            <div className="flex items-center justify-between pb-2 border-b border-[var(--apex-base-border)]">
              <div className="leading-tight">
                <div className="text-[11px] font-semibold">Timeline (Auto)</div>
                <div className="text-[10px] text-[#9A9A9A]">
                  Plan {planHours}h · Done {actualHours}h
                  {planHours > 0 && actualHours > 0
                    ? ` (${autoTimeline.deltaPct >= 0 ? `-${autoTimeline.deltaPct}% faster` : `+${Math.abs(autoTimeline.deltaPct)}% slower`})`
                    : ''}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                  autoTimeline.point > 0
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : autoTimeline.point < 0
                    ? 'bg-red-500/15 text-red-600'
                    : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                }`}
              >
                {autoTimeline.point > 0 ? `+${autoTimeline.point}` : autoTimeline.point}
              </span>
            </div>

            {/* OT Checkbox (unlocked) */}
            <label className="flex items-center justify-between cursor-pointer py-0.5">
              <span className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={otApproved}
                  disabled={loadingPoint || isSaving}
                  onChange={(e) => setOtApproved(e.target.checked)}
                  className="w-4 h-4"
                />
                <span className="text-[12px]">OT approved (after 18h)</span>
              </span>
              <span className={`text-[11px] font-semibold ${otPoint > 0 ? 'text-emerald-600' : 'text-[#9A9A9A]'}`}>
                {otPoint > 0 ? '+3' : '0'}
              </span>
            </label>

            {/* QA Miss (2 radio-style checkboxes, unlocked) */}
            <div className="pt-1 border-t border-[var(--apex-base-border)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold">QA check missing</span>
                <span className={`font-semibold ${qaPoint < 0 ? 'text-red-600' : 'text-[#9A9A9A]'}`}>
                  {qaPoint}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qaLevel === 'minor'}
                    disabled={loadingPoint || isSaving}
                    onChange={() => setQaLevel(qaLevel === 'minor' ? 'none' : 'minor')}
                    className="w-3.5 h-3.5"
                  />
                  <span>Minor (-1)</span>
                </label>
                <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qaLevel === 'major'}
                    disabled={loadingPoint || isSaving}
                    onChange={() => setQaLevel(qaLevel === 'major' ? 'none' : 'major')}
                    className="w-3.5 h-3.5"
                  />
                  <span>Major (-2)</span>
                </label>
              </div>
            </div>

            {/* Total Point Summary */}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--apex-base-border)]">
              <span className="text-[11px] font-semibold">Total Point</span>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[12px] ${
                  totalPoint > 0
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                    : totalPoint < 0
                    ? 'bg-red-500/20 text-red-700 dark:text-red-400'
                    : 'bg-slate-500/20'
                }`}
              >
                {totalPoint > 0 ? `+${totalPoint}` : totalPoint}
              </span>
            </div>
          </div>
        )}

        <label className="block text-[11px] font-medium mb-1">Review Comment</label>
        <textarea
          value={comment}
          disabled={isSaving}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          className="w-full p-2 bg-white dark:bg-[#2A2A2A] border border-[#EDEDED] dark:border-[#1F1F1F] rounded-[4px] text-[12px] focus:outline-none resize-none mb-4 disabled:opacity-50"
        />

        <div className="flex justify-end space-x-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 h-[30px] rounded-[4px] border border-[#EDEDED] dark:border-[#4E4E4E] text-[12px] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loadingPoint || isSaving}
            onClick={async () => {
              if (!requiresModelingPoint) {
                onConfirm(comment.trim() || 'Very good!');
                onClose();
                return;
              }
              setIsSaving(true);
              try {
                await taskPointService.savePoint({
                  taskId: task.id,
                  userId: task.assignedToId,
                  team: assignee?.team,
                  planHours,
                  actualHours,
                  otApproved,
                  qaLevel,
                  scoredById: currentUser.id,
                });
                pushToast('Saved', `Point saved (${totalPoint > 0 ? `+${totalPoint}` : totalPoint}) & completing task.`, 'success');
                onConfirm(comment.trim() || 'Very good!');
                onClose();
              } catch (err: any) {
                pushToast('Error', err?.message || 'Could not save task point.', 'error');
              } finally {
                setIsSaving(false);
              }
            }}
            className="px-5 h-[30px] rounded-[4px] bg-[#15803D] hover:bg-[#166534] text-white text-[12px] font-medium disabled:opacity-40"
          >
            {isSaving ? 'Saving...' : requiresModelingPoint ? 'Save & Complete' : 'Complete'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ShareTaskDialogProps {
  task: TaskItem | null;
  onClose: () => void;
}

export const ShareTaskDialog: React.FC<ShareTaskDialogProps> = ({ task, onClose }) => {
  const { users, currentUser, pushToast } = useAppStore();
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!task) return;
    const supabase = getSupabase();
    supabase
      .from('APEX_Task_Share')
      .select('user_id, is_read_only')
      .eq('task_id', task.id)
      .then(({ data }) => {
        if (data && data.length > 0) {
          setSelectedUserIds(data.map((r: any) => r.user_id).filter(Boolean));
          setReadOnly(Boolean(data[0].is_read_only));
        } else {
          setSelectedUserIds([]);
          setReadOnly(false);
        }
      });
  }, [task?.id]);

  if (!task) return null;

  const filteredUsers = users.filter(
    (u) =>
      (u.layout || '').toLowerCase() !== 'delete' &&
      u.id !== currentUser.id &&
      (!search.trim() ||
        u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()))
  );

  const handleSave = async () => {
    try {
      await taskService.saveTaskShares(task.id, selectedUserIds, currentUser.id, readOnly, message);
      for (const uid of selectedUserIds) {
        await notifyService.insertNotify({
          send_to_id: uid,
          create_by_id: currentUser.id,
          kind: 'share',
          title: `${currentUser.name} shared a task`,
          body: `[${task.projectKey}] ${task.name}${message ? ` · ${message}` : ''}`,
          task_id: task.id,
        });
      }
      pushToast('Task shared');
      onClose();
    } catch (err) {
      console.error('Failed to share task:', err);
      pushToast('Failed to share task');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
      <div className="bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border border-gray-200 dark:border-[#6A6A6A] p-5 w-[440px] max-w-[92vw]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <Share2 size={16} className="text-blue-600 dark:text-blue-400" />
            <h3 className="text-[14px] font-semibold text-black dark:text-white">Share Task</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-black dark:hover:text-white">
            <X size={16} />
          </button>
        </div>

        <div className="text-xs text-gray-600 dark:text-gray-300 mb-3 truncate">
          Task: <span className="font-semibold text-black dark:text-white">{task.name}</span>
        </div>

        <div className="relative mb-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user..."
            className="w-full h-[30px] pl-7 pr-2 border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#222] text-[#1F1F1F] dark:text-[#F3F3F3] rounded-[4px] text-xs focus:outline-none"
          />
          <Search size={13} className="absolute left-2 top-2 text-gray-400" />
        </div>

        <div className="border border-gray-200 dark:border-[#4E4E4E] rounded max-h-48 overflow-y-auto p-2 space-y-1.5 mb-3 text-xs">
          {filteredUsers.map((u) => {
            const checked = selectedUserIds.includes(u.id);
            return (
              <label key={u.id} className="flex items-center space-x-2 cursor-pointer py-0.5 hover:bg-gray-100 dark:hover:bg-[#3A3A3A] rounded px-1">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setSelectedUserIds(
                      checked ? selectedUserIds.filter((x) => x !== u.id) : [...selectedUserIds, u.id]
                    )
                  }
                  className="w-3.5 h-3.5 rounded border-gray-400 dark:border-[#6A6A6A]"
                />
                <span className="truncate font-medium text-gray-800 dark:text-gray-100">{u.name}</span>
                <span className="text-[10px] text-gray-400 ml-auto">{u.team}</span>
              </label>
            );
          })}
        </div>

        <label className="flex items-center space-x-2 text-xs mb-3 cursor-pointer">
          <input
            type="checkbox"
            checked={readOnly}
            onChange={(e) => setReadOnly(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-gray-400 text-black"
          />
          <span>Read Only</span>
        </label>

        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Message (optional)"
          className="w-full h-[30px] px-2.5 border border-gray-300 rounded-[4px] text-xs mb-4 focus:outline-none"
        />

        <div className="flex justify-end space-x-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-[30px] rounded-[4px] border border-gray-300 text-xs text-gray-700 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-xs font-medium transition-colors"
          >
            Share
          </button>
        </div>
      </div>
    </div>
  );
};

interface ProgressPopupDialogProps {
  task: TaskItem | null;
  onClose: () => void;
}

export const ProgressPopupDialog: React.FC<ProgressPopupDialogProps> = ({ task, onClose }) => {
  const { currentUser, initData } = useAppStore();
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (task) setVal(task.progress ?? 0);
  }, [task?.id]);

  if (!task) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
      <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-3 w-[280px] text-[#1F1F1F] dark:text-[#F3F3F3]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[13px] font-semibold">Progress</h3>
          <button onClick={onClose} className="text-[#9A9A9A] hover:text-[#1F1F1F] dark:hover:text-white">
            <X size={15} />
          </button>
        </div>
        <div className="flex items-center space-x-2 mb-3">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={val}
            onChange={(e) => setVal(Number(e.target.value))}
            className="flex-1 accent-blue-600"
          />
          <input
            type="number"
            min={0}
            max={100}
            value={val}
            onChange={(e) => setVal(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
            className="w-[56px] h-[30px] px-1.5 text-center border border-[#EDEDED] dark:border-[#1F1F1F] bg-white dark:bg-[#2A2A2A] rounded-[4px] text-xs"
          />
        </div>
        <div className="flex justify-end space-x-2">
          <button onClick={onClose} className="px-3 h-[30px] rounded-[4px] border border-[#EDEDED] dark:border-[#4E4E4E] text-xs hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E]">
            Cancel
          </button>
          <button
            onClick={async () => {
              await taskService.updateTaskProgress(task.id, val, currentUser.id);
              useAppStore.setState((s) => ({
                tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, progress: val } : t)),
              }));
              onClose();
            }}
            className="px-4 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-xs font-medium transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
};

interface PerformancePopupDialogProps {
  task: TaskItem | null;
  onClose: () => void;
}

export const PerformancePopupDialog: React.FC<PerformancePopupDialogProps> = ({ task, onClose }) => {
  const { currentUser, users, pushToast } = useAppStore();
  const [comment, setComment] = useState('');
  const [canEditComment, setCanEditComment] = useState(false);

  // Modeling-only task points (OT + QA radio checkboxes + auto timeline)
  const assignee = task?.assignedToId ? users.find((u) => u.id === task.assignedToId) : undefined;
  const isModeling = Boolean(task && isModelingTeam(assignee?.team));
  const [otApproved, setOtApproved] = useState(false);
  const [qaLevel, setQaLevel] = useState<QaMissLevel>('none');
  const [isScored, setIsScored] = useState(false);
  const [savingPoint, setSavingPoint] = useState(false);

  const planHours = Number(task?.hoursPlanned || 0);
  const actualHours = Number(task?.hoursComplete || 0);
  const autoTimeline = useMemo(() => computeTimelinePoint(planHours, actualHours), [planHours, actualHours]);
  const otPoint = otApproved ? 3 : 0;
  const qaPoint = qaLevelToPoint(qaLevel);
  const totalPoint = autoTimeline.point + otPoint + qaPoint;

  useEffect(() => {
    if (!task) return;
    setComment(task.reviewComment || '');
    setCanEditComment(false);
    if (!isModeling) return;
    let cancelled = false;
    taskPointService
      .fetchPoint(task.id)
      .then((rec) => {
        if (cancelled) return;
        if (rec) {
          setOtApproved(rec.otApproved);
          setQaLevel(rec.qaLevel);
          setIsScored(rec.isScored);
        } else {
          setOtApproved(false);
          setQaLevel('none');
          setIsScored(false);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [task?.id, isModeling]);

  if (!task) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
      <div className={`bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-4 ${isModeling ? 'w-[420px]' : 'w-[400px]'} max-w-[94vw] text-[#1F1F1F] dark:text-[#F3F3F3]`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <CheckCircle2 size={18} className="text-green-700 dark:text-green-400" />
            <h3 className="text-[14px] font-semibold">
              Performance Review{isModeling ? ' · MODELLING Point' : ''}
            </h3>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15 text-[#9A9A9A] font-medium">
              Locked
            </span>
          </div>
          <button onClick={onClose} className="text-[#9A9A9A] hover:text-[#1F1F1F] dark:hover:text-white">
            <X size={16} />
          </button>
        </div>

        <p className="text-xs text-[#9A9A9A] mb-3">
          Task: <span className="font-semibold text-[#1F1F1F] dark:text-[#F3F3F3]">{task.name}</span>
        </p>

        {isModeling && (
          <div className="mb-3 p-3 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/60 space-y-2.5 text-[12px] opacity-90">
            {/* Auto Timeline info */}
            <div className="flex items-center justify-between pb-2 border-b border-[var(--apex-base-border)]">
              <div className="leading-tight">
                <div className="text-[11px] font-semibold">Timeline (Auto)</div>
                <div className="text-[10px] text-[#9A9A9A]">
                  Plan {planHours}h · Done {actualHours}h
                  {planHours > 0 && actualHours > 0
                    ? ` (${autoTimeline.deltaPct >= 0 ? `-${autoTimeline.deltaPct}% faster` : `+${Math.abs(autoTimeline.deltaPct)}% slower`})`
                    : ''}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                  autoTimeline.point > 0
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : autoTimeline.point < 0
                    ? 'bg-red-500/15 text-red-600'
                    : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                }`}
              >
                {autoTimeline.point > 0 ? `+${autoTimeline.point}` : autoTimeline.point}
              </span>
            </div>

            {/* OT Checkbox (locked view) */}
            <label className="flex items-center justify-between py-0.5">
              <span className="flex items-center space-x-2">
                <input type="checkbox" checked={otApproved} disabled className="w-4 h-4" />
                <span className="text-[12px]">OT approved (after 18h)</span>
              </span>
              <span className={`text-[11px] font-semibold ${otPoint > 0 ? 'text-emerald-600' : 'text-[#9A9A9A]'}`}>
                {otPoint > 0 ? '+3' : '0'}
              </span>
            </label>

            {/* QA Miss (locked view) */}
            <div className="pt-1 border-t border-[var(--apex-base-border)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold">QA check missing</span>
                <span className={`font-semibold ${qaPoint < 0 ? 'text-red-600' : 'text-[#9A9A9A]'}`}>
                  {qaPoint}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center space-x-1.5 text-[11px]">
                  <input type="checkbox" checked={qaLevel === 'minor'} disabled className="w-3.5 h-3.5" />
                  <span>Minor (-1)</span>
                </label>
                <label className="flex items-center space-x-1.5 text-[11px]">
                  <input type="checkbox" checked={qaLevel === 'major'} disabled className="w-3.5 h-3.5" />
                  <span>Major (-2)</span>
                </label>
              </div>
            </div>

            {/* Total Point Summary */}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--apex-base-border)]">
              <span className="text-[11px] font-semibold">
                Total Point {isScored && <span className="text-emerald-600 font-normal">(Scored)</span>}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[12px] ${
                  totalPoint > 0
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                    : totalPoint < 0
                    ? 'bg-red-500/20 text-red-700 dark:text-red-400'
                    : 'bg-slate-500/20'
                }`}
              >
                {totalPoint > 0 ? `+${totalPoint}` : totalPoint}
              </span>
            </div>
          </div>
        )}

        <label className="block text-[11px] font-medium mb-1">Review Comment</label>
        <textarea
          value={comment}
          disabled
          rows={3}
          className="w-full p-2 bg-[#E6E6E6] dark:bg-[#323232] text-[#9A9A9A] dark:text-[#8A8A8A] border border-[#EDEDED] dark:border-[#1F1F1F] rounded-[4px] text-[12px] focus:outline-none resize-none mb-4"
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 h-[30px] rounded-[4px] border border-[#EDEDED] dark:border-[#4E4E4E] text-[12px] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

interface TaskActionMenuProps {
  task: TaskItem;
  onClose: () => void;
  onEdit: (task: TaskItem) => void;
  onShare: (task: TaskItem) => void;
  onDuplicate: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
}

export const TaskActionMenu: React.FC<TaskActionMenuProps> = ({
  task,
  onClose,
  onEdit,
  onShare,
  onDuplicate,
  onDelete,
}) => {
  const { currentUser, can, isAdminApp } = useAppStore();
  const caps = getTaskCapabilities(
    task,
    currentUser.id,
    can('interact'),
    can('can_assign') || isEngineerTeam(currentUser.team),
    isAdminApp(),
    can('can_purge'),
    can('can_edit_task_20m')
  );

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute right-0 top-6 z-50 min-w-[120px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-1 text-[12px] text-[#1F1F1F] dark:text-[#F3F3F3]">
        {caps.canEdit && (
          <button
            onClick={() => {
              onEdit(task);
              onClose();
            }}
            className="w-full h-[30px] px-2 text-left rounded-[4px] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] flex items-center space-x-2"
          >
            <Edit3 size={13} className="text-[#9A9A9A]" />
            <span>Edit</span>
          </button>
        )}
        {caps.canShare && (
          <button
            onClick={() => {
              onShare(task);
              onClose();
            }}
            className="w-full h-[30px] px-2 text-left rounded-[4px] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] flex items-center space-x-2"
          >
            <Share2 size={13} className="text-blue-600 dark:text-blue-400" />
            <span>Share</span>
          </button>
        )}
        {caps.canDuplicate && (
          <button
            onClick={() => {
              onDuplicate(task);
              onClose();
            }}
            className="w-full h-[30px] px-2 text-left rounded-[4px] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] flex items-center space-x-2"
          >
            <Copy size={13} className="text-[#9A9A9A]" />
            <span>Duplicate</span>
          </button>
        )}
        {caps.canDelete && (
          <>
            <div className="my-1 border-t border-[var(--apex-base-border)]" />
            <button
              onClick={() => {
                onDelete(task);
                onClose();
              }}
              className="w-full h-[30px] px-2 text-left rounded-[4px] hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 flex items-center space-x-2"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          </>
        )}
      </div>
    </>
  );
};

interface TaskActionButtonsProps {
  task: TaskItem;
  onOpenChat: (task: TaskItem) => void;
  onOpenFiles: (task: TaskItem) => void;
  onOpenComplete: (task: TaskItem) => void;
  onEdit?: (task: TaskItem) => void;
  onShare: (task: TaskItem) => void;
  onDuplicate?: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
  splitLayout?: boolean;
}

export const TaskActionButtons: React.FC<TaskActionButtonsProps> = ({
  task,
  onOpenChat,
  onOpenFiles,
  onOpenComplete,
  onEdit,
  onShare,
  onDuplicate,
  onDelete,
  splitLayout = false,
}) => {
  const { currentUser, can, isAdminApp, updateTaskStatus, toggleTaskLike, toggleTaskHold } = useAppStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const caps = getTaskCapabilities(
    task,
    currentUser.id,
    can('interact'),
    can('can_assign') || isEngineerTeam(currentUser.team),
    isAdminApp(),
    can('can_purge'),
    can('can_edit_task_20m')
  );

  const statusButtons = (
    <>
      {caps.showLike && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleTaskLike(task.id, 'like');
          }}
          className="apex-icon-btn nodrag"
          style={task.hasLike ? { color: '#2563EB' } : undefined}
          title="Like"
        >
          <ThumbsUp size={16} />
        </button>
      )}
      {caps.showStart && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updateTaskStatus(task.id, TASK_STATUS.START);
          }}
          className="apex-icon-btn nodrag"
          style={{ color: '#7E22CE' }}
          title="Start"
        >
          <Play size={16} className="fill-current" />
        </button>
      )}
      {caps.showCheck && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updateTaskStatus(task.id, TASK_STATUS.CHECKED);
          }}
          className="apex-icon-btn nodrag"
          style={{ color: '#C2410C' }}
          title="Checked"
        >
          <Check size={17} className="stroke-[2.5]" />
        </button>
      )}
      {caps.showRecheck && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updateTaskStatus(task.id, TASK_STATUS.RECHECKED);
          }}
          className="apex-icon-btn nodrag"
          style={{ color: '#1D4ED8' }}
          title="ReChecked"
        >
          <CheckCheck size={17} />
        </button>
      )}
      {caps.showComplete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenComplete(task);
          }}
          className="apex-icon-btn nodrag"
          style={{ color: '#15803D' }}
          title="Complete"
        >
          <CheckCircle2 size={17} />
        </button>
      )}
      {caps.showHold && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleTaskHold(task.id);
          }}
          className="apex-icon-btn nodrag"
          style={{ color: '#DC2626' }}
          title={caps.isHold ? 'Resume' : 'Hold'}
        >
          {caps.isHold ? <Play size={16} /> : <Pause size={16} />}
        </button>
      )}
    </>
  );

  const commButtons = (
    <>
      {caps.showChat && (
        <div className="relative inline-flex">
          <button
            type="button"
            disabled={caps.isHold}
            onClick={(e) => {
              e.stopPropagation();
              if (!caps.isHold) onOpenChat(task);
            }}
            className="apex-icon-btn nodrag"
            title="Message"
          >
            <MessageSquare size={16} />
          </button>
          {(task.chatCount ?? 0) > 0 && (
            <span className="pointer-events-none absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 bg-[#1D4ED8] text-white text-[8px] font-bold rounded-full flex items-center justify-center">
              {task.chatCount}
            </span>
          )}
        </div>
      )}
      {caps.showFiles && (
        <div className="relative inline-flex">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenFiles(task);
            }}
            className="apex-icon-btn nodrag"
            title="Files"
          >
            <Paperclip size={16} />
          </button>
          {(task.fileCount ?? 0) > 0 && (
            <span className="pointer-events-none absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 bg-[#C62828] text-white text-[8px] font-bold rounded-full flex items-center justify-center">
              {task.fileCount}
            </span>
          )}
        </div>
      )}
      {caps.showMenu && (
        <div className="relative inline-flex">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            className="apex-icon-btn nodrag"
            title="Menu"
          >
            <MoreVertical size={17} />
          </button>
          {menuOpen && (
            <TaskActionMenu
              task={task}
              onClose={() => setMenuOpen(false)}
              onEdit={(t) => onEdit?.(t)}
              onShare={(t) => onShare(t)}
              onDuplicate={(t) => onDuplicate?.(t)}
              onDelete={(t) => onDelete(t)}
            />
          )}
        </div>
      )}
    </>
  );

  if (splitLayout) {
    return (
      <div className="flex items-center justify-between w-full">
        <div className="flex items-center space-x-0.5">{statusButtons}</div>
        <div className="flex items-center space-x-0.5">{commButtons}</div>
      </div>
    );
  }

  return (
    <div className="flex items-center space-x-0.5">
      {statusButtons}
      {commButtons}
    </div>
  );
};
