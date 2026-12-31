import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  RotateCw,
  Plus,
  LayoutGrid,
  Table as TableIcon,
  Users,
  X,
  Paperclip,
  MessageSquare,
  Trash2,
  Upload,
  FileText,
  Film,
  Image as ImageIcon,
  ExternalLink,
  Send,
  Calendar,
  Lock,
  Pencil,
  Check,
  ChevronDown,
  Download,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import {
  rdService,
  RdRequest,
  RdFile,
  RdComment,
  RdMember,
  RdOption,
  RdCategory,
  RdPriority,
  RdStatus,
  RdMemberRole,
  RD_CATEGORIES,
  RD_PRIORITIES,
  RD_STATUSES,
  RD_TARGET_APPS,
} from '@/services/rdService';
import { notifyService } from '@/services/notifyService';
import { messageService, RoomFileItem } from '@/services/messageService';
import { taskService } from '@/services/taskService';
import { timesheetService } from '@/services/timesheetService';
import { TASK_STATUS, getTaskStatusName, getTaskStatusColor } from '@/utils/statusConstants';
import { TaskItem } from '@/types';
import { MessageView } from '@/components/messages/MessageView';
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

const isImageMime = (type: string, name: string) =>
  type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
const isVideoMime = (type: string, name: string) =>
  type.startsWith('video/') || /\.(mp4|webm|mov|avi|mkv)$/i.test(name);
const isPdfMime = (type: string, name: string) =>
  type === 'application/pdf' || /\.pdf$/i.test(name);

const formatFileSize = (bytes: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatDateShort = (iso?: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

export const RdView: React.FC = () => {
  const { currentUser, users, projects, can, isAdminApp, pushToast, activeRdRoomId: pendingRdRoomId, setActiveRdRoomId: setPendingRdRoomId, setActiveTab, setActiveChatTaskId, setActiveTaskAction, ensureTaskLoadedById, statusColors } = useAppStore();
  const [linkedTasks, setLinkedTasks] = useState<TaskItem[]>([]);

  const [requests, setRequests] = useState<RdRequest[]>([]);
  const [files, setFiles] = useState<RdFile[]>([]);
  const [comments, setComments] = useState<RdComment[]>([]);
  const [members, setMembers] = useState<RdMember[]>([]);
  const [rdOptions, setRdOptions] = useState<RdOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const categoryList = useMemo(() => {
    const rows = rdOptions.filter((o) => o.kind === 'category');
    return rows.length > 0
      ? rows.map((o) => ({ value: o.value as RdCategory, label: o.label, color: o.color || '#2563EB' }))
      : RD_CATEGORIES;
  }, [rdOptions]);

  const priorityList = useMemo(() => {
    const rows = rdOptions.filter((o) => o.kind === 'priority');
    return rows.length > 0
      ? rows.map((o) => ({ value: o.value as RdPriority, label: o.label, color: o.color || '#64748B' }))
      : RD_PRIORITIES;
  }, [rdOptions]);

  const targetAppList = useMemo(() => {
    const rows = rdOptions.filter((o) => o.kind === 'target_app');
    return rows.length > 0 ? rows.map((o) => o.label) : RD_TARGET_APPS;
  }, [rdOptions]);

  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine' | 'assigned'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // New Request Modal
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<RdCategory>('new');
  const [newPriority, setNewPriority] = useState<RdPriority>('medium');
  const [newTargetApp, setNewTargetApp] = useState<string>('APEX App');
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);
  const [isDraggingNew, setIsDraggingNew] = useState(false);
  const newFileInputRef = useRef<HTMLInputElement>(null);

  // Drag & Drop Kanban
  const [draggedReqId, setDraggedReqId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<RdStatus | null>(null);

  // Embedded real Chat Room (same MessageView as main Chat & Task Chat)
  const [activeRdRoomId, setActiveRdRoomId] = useState<string | null>(null);
  const [rdChatFiles, setRdChatFiles] = useState<RoomFileItem[]>([]);

  // Detail Drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [chatPendingFiles, setChatPendingFiles] = useState<File[]>([]);
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isUploadingMore, setIsUploadingMore] = useState(false);
  const [isDeletingReq, setIsDeletingReq] = useState(false);
  const detailFileInputRef = useRef<HTMLInputElement>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Manager Assignment Lock Draft
  const [draftAssigneeIds, setDraftAssigneeIds] = useState<string[]>([]);
  const [draftDueDate, setDraftDueDate] = useState<string>('');
  const [isAssignmentEditing, setIsAssignmentEditing] = useState(false);
  const [isAssigneeDropdownOpen, setIsAssigneeDropdownOpen] = useState(false);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const assigneeDropdownRef = useRef<HTMLDivElement>(null);

  // Preview Modal
  const [previewFile, setPreviewFile] = useState<RdFile | null>(null);

  // Members Modal
  const [isMembersOpen, setIsMembersOpen] = useState(false);
  const [addMemberUserId, setAddMemberUserId] = useState('');
  const [addMemberRole, setAddMemberRole] = useState<RdMemberRole>('handler');
  const [isSavingMember, setIsSavingMember] = useState(false);
  const [memberDraftRoles, setMemberDraftRoles] = useState<Record<string, RdMemberRole>>({});
  const [memberDraftDeletedIds, setMemberDraftDeletedIds] = useState<string[]>([]);
  const [isSavingAllMembers, setIsSavingAllMembers] = useState(false);

  useEffect(() => {
    if (isMembersOpen) {
      const init: Record<string, RdMemberRole> = {};
      members.forEach((m) => {
        init[m.userId] = m.role;
      });
      setMemberDraftRoles(init);
      setMemberDraftDeletedIds([]);
    }
  }, [isMembersOpen]);

  const hasMemberPermissionChanges = useMemo(() => {
    if (memberDraftDeletedIds.length > 0) return true;
    return members.some((m) => memberDraftRoles[m.userId] && memberDraftRoles[m.userId] !== m.role);
  }, [members, memberDraftRoles, memberDraftDeletedIds]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const memberRoleMap = useMemo(() => new Map(members.map((m) => [m.userId, m.role])), [members]);

  const myRdRole = memberRoleMap.get(currentUser.id);
  const isRdManager = isAdminApp() || can('can_setup') || myRdRole === 'manager';

  const canSeeRequest = useCallback(
    (r: RdRequest) =>
      isRdManager ||
      r.createdById === currentUser.id ||
      r.assigneeIds.includes(currentUser.id),
    [isRdManager, currentUser.id]
  );

  const canOpenDetails = useCallback(
    (r: RdRequest) =>
      isRdManager ||
      r.createdById === currentUser.id ||
      r.assigneeIds.includes(currentUser.id),
    [isRdManager, currentUser.id]
  );

  const canMoveStage = useCallback(
    (r: RdRequest) => isRdManager || r.assigneeIds.includes(currentUser.id),
    [isRdManager, currentUser.id]
  );

  const loadAll = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      const [reqs, fls, cmts, mems, opts] = await Promise.all([
        rdService.fetchRequests(),
        rdService.fetchFiles(),
        rdService.fetchComments(),
        rdService.fetchMembers(),
        rdService.fetchOptions().catch(() => [] as RdOption[]),
      ]);
      setRequests(reqs);
      setFiles(fls);
      setComments(cmts);
      setMembers(mems);
      if (opts.length > 0) setRdOptions(opts);
    } catch (err) {
      console.error('Failed to load R&D data:', err);
      pushToast('Error', 'Could not load R&D requests.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  const rdDeepLinkRefetchRef = useRef<string | null>(null);

  // Open the matching R&D order drawer when navigated from an R&D notification (refetch once if newly created)
  useEffect(() => {
    if (!pendingRdRoomId) {
      rdDeepLinkRefetchRef.current = null;
      return;
    }
    const match = requests.find((r) => r.chatRoomId === pendingRdRoomId);
    if (match) {
      setSelectedId(match.id);
      setPendingRdRoomId(null);
      rdDeepLinkRefetchRef.current = null;
    } else if (rdDeepLinkRefetchRef.current !== pendingRdRoomId) {
      rdDeepLinkRefetchRef.current = pendingRdRoomId;
      loadAll(false);
    }
  }, [pendingRdRoomId, requests, setPendingRdRoomId, loadAll]);

  useEffect(() => {
    const supabase = getSupabase();
    const ch = supabase
      .channel('rd-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_RD_Request' }, () => loadAll(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_RD_File' }, () => loadAll(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_RD_Comment' }, () => loadAll(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_RD_Member' }, () => loadAll(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_RD_Option' }, () => loadAll(false))
      .subscribe();
  return () => {
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  const filesByReq = useMemo(() => {
    const m = new Map<string, RdFile[]>();
    files.forEach((f) => {
      const arr = m.get(f.requestId) || [];
      arr.push(f);
      m.set(f.requestId, arr);
    });
    return m;
  }, [files]);

  const commentsByReq = useMemo(() => {
    const m = new Map<string, RdComment[]>();
    comments.forEach((c) => {
      const arr = m.get(c.requestId) || [];
      arr.push(c);
      m.set(c.requestId, arr);
    });
    return m;
  }, [comments]);

  const visibleRequests = useMemo(
    () => requests.filter((r) => canSeeRequest(r)),
    [requests, canSeeRequest]
  );

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return visibleRequests.filter((r) => {
      const isMine = r.createdById === currentUser.id;
      const isAssigned = r.assigneeIds.includes(currentUser.id);
      if (scopeFilter === 'mine' && !isMine) return false;
      if (scopeFilter === 'assigned' && !isAssigned) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (priorityFilter !== 'all' && r.priority !== priorityFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.code} ${r.title} ${r.description} ${r.targetApp}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [visibleRequests, currentUser.id, scopeFilter, categoryFilter, priorityFilter, statusFilter, searchTerm]);

  const stats = useMemo(
    () => ({
      total: visibleRequests.length,
      new: visibleRequests.filter((r) => r.status === 'new').length,
      inProgress: visibleRequests.filter((r) => r.status === 'in_progress').length,
      review: visibleRequests.filter((r) => r.status === 'review').length,
      done: visibleRequests.filter((r) => r.status === 'done').length,
      urgent: visibleRequests.filter((r) => r.priority === 'urgent' && r.status !== 'done' && r.status !== 'rejected').length,
    }),
    [visibleRequests]
  );

  const selectedRequest = useMemo(() => requests.find((r) => r.id === selectedId) || null, [requests, selectedId]);
  const selectedFiles = selectedRequest ? filesByReq.get(selectedRequest.id) || [] : [];
  const selectedInitialFiles = useMemo(() => selectedFiles.filter((f) => f.source !== 'chat'), [selectedFiles]);
  const selectedChatFiles = useMemo(() => selectedFiles.filter((f) => f.source === 'chat'), [selectedFiles]);
  const selectedComments = selectedRequest ? commentsByReq.get(selectedRequest.id) || [] : [];

  const chatFilesByCommentId = useMemo(() => {
    const m = new Map<string, RdFile[]>();
    selectedChatFiles.forEach((f) => {
      if (!f.commentId) return;
      const arr = m.get(f.commentId) || [];
      arr.push(f);
      m.set(f.commentId, arr);
    });
    return m;
  }, [selectedChatFiles]);

  // Sync assignment draft when switching selected request
  useEffect(() => {
    if (!selectedRequest) return;
    setDraftAssigneeIds(selectedRequest.assigneeIds || []);
    setDraftDueDate(selectedRequest.dueDate ? selectedRequest.dueDate.slice(0, 10) : '');
    setIsAssignmentEditing(!selectedRequest.assignmentLocked && isRdManager);
    setIsAssigneeDropdownOpen(false);
    setChatPendingFiles([]);
    setCommentInput('');
  }, [selectedRequest?.id, selectedRequest?.assignmentLocked, isRdManager]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (!selectedRequest) return;
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedRequest?.id, selectedComments.length]);

  // Close assignee dropdown on outside click
  useEffect(() => {
    if (!isAssigneeDropdownOpen) return;
    const onDown = (e: PointerEvent) => {
      if (assigneeDropdownRef.current && !assigneeDropdownRef.current.contains(e.target as Node)) {
        setIsAssigneeDropdownOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
  return () => window.removeEventListener('pointerdown', onDown, true);
  }, [isAssigneeDropdownOpen]);

  const canEditSelected = (req: RdRequest) =>
    isRdManager || req.assigneeIds.includes(currentUser.id) || req.createdById === currentUser.id;

  // ONLY R&D members can be selected as assignees
  const rdMemberCandidates = useMemo(() => {
    const rdIds = new Set(members.map((m) => m.userId));
    return users
      .filter((u) => (u.layout || '').toLowerCase() !== 'delete' && rdIds.has(u.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, members]);

  const handleOpenRequest = (req: RdRequest) => {
    if (!canOpenDetails(req)) {
      pushToast('No Permission', 'Only the requester, assigned members, or R&D managers can open this order.', 'error');
      return;
    }
    setSelectedId(req.id);
  };

  const notifyRdUsers = async (recipientIds: string[], title: string, body: string) => {
    const unique = Array.from(new Set(recipientIds.filter((id) => id && id !== currentUser.id)));
    for (const uid of unique) {
      await notifyService
        .insertNotify({
          send_to_id: uid,
          create_by_id: currentUser.id,
          kind: 'rd',
          title,
          body,
        })
        .catch(() => {});
    }
  };

  const resetNewForm = () => {
    setNewTitle('');
    setNewDesc('');
    setNewCategory('new');
    setNewPriority('medium');
    setNewTargetApp('APEX App');
    setNewFiles([]);
  };

  const extractClipboardFiles = (clipboardData: DataTransfer | null | undefined): File[] => {
    if (!clipboardData) return [];
    const result: File[] = [];
    const items = Array.from(clipboardData.items || []);
    for (const item of items) {
      if (item.kind === 'file') {
        const raw = item.getAsFile();
        if (raw) {
          const ext = (raw.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
          const isGeneric = !raw.name || raw.name === 'image.png';
          const file = isGeneric
            ? new File([raw], `screenshot_${Date.now()}_${result.length + 1}.${ext}`, { type: raw.type || 'image/png' })
            : raw;
          result.push(file);
        }
      }
    }
    if (result.length === 0 && clipboardData.files?.length) {
      for (const raw of Array.from(clipboardData.files)) {
        const ext = (raw.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
        const isGeneric = !raw.name || raw.name === 'image.png';
        result.push(
          isGeneric
            ? new File([raw], `screenshot_${Date.now()}_${result.length + 1}.${ext}`, { type: raw.type || 'image/png' })
            : raw
        );
      }
    }
    return result;
  };

  // Ensure selected R&D request has a real APEX_Message_Room (identical architecture to Task Chat)
  useEffect(() => {
    if (!selectedRequest) {
      setActiveRdRoomId(null);
      setRdChatFiles([]);
      setLinkedTasks([]);
      return;
    }
    taskService
      .fetchTasksByRdRequest(selectedRequest.id)
      .then((rows) => setLinkedTasks(rows.filter((t) => !t.isDeleted)))
      .catch(() => setLinkedTasks([]));
    let cancelled = false;
    (async () => {
      try {
        const managerIds = members.filter((m) => m.role === 'manager').map((m) => m.userId);
        const memberIds = Array.from(
          new Set([
            selectedRequest.createdById,
            ...selectedRequest.assigneeIds,
            ...managerIds,
            currentUser.id,
          ].filter(Boolean))
        );
        const roomId = await messageService.openOrCreateRdRoom(
          selectedRequest.chatRoomId,
          `${selectedRequest.code} · ${selectedRequest.title}`,
          selectedRequest.createdById || currentUser.id,
          memberIds
        );
        if (!selectedRequest.chatRoomId && roomId) {
          await rdService.updateRequest(selectedRequest.id, { chatRoomId: roomId }).catch(() => {});
          if (!cancelled) {
            setRequests((prev) =>
              prev.map((r) => (r.id === selectedRequest.id ? { ...r, chatRoomId: roomId } : r))
            );
          }
        }
        if (!cancelled) {
          setActiveRdRoomId(roomId);
        }
      } catch (err) {
        console.error('Failed to open/create R&D chat room:', err);
      }
    })();
  return () => {
      cancelled = true;
    };
  }, [selectedRequest?.id, selectedRequest?.chatRoomId, currentUser.id]);

  // Global Ctrl+V paste listener only for New Request modal (MessageView handles its own Ctrl+V in details)
  useEffect(() => {
    if (!isNewOpen) return;
    const onGlobalPaste = (e: ClipboardEvent) => {
      const pasted = extractClipboardFiles(e.clipboardData);
      if (pasted.length === 0) return;
      e.preventDefault();
      setNewFiles((prev) => [...prev, ...pasted]);
      pushToast('Pasted', `Added ${pasted.length} file(s) from clipboard.`, 'info');
    };
    window.addEventListener('paste', onGlobalPaste);
  return () => window.removeEventListener('paste', onGlobalPaste);
  }, [isNewOpen, pushToast]);

  const renderUserCardOption = (opt: { value: string; label: string }) => {
    const u = userMap.get(opt.value);
    if (!u) return <span className="text-[12px] text-[#9A9A9A]">{opt.label}</span>;
    const rdRole = memberRoleMap.get(u.id);
  return (
      <div className="flex items-center space-x-2 min-w-0">
        <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={28} />
        <div className="min-w-0 leading-tight">
          <div className="text-[12px] font-medium truncate">
            {u.name}
            {rdRole ? <span className="ml-1 text-[10px] text-[#9A9A9A]">(R&D · {rdRole})</span> : null}
          </div>
          <div className="text-[10px] text-[#9A9A9A] truncate">{u.team || u.position || '-'}</div>
        </div>
      </div>
    );
  };

  const renderUserCardValue = (opt?: { value: string; label: string }) => {
    const u = opt?.value ? userMap.get(opt.value) : undefined;
    if (!u) return undefined;
  return (
      <div className="flex items-center space-x-1.5 min-w-0">
        <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={20} />
        <span className="truncate">{u.name}</span>
      </div>
    );
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDesc.trim() || newFiles.length === 0 || isSubmittingNew) {
      if (newFiles.length === 0) {
        pushToast('Validation', 'Please attach or paste at least one image, PDF, or video.', 'error');
      }
      return;
    }
    setIsSubmittingNew(true);
    try {
      const created = await rdService.createRequest({
        title: newTitle,
        description: newDesc,
        category: newCategory,
        priority: newPriority,
        targetApp: newTargetApp,
        createdById: currentUser.id,
        assignedToId: undefined,
        existingCount: requests.length,
      });

      const uploadErrors: string[] = [];
      for (let i = 0; i < newFiles.length; i++) {
        const f = newFiles[i];
        try {
          pushToast('Uploading', `(${i + 1}/${newFiles.length}) ${f.name}...`, 'info');
          await rdService.uploadFile(created.id, f, currentUser.id, 'initial');
        } catch (upErr: any) {
          uploadErrors.push(`${f.name}: ${upErr?.message || 'Upload failed'}`);
        }
      }
      if (uploadErrors.length > 0) {
        pushToast('Upload Error', uploadErrors.join(' | '), 'error');
      }

      const managerIds = members.filter((m) => m.role === 'manager').map((m) => m.userId);
      await notifyRdUsers(
        managerIds,
        `New R&D Request (${created.code})`,
        `${currentUser.name} submitted [${newCategory.toUpperCase()}] ${created.title}`
      );

      await loadAll(false);
      pushToast('Submitted', `R&D request ${created.code} created.`, 'success');
      resetNewForm();
      setIsNewOpen(false);
      setSelectedId(created.id);
    } catch (err: any) {
      console.error('Create R&D request failed:', err);
      pushToast('Error', err?.message || 'Could not create R&D request.', 'error');
    } finally {
      setIsSubmittingNew(false);
    }
  };

  const handleUpdateField = async (
    req: RdRequest,
    patch: Parameters<typeof rdService.updateRequest>[1],
    toastMsg?: string
  ) => {
    try {
      await rdService.updateRequest(req.id, patch);
      setRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, ...patch, chatRoomId: patch.chatRoomId === null ? undefined : patch.chatRoomId ?? r.chatRoomId, assignedToId: patch.assignedToId === null ? undefined : patch.assignedToId ?? r.assignedToId, dueDate: patch.dueDate === null ? undefined : patch.dueDate ?? r.dueDate, updatedAt: new Date().toISOString() } : r))
      );

      const recipients = [req.createdById, ...req.assigneeIds, ...(patch.assigneeIds || [])];
      if (patch.status && patch.status !== req.status) {
        if (patch.status === 'rejected') {
          // Soft-delete open linked tasks when R&D is rejected
          try {
            const existingRdTasks = await taskService.fetchTasksByRdRequest(req.id);
            const supabase = getSupabase();
            for (const tk of existingRdTasks) {
              if (!tk.isDeleted && tk.status !== TASK_STATUS.COMPLETE) {
                await supabase
                  .from('APEX_Task')
                  .update({ layout: 'delete', update_at: new Date().toISOString() })
                  .eq('id', tk.id);
              }
            }
            setLinkedTasks([]);
          } catch (err) {
            console.warn('Could not close rejected R&D tasks:', err);
          }
        }
        const stLabel = RD_STATUSES.find((s) => s.value === patch.status)?.label || patch.status;
        await notifyRdUsers(recipients, `R&D ${req.code} → ${stLabel}`, `${currentUser.name} moved "${req.title}" to ${stLabel}.`);
      }
      if (toastMsg) pushToast('Updated', toastMsg, 'success');
    } catch (err: any) {
      console.error('Update R&D request failed:', err);
      pushToast('Error', err?.message || 'Could not update request.', 'error');
    }
  };

  const handleSaveAssignmentLock = async () => {
    if (!selectedRequest || !isRdManager || isSavingAssignment) return;
    if (draftAssigneeIds.length === 0) {
      pushToast('Required', 'Please select at least one R&D member.', 'error');
      return;
    }
    if (!draftDueDate) {
      pushToast('Required', 'Please set a completion date.', 'error');
      return;
    }
    setIsSavingAssignment(true);
    try {
      const dueIso = new Date(`${draftDueDate}T17:30:00`).toISOString();
      const autoNextStatus: RdStatus | undefined =
        selectedRequest.status === 'new' || selectedRequest.status === 'triage'
          ? 'in_progress'
          : undefined;

      const patch: Parameters<typeof rdService.updateRequest>[1] = {
        assigneeIds: draftAssigneeIds,
        dueDate: dueIso,
        assignmentLocked: true,
        ...(autoNextStatus ? { status: autoNextStatus } : {}),
      };
      await rdService.updateRequest(selectedRequest.id, patch);

      const roomToSync = selectedRequest.chatRoomId || activeRdRoomId;
      if (roomToSync) {
        messageService.ensureRoomMembers(roomToSync, draftAssigneeIds).catch(() => {});
      }

      // Auto-sync Plan parent Task (manager -> manager) + Subtasks (manager -> each assignee)
      let syncedTaskCount = 0;
      try {
        const apexProj =
          projects.find((p) => (p.key || '').toUpperCase() === 'APEX' || p.layout === 'timesheet') ||
          projects.find((p) => (p.name || '').toUpperCase().includes('APEX'));
        const apexProjectId = apexProj?.id || '48551910-2a60-481c-b8dc-a9ee6a0e400f';
        const tsTypes = await timesheetService.fetchTimeSheetTypes().catch(() => []);
        const rdType = tsTypes.find((t) => (t.type || '').trim().toLowerCase() === 'r&d');
        const rdTypeId = rdType?.id || '79296596-657c-7490-ca5d-449f6de3cc9a';
        const nowIso = new Date().toISOString();
        const taskTitle = `${selectedRequest.code} · ${selectedRequest.title}`;
        const existing = await taskService.fetchTasksByRdRequest(selectedRequest.id);
        const liveExisting = existing.filter((t) => !t.isDeleted);

        let parentTask = liveExisting.find((t) => !t.parentId);
        let parentTaskId = parentTask?.id || '';
        if (!parentTaskId) {
          parentTaskId = await taskService.createTask({
            name: taskTitle,
            detail: selectedRequest.description || undefined,
            project_id: apexProjectId,
            timesheet_type_id: rdTypeId,
            rd_request_id: selectedRequest.id,
            assigned_by_id: currentUser.id,
            assigned_to_id: currentUser.id,
            create_by_id: currentUser.id,
            update_by_id: currentUser.id,
            planned_start: nowIso,
            planned_end: dueIso,
            status: TASK_STATUS.NEW,
          });
        } else {
          await taskService.updateTask(parentTaskId, {
            name: taskTitle,
            detail: selectedRequest.description || undefined,
            planned_end: dueIso,
            update_by_id: currentUser.id,
          });
        }

        const existingSubs = liveExisting.filter((t) => Boolean(t.parentId));
        const assigneeSet = new Set(draftAssigneeIds);
        const supabase = getSupabase();

        // Update existing or soft-delete removed assignees' incomplete subtasks
        for (const sub of existingSubs) {
          if (assigneeSet.has(sub.assignedToId || '')) {
            await taskService.updateTask(sub.id, {
              name: taskTitle,
              detail: selectedRequest.description || undefined,
              planned_end: dueIso,
              update_by_id: currentUser.id,
            });
          } else if (sub.status !== TASK_STATUS.COMPLETE) {
            await supabase
              .from('APEX_Task')
              .update({ layout: 'delete', update_at: nowIso })
              .eq('id', sub.id);
          }
        }

        // Create missing subtasks for newly assigned R&D members
        for (const uid of draftAssigneeIds) {
          const already = existingSubs.some((s) => s.assignedToId === uid);
          if (!already) {
            await taskService.createTask({
              name: taskTitle,
              detail: selectedRequest.description || undefined,
              project_id: apexProjectId,
              timesheet_type_id: rdTypeId,
              rd_request_id: selectedRequest.id,
              parent_id: parentTaskId,
              assigned_by_id: currentUser.id,
              assigned_to_id: uid,
              create_by_id: currentUser.id,
              update_by_id: currentUser.id,
              planned_start: nowIso,
              planned_end: dueIso,
              status: TASK_STATUS.NEW,
            });
            syncedTaskCount++;
          }
        }

        const refreshed = await taskService.fetchTasksByRdRequest(selectedRequest.id);
        setLinkedTasks(refreshed.filter((t) => !t.isDeleted));
      } catch (syncErr) {
        console.error('Auto-sync R&D -> Task failed:', syncErr);
      }

      setRequests((prev) =>
        prev.map((r) =>
          r.id === selectedRequest.id
            ? {
                ...r,
                assigneeIds: draftAssigneeIds,
                assignedToId: draftAssigneeIds[0],
                dueDate: dueIso,
                assignmentLocked: true,
                status: autoNextStatus || r.status,
                updatedAt: new Date().toISOString(),
              }
            : r
        )
      );
      setIsAssignmentEditing(false);
      setIsAssigneeDropdownOpen(false);

      const names = draftAssigneeIds.map((id) => userMap.get(id)?.name || 'Member').join(', ');
      await notifyRdUsers(
        draftAssigneeIds,
        `R&D Assigned (${selectedRequest.code})`,
        `${currentUser.name} assigned "${selectedRequest.title}" to ${names} (Due ${formatDateShort(dueIso)}).`
      );
      if (autoNextStatus) {
        await notifyRdUsers(
          [selectedRequest.createdById],
          `R&D ${selectedRequest.code} → In Progress`,
          `${currentUser.name} confirmed assignment (${names}) · Due ${formatDateShort(dueIso)}.`
        );
      }
      pushToast(
        'Saved & Locked',
        autoNextStatus
          ? `Assignment saved, moved to In Progress${syncedTaskCount > 0 ? ` · ${syncedTaskCount} task(s) created` : ''}.`
          : `Assignment saved & locked${syncedTaskCount > 0 ? ` · ${syncedTaskCount} task(s) created` : ''}.`,
        'success'
      );
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not save assignment.', 'error');
    } finally {
      setIsSavingAssignment(false);
    }
  };

  const handleUploadMoreFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedRequest || !e.target.files?.length || isUploadingMore) return;
    setIsUploadingMore(true);
    try {
      for (const f of Array.from(e.target.files)) {
        await rdService.uploadFile(selectedRequest.id, f, currentUser.id, 'initial');
      }
      await loadAll(false);
      pushToast('Uploaded', 'Attachment(s) added.', 'success');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Upload failed.', 'error');
    } finally {
      setIsUploadingMore(false);
      if (detailFileInputRef.current) detailFileInputRef.current.value = '';
    }
  };

  const handleSendComment = async () => {
    if (!selectedRequest || (!commentInput.trim() && chatPendingFiles.length === 0) || isSendingComment) return;
    setIsSendingComment(true);
    try {
      const text = commentInput.trim() || (chatPendingFiles.length > 0 ? `Sent ${chatPendingFiles.length} attachment(s)` : '');
      const createdComment = await rdService.addComment(selectedRequest.id, currentUser.id, text);
      for (const f of chatPendingFiles) {
        await rdService.uploadFile(selectedRequest.id, f, currentUser.id, 'chat', createdComment.id);
      }
      await notifyRdUsers(
        [selectedRequest.createdById, ...selectedRequest.assigneeIds],
        `R&D Chat (${selectedRequest.code})`,
        `${currentUser.name}: ${text.slice(0, 120)}`
      );
      setCommentInput('');
      setChatPendingFiles([]);
      await loadAll(false);
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not send message.', 'error');
    } finally {
      setIsSendingComment(false);
    }
  };

  const handleDeleteRequest = async (req: RdRequest) => {
    if (isDeletingReq) return;
    if (!window.confirm(`Delete R&D request ${req.code} — "${req.title}"?`)) return;
    setIsDeletingReq(true);
    try {
      await rdService.deleteRequest(req.id);
      setSelectedId(null);
      await loadAll(false);
      pushToast('Deleted', `Removed ${req.code}.`, 'info');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not delete request.', 'error');
    } finally {
      setIsDeletingReq(false);
    }
  };

  const handleSaveMember = async () => {
    if (!addMemberUserId || isSavingMember) return;
    setIsSavingMember(true);
    try {
      await rdService.upsertMember(addMemberUserId, addMemberRole, currentUser.id);
      setMemberDraftRoles((prev) => ({ ...prev, [addMemberUserId]: addMemberRole }));
      setMemberDraftDeletedIds((prev) => prev.filter((id) => id !== addMemberUserId));
      setAddMemberUserId('');
      await loadAll(false);
      pushToast('Added', 'R&D member added.', 'success');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not update member.', 'error');
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleSaveAllMemberPermissions = async () => {
    if (!hasMemberPermissionChanges || isSavingAllMembers) return;
    setIsSavingAllMembers(true);
    try {
      const delSet = new Set(memberDraftDeletedIds);
      for (const uid of memberDraftDeletedIds) {
        await rdService.removeMember(uid);
      }
      for (const m of members) {
        if (delSet.has(m.userId)) continue;
        const draftRole = memberDraftRoles[m.userId];
        if (draftRole && draftRole !== m.role) {
          await rdService.upsertMember(m.userId, draftRole, currentUser.id);
        }
      }
      await loadAll(false);
      setMemberDraftDeletedIds([]);
      pushToast('Saved', 'R&D permissions saved.', 'success');
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not save R&D permissions.', 'error');
    } finally {
      setIsSavingAllMembers(false);
    }
  };

  const renderFileIcon = (f: { fileType: string; fileName: string }) => {
    if (isImageMime(f.fileType, f.fileName)) return <ImageIcon size={14} className="text-blue-500 shrink-0" />;
    if (isVideoMime(f.fileType, f.fileName)) return <Film size={14} className="text-purple-500 shrink-0" />;
    if (isPdfMime(f.fileType, f.fileName)) return <FileText size={14} className="text-red-500 shrink-0" />;
    return <Paperclip size={14} className="text-[#9A9A9A] shrink-0" />;
  };

  const catMeta = (c: RdCategory) => categoryList.find((x) => x.value === c) || { value: c, label: c, color: '#2563EB' };
  const priMeta = (p: RdPriority) => priorityList.find((x) => x.value === p) || { value: p, label: p, color: '#64748B' };
  const stMeta = (s: RdStatus) => RD_STATUSES.find((x) => x.value === s) || RD_STATUSES[0];

  const rdViewerItems = useMemo<ApexViewerItem[]>(() => {
    const initItems: ApexViewerItem[] = selectedInitialFiles.map((f) => ({
      url: f.fileUrl,
      name: f.fileName,
      kind: classifyViewerKind(f.fileName || f.fileUrl),
    }));
    const chatItems: ApexViewerItem[] = rdChatFiles.map((f) => ({
      url: f.publicUrl,
      name: f.fileName,
      kind: classifyViewerKind(f.fileName || f.publicUrl),
    }));
    return [...initItems, ...chatItems];
  }, [selectedInitialFiles, rdChatFiles]);

  const rdViewerIndex = useMemo(() => {
    if (!previewFile) return null;
    const idx = rdViewerItems.findIndex((x) => x.url === previewFile.fileUrl);
    return idx >= 0 ? idx : null;
  }, [previewFile, rdViewerItems]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--apex-base-bg)] text-[var(--apex-base-fg)] select-none">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadAll(true)}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox
            value={searchTerm}
            onChange={setSearchTerm}
            hint="Search R&D..."
            isSearch
            className="w-[210px]"
          />

          <div className="grid grid-cols-3 w-[258px] rounded-[4px] border border-[var(--apex-base-border)] overflow-hidden text-[12px] shrink-0">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'mine', label: 'Submitted' },
                { id: 'assigned', label: 'Assigned' },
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

          <ApexSelect
            value={categoryFilter}
            onChange={setCategoryFilter}
            className="w-[115px]"
            options={[
              { value: 'all', label: 'All Types' },
              ...categoryList.map((c) => ({ value: c.value, label: c.label })),
            ]}
          />

          <ApexSelect
            value={priorityFilter}
            onChange={setPriorityFilter}
            className="w-[120px]"
            options={[
              { value: 'all', label: 'All Priority' },
              ...priorityList.map((p) => ({ value: p.value, label: p.label })),
            ]}
          />

          {viewMode === 'table' && (
            <ApexSelect
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-[125px]"
              options={[
                { value: 'all', label: 'All Status' },
                ...RD_STATUSES.map((s) => ({ value: s.value, label: s.label })),
              ]}
            />
          )}
        </div>

        <div className="flex items-center gap-2">
          {isRdManager && (
            <button
              type="button"
              onClick={() => setIsMembersOpen(true)}
              className="px-3 h-[30px] rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)] text-[12px] flex items-center gap-1.5"
              title="Manage R&D members & permissions"
            >
              <Users size={14} />
              <span>Members ({members.length})</span>
            </button>
          )}

          <ApexActionButton
            type="button"
            onClick={() => setIsNewOpen(true)}
            className="px-3.5 h-[30px] text-[12px]"
          >
            <Plus size={14} />
            <span>New Request</span>
          </ApexActionButton>

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'board' ? 'table' : 'board')}
            className="apex-icon-btn"
            title={`Switch view (${viewMode})`}
          >
            {viewMode === 'board' ? <TableIcon size={18} /> : <LayoutGrid size={18} />}
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="px-3 py-1.5 bg-[var(--apex-control-bg)]/60 border-b border-[var(--apex-base-border)] flex flex-wrap items-center gap-4 text-[11px] shrink-0">
        <span>Total: <strong>{stats.total}</strong></span>
        <span className="text-blue-600 dark:text-blue-400">New: <strong>{stats.new}</strong></span>
        <span className="text-amber-600 dark:text-amber-400">In Progress: <strong>{stats.inProgress}</strong></span>
        <span className="text-cyan-600 dark:text-cyan-400">Review: <strong>{stats.review}</strong></span>
        <span className="text-emerald-600 dark:text-emerald-400">Done: <strong>{stats.done}</strong></span>
        {stats.urgent > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-[#ED1C24] text-white font-semibold">
            Urgent: {stats.urgent}
          </span>
        )}
      </div>

      {/* Main Body */}
      <div className="flex-1 overflow-auto p-3 relative">
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <ApexDotsLoader dotSize={10} />
          </div>
        ) : viewMode === 'board' ? (
          <div className="flex gap-3 h-full min-h-[420px] overflow-x-auto pb-2">
            {RD_STATUSES.map((st) => {
              const colItems = filteredRequests.filter((r) => r.status === st.value);
              const isDropActive = dragOverStatus === st.value;
  return (
                <div
                  key={st.value}
                  onDragOver={(e) => {
                    if (!draggedReqId) return;
                    e.preventDefault();
                    setDragOverStatus(st.value);
                  }}
                  onDragLeave={() => {
                    if (dragOverStatus === st.value) setDragOverStatus(null);
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    const reqId = e.dataTransfer.getData('text/plain') || draggedReqId;
                    setDragOverStatus(null);
                    setDraggedReqId(null);
                    if (!reqId) return;
                    const dragged = requests.find((r) => r.id === reqId);
                    if (!dragged || dragged.status === st.value) return;
                    if (!canMoveStage(dragged)) {
                      pushToast('No Permission', 'Only assigned members or managers can change the stage.', 'error');
                      return;
                    }
                    await handleUpdateField(dragged, { status: st.value }, `Moved to ${st.label}.`);
                  }}
                  className={`w-[276px] min-w-[276px] flex flex-col rounded-[6px] bg-[var(--apex-control-bg)] border overflow-hidden transition-colors ${
                    isDropActive
                      ? 'border-[var(--apex-theme-action-bg)] ring-2 ring-[var(--apex-theme-action-bg)]/30'
                      : 'border-[var(--apex-base-border)]'
                  }`}
                >
                  <div className="px-3 py-2 border-b border-[var(--apex-base-border)] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: st.color }} />
                      <span className="font-semibold text-[12px]">{st.label}</span>
                    </div>
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[var(--apex-base-bg)] text-[#9A9A9A] font-semibold">
                      {colItems.length}
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-2">
                    {colItems.length === 0 ? (
                      <div className="text-[11px] text-[#9A9A9A] text-center py-6 italic">Empty</div>
                    ) : (
                      colItems.map((req) => {
                        const cat = catMeta(req.category);
                        const pri = priMeta(req.priority);
                        const reqFiles = filesByReq.get(req.id) || [];
                        const reqComments = commentsByReq.get(req.id) || [];
                        const requester = userMap.get(req.createdById);
                        const assignees = req.assigneeIds
                          .map((id) => userMap.get(id))
                          .filter(Boolean) as NonNullable<ReturnType<typeof userMap.get>>[];
                        const isOverdue =
                          req.dueDate &&
                          req.status !== 'done' &&
                          req.status !== 'rejected' &&
                          new Date(req.dueDate).getTime() < Date.now();
  return (
                          <div
                            key={req.id}
                            draggable={canMoveStage(req)}
                            onDragStart={(e) => {
                              setDraggedReqId(req.id);
                              e.dataTransfer.setData('text/plain', req.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={() => {
                              setDraggedReqId(null);
                              setDragOverStatus(null);
                            }}
                            onClick={() => handleOpenRequest(req)}
                            className={`p-2.5 rounded-[6px] border cursor-pointer transition-all bg-[var(--apex-base-bg)]/60 hover:bg-[var(--apex-control-hover-bg)]/50 ${
                              draggedReqId === req.id ? 'opacity-50' : ''
                            } ${
                              selectedId === req.id
                                ? 'border-[var(--apex-theme-action-bg)] ring-1 ring-[var(--apex-theme-action-bg)]/30'
                                : 'border-[var(--apex-base-border)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <span className="text-[10px] font-mono text-[#9A9A9A] flex items-center gap-1">
                                {req.code}
                                {req.assignmentLocked && <Lock size={10} className="text-[#9A9A9A]" />}
                              </span>
                              <div className="flex items-center gap-1">
                                <span
                                  className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                                  style={{ backgroundColor: cat.color }}
                                >
                                  {cat.label}
                                </span>
                                <span
                                  className="px-1.5 py-0.5 rounded text-[10px] font-medium border"
                                  style={{ color: pri.color, borderColor: pri.color }}
                                >
                                  {pri.label}
                                </span>
                              </div>
                            </div>
                            <div className="text-[12px] font-semibold leading-snug line-clamp-2 mb-1">
                              {req.title}
                            </div>
                            <div className="text-[10px] text-[#9A9A9A] mb-2 truncate">{req.targetApp}</div>

                            {/* Quick-view people & due date */}
                            <div className="space-y-1 text-[10px] mb-2">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#9A9A9A] shrink-0">Order:</span>
                                {requester ? (
                                  <div className="flex items-center gap-1 min-w-0">
                                    <ApexAvatar src={requester.avatar} name={requester.name} initials={requester.initials} color={requester.color} size={16} />
                                    <span className="truncate font-medium">{requester.name}</span>
                                  </div>
                                ) : (
                                  <span className="text-[#9A9A9A]">-</span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#9A9A9A] shrink-0">Do:</span>
                                {assignees.length > 0 ? (
                                  <div className="flex items-center gap-1 min-w-0">
                                    <div className="flex -space-x-1.5 shrink-0">
                                      {assignees.slice(0, 3).map((u) => (
                                        <ApexAvatar key={u.id} src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={16} />
                                      ))}
                                    </div>
                                    <span className="truncate font-medium">
                                      {assignees.length === 1 ? assignees[0].name : `${assignees.length} members`}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[#9A9A9A] italic">Unassigned</span>
                                )}
                              </div>

                              {req.dueDate && (
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[#9A9A9A] shrink-0">Due:</span>
                                  <span className={`inline-flex items-center gap-1 font-medium ${isOverdue ? 'text-[#ED1C24]' : ''}`}>
                                    <Calendar size={10} />
                                    {formatDateShort(req.dueDate)}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between pt-1.5 border-t border-[var(--apex-base-border)]">
                              <div className="flex items-center gap-2 text-[10px] text-[#9A9A9A]">
                                {reqFiles.length > 0 && (
                                  <span className="flex items-center gap-0.5">
                                    <Paperclip size={11} /> {reqFiles.length}
                                  </span>
                                )}
                                {reqComments.length > 0 && (
                                  <span className="flex items-center gap-0.5">
                                    <MessageSquare size={11} /> {reqComments.length}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-[#9A9A9A]">{formatDateShort(req.updatedAt)}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--apex-base-border)] text-[11px] text-[#9A9A9A] h-[34px]">
                  <th className="px-3 w-[86px]">Code</th>
                  <th className="px-3">Title</th>
                  <th className="px-3 w-[90px]">Type</th>
                  <th className="px-3 w-[90px]">Priority</th>
                  <th className="px-3 w-[110px]">Status</th>
                  <th className="px-3 w-[110px]">Target</th>
                  <th className="px-3 w-[150px]">Requester</th>
                  <th className="px-3 w-[170px]">Assignee(s)</th>
                  <th className="px-3 w-[95px]">Due</th>
                  <th className="px-3 w-[60px] text-center">Files</th>
                  <th className="px-3 w-[95px]">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--apex-base-border)]">
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center py-10 text-[#9A9A9A]">
                      No R&D requests found.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => {
                    const cat = catMeta(req.category);
                    const pri = priMeta(req.priority);
                    const st = stMeta(req.status);
                    const requester = userMap.get(req.createdById);
                    const assignees = req.assigneeIds
                      .map((id) => userMap.get(id))
                      .filter(Boolean) as NonNullable<ReturnType<typeof userMap.get>>[];
                    const fCount = (filesByReq.get(req.id) || []).length;
  return (
                      <tr
                        key={req.id}
                        onClick={() => handleOpenRequest(req)}
                        className="h-[42px] hover:bg-[var(--apex-control-hover-bg)]/40 cursor-pointer"
                      >
                        <td className="px-3 font-mono text-[11px] text-[#9A9A9A]">{req.code}</td>
                        <td className="px-3 font-medium truncate max-w-[260px]">{req.title}</td>
                        <td className="px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold text-white" style={{ backgroundColor: cat.color }}>
                            {cat.label}
                          </span>
                        </td>
                        <td className="px-3">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium border" style={{ color: pri.color, borderColor: pri.color }}>
                            {pri.label}
                          </span>
                        </td>
                        <td className="px-3">
                          <span className="inline-flex items-center gap-1.5 text-[11px]">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.color }} />
                            {st.label}
                          </span>
                        </td>
                        <td className="px-3 text-[11px]">{req.targetApp}</td>
                        <td className="px-3">
                          {requester ? (
                            <div className="flex items-center gap-1.5">
                              <ApexAvatar src={requester.avatar} name={requester.name} initials={requester.initials} color={requester.color} size={22} />
                              <span className="truncate text-[11px]">{requester.name}</span>
                            </div>
                          ) : '-'}
                        </td>
                        <td className="px-3">
                          {assignees.length > 0 ? (
                            <div className="flex items-center gap-1.5">
                              <div className="flex -space-x-1.5 shrink-0">
                                {assignees.slice(0, 3).map((u) => (
                                  <ApexAvatar key={u.id} src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={20} />
                                ))}
                              </div>
                              <span className="truncate text-[11px]">
                                {assignees.length === 1 ? assignees[0].name : `${assignees.length} members`}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#9A9A9A] italic">Unassigned</span>
                          )}
                        </td>
                        <td className="px-3 text-[11px]">{req.dueDate ? formatDateShort(req.dueDate) : '-'}</td>
                        <td className="px-3 text-center text-[11px]">{fCount || '-'}</td>
                        <td className="px-3 text-[11px] text-[#9A9A9A]">{formatDateShort(req.updatedAt)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New R&D Request Modal (keep open on outside click!) */}
      {isNewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <form
            onSubmit={handleCreateRequest}
            className="bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] border border-[var(--apex-popup-border)] rounded-[6px] p-5 w-[560px] max-w-[95vw] max-h-[92vh] overflow-y-auto space-y-3 relative"
          >
            <button
              type="button"
              disabled={isSubmittingNew}
              onClick={() => { if (!isSubmittingNew) setIsNewOpen(false); }}
              className="absolute top-3 right-3 apex-icon-btn"
            >
              <X size={16} />
            </button>
            <h2 className="text-[16px] font-semibold">New R&D Request</h2>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Title *</label>
              <ApexTextBox value={newTitle} onChange={setNewTitle} hint="Short summary of the request..." className="w-full" />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Type</label>
                <ApexSelect
                  value={newCategory}
                  onChange={(v) => setNewCategory(v as RdCategory)}
                  options={categoryList.map((c) => ({ value: c.value, label: c.label }))}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Priority</label>
                <ApexSelect
                  value={newPriority}
                  onChange={(v) => setNewPriority(v as RdPriority)}
                  options={priorityList.map((p) => ({ value: p.value, label: p.label }))}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Target App</label>
                <ApexSelect
                  value={newTargetApp}
                  onChange={setNewTargetApp}
                  options={targetAppList.map((a) => ({ value: a, label: a }))}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Description *</label>
              <textarea
                rows={4}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe the requirement, bug steps, expected behavior..."
                className="w-full p-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[12px] focus:outline-none select-text"
              />
            </div>

            {/* Drag & Drop + Paste (Ctrl+V) Attachments (Required) */}
            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">
                Attachments * (Images, PDF, Video — drag/drop or Ctrl+V paste screenshot)
              </label>
              <input
                ref={newFileInputRef}
                type="file"
                multiple
                accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.zip,.txt"
                className="hidden"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length > 0) setNewFiles((prev) => [...prev, ...picked]);
                  if (newFileInputRef.current) newFileInputRef.current.value = '';
                }}
              />
              <div
                onClick={() => newFileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setIsDraggingNew(true); }}
                onDragLeave={() => setIsDraggingNew(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingNew(false);
                  const dropped = Array.from(e.dataTransfer.files || []);
                  if (dropped.length > 0) setNewFiles((prev) => [...prev, ...dropped]);
                }}
                className={`border border-dashed rounded-[6px] p-4 text-center cursor-pointer transition-colors ${
                  isDraggingNew
                    ? 'border-[var(--apex-theme-action-bg)] bg-[var(--apex-control-hover-bg)]/50'
                    : 'border-[var(--apex-popup-border)] hover:bg-[var(--apex-control-hover-bg)]/30'
                }`}
              >
                <Upload size={18} className="mx-auto mb-1 text-[#9A9A9A]" />
                <div className="text-[11px] text-[#9A9A9A]">Click, drag & drop, or press Ctrl+V to paste screenshot</div>
              </div>

              {newFiles.length > 0 && (
                <div className="mt-2 space-y-1 max-h-[120px] overflow-y-auto">
                  {newFiles.map((f, idx) => (
                    <div key={`${f.name}-${idx}`} className="flex items-center justify-between px-2 py-1 rounded bg-[var(--apex-base-bg)] text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {renderFileIcon({ fileType: f.type, fileName: f.name })}
                        <span className="truncate">{f.name}</span>
                        <span className="text-[#9A9A9A] shrink-0">({formatFileSize(f.size)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNewFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-500 hover:bg-red-500/10 rounded p-0.5 shrink-0"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmittingNew}
                onClick={() => { if (!isSubmittingNew) setIsNewOpen(false); }}
                className="px-4 h-[30px] rounded-[4px] border border-[var(--apex-popup-border)] text-[12px] hover:bg-[var(--apex-control-hover-bg)] disabled:opacity-40"
              >
                Cancel
              </button>
              <ApexActionButton
                type="submit"
                loading={isSubmittingNew}
                disabled={!newTitle.trim() || !newDesc.trim() || newFiles.length === 0}
                className="px-5 h-[30px] text-[12px]"
              >
                Submit
              </ApexActionButton>
            </div>
          </form>
        </div>
      )}

      {/* Detail 2-Column Side Drawer (Left: Discussion Chat, Right: Info & Attachments) */}
      {selectedRequest && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div className="flex-1 bg-black/30" onClick={() => setSelectedId(null)} />
          <div className="w-[980px] max-w-[96vw] h-full bg-[var(--apex-control-bg)] border-l border-[var(--apex-popup-border)] flex flex-col shadow-2xl">
            {/* 2-Column Body */}
            <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
              {/* LEFT COLUMN: Real Embedded Chat (identical to main Chat & Task Chat) */}
              <div className="flex-1 min-w-0 flex flex-col border-r border-[var(--apex-base-border)] min-h-0">
                {activeRdRoomId ? (
                  <MessageView
                    embeddedRoomId={activeRdRoomId}
                    onRoomFilesChange={setRdChatFiles}
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center bg-[var(--apex-base-bg)]/40">
                    <ApexDotsLoader dotSize={8} />
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: Order Details, Assignment Lock, Description & Attachments */}
              <div className="w-full md:w-[400px] shrink-0 overflow-y-auto p-4 space-y-4 bg-[var(--apex-control-bg)]">
                {/* Requester, Created Date + Delete/Close */}
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#9A9A9A]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ApexAvatar
                      src={userMap.get(selectedRequest.createdById)?.avatar}
                      name={userMap.get(selectedRequest.createdById)?.name || '?'}
                      initials={userMap.get(selectedRequest.createdById)?.initials}
                      color={userMap.get(selectedRequest.createdById)?.color}
                      size={20}
                    />
                    <span className="truncate font-medium text-[var(--apex-base-fg)]">
                      {userMap.get(selectedRequest.createdById)?.name || '-'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="mr-1">{formatDateShort(selectedRequest.createdAt)}</span>
                    {(isRdManager || selectedRequest.createdById === currentUser.id) && (
                      <button
                        type="button"
                        disabled={isDeletingReq}
                        onClick={() => handleDeleteRequest(selectedRequest)}
                        className="apex-icon-btn text-red-500"
                        title="Delete request"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                    <button type="button" onClick={() => setSelectedId(null)} className="apex-icon-btn" title="Close">
                      <X size={16} />
                    </button>
                  </div>
                </div>

                {/* Stage / Priority / Type */}
                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-[6px] bg-[var(--apex-base-bg)]/60 border border-[var(--apex-base-border)]">
                  <div>
                    <label className="block text-[10px] text-[#9A9A9A] mb-1">Stage</label>
                    <ApexSelect
                      value={selectedRequest.status}
                      disabled={!canMoveStage(selectedRequest)}
                      onChange={(v) => handleUpdateField(selectedRequest, { status: v as RdStatus }, 'Stage updated.')}
                      options={RD_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#9A9A9A] mb-1">Priority</label>
                    <ApexSelect
                      value={selectedRequest.priority}
                      disabled={!isRdManager}
                      onChange={(v) => handleUpdateField(selectedRequest, { priority: v as RdPriority })}
                      options={priorityList.map((p) => ({ value: p.value, label: p.label }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#9A9A9A] mb-1">Type</label>
                    <ApexSelect
                      value={selectedRequest.category}
                      disabled={!isRdManager}
                      onChange={(v) => handleUpdateField(selectedRequest, { category: v as RdCategory })}
                      options={categoryList.map((c) => ({ value: c.value, label: c.label }))}
                    />
                  </div>
                </div>

                {/* Assignment & Completion Date (Manager Save Lock, R&D members only) */}
                <div className="p-3 rounded-[6px] bg-[var(--apex-base-bg)]/60 border border-[var(--apex-base-border)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold flex items-center gap-1.5">
                      {selectedRequest.assignmentLocked && !isAssignmentEditing && (
                        <Lock size={12} className="text-emerald-600" />
                      )}
                      Assignment & Timeline
                    </span>
                    {selectedRequest.assignmentLocked && !isAssignmentEditing ? (
                      isRdManager && (
                        <button
                          type="button"
                          onClick={() => setIsAssignmentEditing(true)}
                          className="text-[11px] text-[var(--apex-theme-action-bg)] hover:underline flex items-center gap-1"
                        >
                          <Pencil size={11} /> Edit
                        </button>
                      )
                    ) : (
                      isRdManager && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400">Required to save</span>
                      )
                    )}
                  </div>

                  {isAssignmentEditing && isRdManager ? (
                    <>
                      {/* Multi-assignee User Card Checkbox dropdown */}
                      <div ref={assigneeDropdownRef} className="relative">
                        <label className="block text-[10px] text-[#9A9A9A] mb-1">Assignees (R&D Members) *</label>
                        <button
                          type="button"
                          onClick={() => setIsAssigneeDropdownOpen((v) => !v)}
                          className="w-full min-h-[30px] px-2.5 py-1 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[12px] flex items-center justify-between gap-2 text-left"
                        >
                          <span className="truncate">
                            {draftAssigneeIds.length === 0
                              ? 'Select R&D member(s)...'
                              : `${draftAssigneeIds.length} member(s) selected`}
                          </span>
                          <ChevronDown size={14} className="shrink-0 text-[#9A9A9A]" />
                        </button>

                        {isAssigneeDropdownOpen && (
                          <div className="absolute left-0 right-0 mt-1 z-30 max-h-[220px] overflow-y-auto rounded-[6px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] shadow-lg p-1.5 space-y-1">
                            {rdMemberCandidates.length === 0 ? (
                              <div className="text-[11px] text-[#9A9A9A] p-2 text-center">No R&D members configured.</div>
                            ) : (
                              rdMemberCandidates.map((u) => {
                                const checked = draftAssigneeIds.includes(u.id);
                                const rdRole = memberRoleMap.get(u.id);
  return (
                                  <button
                                    key={u.id}
                                    type="button"
                                    onClick={() => {
                                      setDraftAssigneeIds((prev) =>
                                        checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                      );
                                    }}
                                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-left transition-colors ${
                                      checked
                                        ? 'bg-[var(--apex-theme-action-bg)]/12 border border-[var(--apex-theme-action-bg)]/40'
                                        : 'hover:bg-[var(--apex-control-hover-bg)] border border-transparent'
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 ${
                                        checked
                                          ? 'bg-[var(--apex-theme-action-bg)] border-[var(--apex-theme-action-bg)] text-white'
                                          : 'border-[var(--apex-control-border)]'
                                      }`}
                                    >
                                      {checked && <Check size={11} />}
                                    </span>
                                    <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={26} />
                                    <div className="min-w-0 leading-tight flex-1">
                                      <div className="text-[12px] font-medium truncate">{u.name}</div>
                                      <div className="text-[10px] text-[#9A9A9A] truncate">
                                        {u.team || '-'} · {rdRole || 'member'}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>

                      {draftAssigneeIds.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {draftAssigneeIds.map((id) => {
                            const u = userMap.get(id);
                            if (!u) return null;
  return (
                              <div
                                key={id}
                                className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] text-[10px]"
                              >
                                <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={16} />
                                <span>{u.name}</span>
                                <button
                                  type="button"
                                  onClick={() => setDraftAssigneeIds((prev) => prev.filter((x) => x !== id))}
                                  className="text-[#9A9A9A] hover:text-red-500"
                                >
                                  <X size={10} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div>
                        <label className="block text-[10px] text-[#9A9A9A] mb-1">Completion Date *</label>
                        <input
                          type="date"
                          value={draftDueDate}
                          onChange={(e) => setDraftDueDate(e.target.value)}
                          className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[12px]"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        {selectedRequest.assignmentLocked && (
                          <button
                            type="button"
                            disabled={isSavingAssignment}
                            onClick={() => {
                              setDraftAssigneeIds(selectedRequest.assigneeIds);
                              setDraftDueDate(selectedRequest.dueDate ? selectedRequest.dueDate.slice(0, 10) : '');
                              setIsAssignmentEditing(false);
                              setIsAssigneeDropdownOpen(false);
                            }}
                            className="px-3 h-[28px] rounded-[4px] border border-[var(--apex-control-border)] text-[11px] hover:bg-[var(--apex-control-hover-bg)]"
                          >
                            Cancel
                          </button>
                        )}
                        <ApexActionButton
                          type="button"
                          loading={isSavingAssignment}
                          disabled={draftAssigneeIds.length === 0 || !draftDueDate}
                          onClick={handleSaveAssignmentLock}
                          className="px-3.5 h-[28px] text-[11px]"
                        >
                          Save & Lock
                        </ApexActionButton>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-2 text-[11px]">
                      <div>
                        <div className="text-[10px] text-[#9A9A9A] mb-1">Assignees</div>
                        {selectedRequest.assigneeIds.length === 0 ? (
                          <div className="text-[#9A9A9A] italic">Not assigned yet</div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {selectedRequest.assigneeIds.map((id) => {
                              const u = userMap.get(id);
                              if (!u) return null;
  return (
                                <div
                                  key={id}
                                  className="flex items-center gap-1.5 px-2 py-1 rounded-[4px] bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)]"
                                >
                                  <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={20} />
                                  <span className="font-medium">{u.name}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-[var(--apex-base-border)]">
                        <span className="text-[#9A9A9A] flex items-center gap-1">
                          <Calendar size={12} /> Completion Date
                        </span>
                        <span className="font-semibold">
                          {selectedRequest.dueDate ? formatDateShort(selectedRequest.dueDate) : 'Not set'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Linked Plan Parent Task & Subtasks */}
                {linkedTasks.length > 0 && (
                  <div className="p-2.5 rounded-[6px] bg-[var(--apex-base-bg)]/50 border border-[var(--apex-base-border)] space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#9A9A9A]">
                      Linked Tasks ({linkedTasks.filter((t) => Boolean(t.parentId)).length} subtask)
                    </div>
                    <div className="space-y-1">
                      {linkedTasks.map((tk) => {
                        const isParent = !tk.parentId;
                        const u = userMap.get(tk.assignedToId || '');
                        return (
                          <button
                            key={tk.id}
                            type="button"
                            onClick={async () => {
                              await ensureTaskLoadedById(tk.id);
                              setActiveTaskAction('chat');
                              setActiveChatTaskId(tk.id);
                              setActiveTab(isParent ? 'Plan' : 'Task');
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-[4px] bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] text-left text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: getTaskStatusColor(tk.status, statusColors) }}
                              />
                              <span className="truncate font-medium">
                                {isParent ? '[Plan] ' : ''}
                                {u?.name || 'Member'}
                              </span>
                            </div>
                            <span className="text-[10px] text-[#9A9A9A] shrink-0">
                              {getTaskStatusName(tk.status)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Description */}
                <div>
                  <div className="text-[11px] font-semibold text-[#9A9A9A] mb-1">Description</div>
                  <div className="text-[12px] whitespace-pre-wrap leading-relaxed p-3 rounded-[6px] bg-[var(--apex-base-bg)]/50 border border-[var(--apex-base-border)] select-text">
                    {selectedRequest.description || '-'}
                  </div>
                </div>

                {/* Attachments split into Initial & From Chat */}
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold text-[#9A9A9A]">
                        Initial Attachments ({selectedInitialFiles.length})
                      </span>
                      {canEditSelected(selectedRequest) && (
                        <>
                          <input
                            ref={detailFileInputRef}
                            type="file"
                            multiple
                            accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.zip,.txt"
                            className="hidden"
                            onChange={handleUploadMoreFiles}
                          />
                          <button
                            type="button"
                            disabled={isUploadingMore}
                            onClick={() => detailFileInputRef.current?.click()}
                            className="text-[11px] text-[var(--apex-theme-action-bg)] hover:underline flex items-center gap-1"
                          >
                            <Upload size={11} /> {isUploadingMore ? 'Uploading...' : 'Add'}
                          </button>
                        </>
                      )}
                    </div>

                    {selectedInitialFiles.length === 0 ? (
                      <div className="text-[11px] text-[#9A9A9A] italic py-1">No initial files.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedInitialFiles.map((f) => (
                          <div
                            key={f.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/40"
                          >
                            <button
                              type="button"
                              onClick={() => setPreviewFile(f)}
                              className="flex items-center gap-2 min-w-0 text-left hover:underline flex-1"
                            >
                              {isImageMime(f.fileType, f.fileName) ? (
                                <img src={f.fileUrl} alt={f.fileName} className="w-8 h-8 rounded object-cover shrink-0 border border-[var(--apex-base-border)]" />
                              ) : (
                                renderFileIcon(f)
                              )}
                              <span className="text-[11px] truncate">{f.fileName}</span>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={f.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1 text-[#9A9A9A] hover:text-[var(--apex-theme-action-bg)]"
                                title="Download / Open"
                              >
                                <Download size={12} />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[var(--apex-base-border)]">
                    <div className="text-[11px] font-semibold text-[#9A9A9A] mb-1.5">
                      From Chat ({rdChatFiles.length})
                    </div>
                    {rdChatFiles.length === 0 ? (
                      <div className="text-[11px] text-[#9A9A9A] italic py-1">No files shared in chat yet.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {rdChatFiles.map((f) => {
                          const asRdFile: RdFile = {
                            id: f.id,
                            requestId: selectedRequest.id,
                            fileName: f.fileName,
                            fileUrl: f.publicUrl,
                            fileType: f.mime || '',
                            fileSize: f.bytes || 0,
                            source: 'chat',
                            createdAt: f.createdAt,
                          };
  return (
                            <div
                              key={f.id}
                              className="flex items-center justify-between gap-2 p-2 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/40"
                            >
                              <button
                                type="button"
                                onClick={() => setPreviewFile(asRdFile)}
                                className="flex items-center gap-2 min-w-0 text-left hover:underline flex-1"
                              >
                                {isImageMime(f.mime || '', f.fileName) ? (
                                  <img src={f.publicUrl} alt={f.fileName} className="w-8 h-8 rounded object-cover shrink-0 border border-[var(--apex-base-border)]" />
                                ) : (
                                  renderFileIcon({ fileType: f.mime || '', fileName: f.fileName })
                                )}
                                <span className="text-[11px] truncate">{f.fileName}</span>
                              </button>
                              <a
                                href={f.publicUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1 text-[#9A9A9A] hover:text-[var(--apex-theme-action-bg)] shrink-0"
                                title="Download / Open"
                              >
                                <Download size={12} />
                              </a>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unified In-App File Viewer Modal (100% identical to Message & Chat Task) */}
      <ApexFileViewerModal
        items={rdViewerItems}
        index={rdViewerIndex}
        onChangeIndex={(nextIdx) => {
          if (nextIdx === null || !rdViewerItems[nextIdx]) {
            setPreviewFile(null);
            return;
          }
          const item = rdViewerItems[nextIdx];
          setPreviewFile({
            id: item.url,
            requestId: selectedRequest?.id || '',
            fileName: item.name,
            fileUrl: item.url,
            fileType: '',
            fileSize: 0,
            source: 'initial',
            createdAt: '',
          });
        }}
      />

      {/* R&D Members & Permissions Modal */}
      {isMembersOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-popup-border)] rounded-[6px] p-5 w-[480px] max-w-[95vw] space-y-3 relative">
            <button
              type="button"
              disabled={isSavingAllMembers}
              onClick={() => setIsMembersOpen(false)}
              className="absolute top-3 right-3 apex-icon-btn disabled:opacity-40"
            >
              <X size={16} />
            </button>
            <div className="flex items-center gap-2 pr-6">
              <h3 className="text-[15px] font-semibold">R&D Members & Permissions</h3>
              {hasMemberPermissionChanges && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  Unsaved
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#9A9A9A]">
              <strong>Manager</strong>: full control & manage members · <strong>Handler</strong>: receive & update requests · <strong>Viewer</strong>: view & comment. (AdminApp always has Manager rights.)
            </p>

            <div className="flex items-center gap-2">
              <ApexSelect
                value={addMemberUserId}
                onChange={setAddMemberUserId}
                searchable
                itemVariant="card"
                hint="Select user..."
                className="flex-1"
                disabled={isSavingAllMembers}
                options={users
                  .filter((u) => (u.layout || '').toLowerCase() !== 'delete' && !memberRoleMap.has(u.id))
                  .map((u) => ({ value: u.id, label: u.name }))}
                renderValue={renderUserCardValue}
                renderOption={renderUserCardOption}
              />
              <ApexSelect
                value={addMemberRole}
                onChange={(v) => setAddMemberRole(v as RdMemberRole)}
                disabled={isSavingAllMembers}
                className="w-[115px]"
                options={[
                  { value: 'manager', label: 'Manager' },
                  { value: 'handler', label: 'Handler' },
                  { value: 'viewer', label: 'Viewer' },
                ]}
              />
              <ApexActionButton
                type="button"
                loading={isSavingMember}
                disabled={!addMemberUserId || isSavingAllMembers}
                onClick={handleSaveMember}
                className="px-3 h-[30px] text-[12px]"
              >
                Add
              </ApexActionButton>
            </div>

            <div className="max-h-[280px] overflow-y-auto divide-y divide-[var(--apex-base-border)] border border-[var(--apex-base-border)] rounded-[4px]">
              {members.filter((m) => !memberDraftDeletedIds.includes(m.userId)).length === 0 ? (
                <div className="text-[11px] text-[#9A9A9A] text-center py-6">No explicit R&D members yet.</div>
              ) : (
                members
                  .filter((m) => !memberDraftDeletedIds.includes(m.userId))
                  .map((m) => {
                    const u = userMap.get(m.userId);
                    const draftRole = memberDraftRoles[m.userId] || m.role;
                    const isDirtyRow = draftRole !== m.role;
  return (
                      <div key={m.userId} className="flex items-center justify-between px-3 py-2 gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ApexAvatar src={u?.avatar} name={u?.name || '?'} initials={u?.initials} color={u?.color} size={26} />
                          <div className="min-w-0">
                            <div className="text-[12px] font-medium truncate">
                              {u?.name || m.userId}
                              {isDirtyRow && <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-400">*</span>}
                            </div>
                            <div className="text-[10px] text-[#9A9A9A] truncate">{u?.team || '-'}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <ApexSelect
                            value={draftRole}
                            disabled={isSavingAllMembers}
                            onChange={(v) => {
                              setMemberDraftRoles((prev) => ({ ...prev, [m.userId]: v as RdMemberRole }));
                            }}
                            className="w-[105px]"
                            options={[
                              { value: 'manager', label: 'Manager' },
                              { value: 'handler', label: 'Handler' },
                              { value: 'viewer', label: 'Viewer' },
                            ]}
                          />
                          <button
                            type="button"
                            disabled={isSavingAllMembers}
                            onClick={() => {
                              setMemberDraftDeletedIds((prev) =>
                                prev.includes(m.userId) ? prev : [...prev, m.userId]
                              );
                            }}
                            className="p-1 rounded text-red-500 hover:bg-red-500/10 disabled:opacity-40"
                            title="Remove"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--apex-base-border)]">
              <button
                type="button"
                disabled={isSavingAllMembers}
                onClick={() => setIsMembersOpen(false)}
                className="px-3.5 h-[30px] rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)] text-[12px] font-medium disabled:opacity-40"
              >
                Close
              </button>
              <ApexActionButton
                type="button"
                loading={isSavingAllMembers}
                disabled={!hasMemberPermissionChanges}
                onClick={handleSaveAllMemberPermissions}
                className="px-4 h-[30px] text-[12px]"
              >
                Save
              </ApexActionButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
