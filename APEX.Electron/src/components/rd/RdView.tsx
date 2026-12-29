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
import { getSupabase } from '@/services/supabase';
import {
  ApexActionButton,
  ApexAvatar,
  ApexDotsLoader,
  ApexSelect,
  ApexTextBox,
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
  const { currentUser, users, can, isAdminApp, pushToast } = useAppStore();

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
  const [newDueDate, setNewDueDate] = useState<string>('');
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);
  const [isDraggingNew, setIsDraggingNew] = useState(false);
  const newFileInputRef = useRef<HTMLInputElement>(null);

  // Detail Drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isUploadingMore, setIsUploadingMore] = useState(false);
  const [isDeletingReq, setIsDeletingReq] = useState(false);
  const detailFileInputRef = useRef<HTMLInputElement>(null);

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
  const isRdHandler = isRdManager || myRdRole === 'handler';
  const canSeeAll = isRdHandler || myRdRole === 'viewer' || true; // Everyone can view R&D hub transparency; edit/manage is role-gated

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

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      if (!canSeeAll && r.createdById !== currentUser.id && r.assignedToId !== currentUser.id) return false;
      if (scopeFilter === 'mine' && r.createdById !== currentUser.id) return false;
      if (scopeFilter === 'assigned' && r.assignedToId !== currentUser.id) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (priorityFilter !== 'all' && r.priority !== priorityFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.code} ${r.title} ${r.description} ${r.targetApp}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, canSeeAll, currentUser.id, scopeFilter, categoryFilter, priorityFilter, statusFilter, searchTerm]);

  const stats = useMemo(
    () => ({
      total: requests.length,
      new: requests.filter((r) => r.status === 'new').length,
      inProgress: requests.filter((r) => r.status === 'in_progress').length,
      review: requests.filter((r) => r.status === 'review').length,
      done: requests.filter((r) => r.status === 'done').length,
      urgent: requests.filter((r) => r.priority === 'urgent' && r.status !== 'done' && r.status !== 'rejected').length,
    }),
    [requests]
  );

  const selectedRequest = useMemo(() => requests.find((r) => r.id === selectedId) || null, [requests, selectedId]);
  const selectedFiles = selectedRequest ? filesByReq.get(selectedRequest.id) || [] : [];
  const selectedComments = selectedRequest ? commentsByReq.get(selectedRequest.id) || [] : [];

  const canEditSelected = (req: RdRequest) =>
    isRdManager || isRdHandler || req.createdById === currentUser.id || req.assignedToId === currentUser.id;

  const handlerCandidates = useMemo(() => {
    const activeUsers = users.filter((u) => (u.layout || '').toLowerCase() !== 'delete');
    const rdIds = new Set(members.filter((m) => m.role === 'manager' || m.role === 'handler').map((m) => m.userId));
    return [...activeUsers].sort((a, b) => {
      const aRd = rdIds.has(a.id) ? 0 : 1;
      const bRd = rdIds.has(b.id) ? 0 : 1;
      if (aRd !== bRd) return aRd - bRd;
      return a.name.localeCompare(b.name);
    });
  }, [users, members]);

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
    setNewDueDate('');
    setNewFiles([]);
  };

  const extractClipboardFiles = (e: React.ClipboardEvent): File[] => {
    const items = Array.from(e.clipboardData?.items || []);
    const result: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const raw = item.getAsFile();
        if (raw) {
          const ext = raw.type.split('/')[1] || 'png';
          const isGeneric = !raw.name || raw.name === 'image.png';
          const file = isGeneric
            ? new File([raw], `screenshot_${Date.now()}_${result.length + 1}.${ext}`, { type: raw.type || 'image/png' })
            : raw;
          result.push(file);
        }
      }
    }
    return result;
  };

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
        dueDate: newDueDate ? new Date(`${newDueDate}T17:30:00`).toISOString() : undefined,
        existingCount: requests.length,
      });

      for (const f of newFiles) {
        await rdService.uploadFile(created.id, f, currentUser.id);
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
        prev.map((r) => (r.id === req.id ? { ...r, ...patch, assignedToId: patch.assignedToId === null ? undefined : patch.assignedToId ?? r.assignedToId, dueDate: patch.dueDate === null ? undefined : patch.dueDate ?? r.dueDate, updatedAt: new Date().toISOString() } : r))
      );

      const recipients = [req.createdById, req.assignedToId || '', ...(patch.assignedToId ? [patch.assignedToId] : [])];
      if (patch.status && patch.status !== req.status) {
        const stLabel = RD_STATUSES.find((s) => s.value === patch.status)?.label || patch.status;
        await notifyRdUsers(recipients, `R&D ${req.code} → ${stLabel}`, `${currentUser.name} moved "${req.title}" to ${stLabel}.`);
      } else if (patch.assignedToId && patch.assignedToId !== req.assignedToId) {
        const uName = userMap.get(patch.assignedToId)?.name || 'Member';
        await notifyRdUsers([patch.assignedToId], `R&D Assigned (${req.code})`, `${currentUser.name} assigned "${req.title}" to ${uName}.`);
      }
      if (toastMsg) pushToast('Updated', toastMsg, 'success');
    } catch (err: any) {
      console.error('Update R&D request failed:', err);
      pushToast('Error', err?.message || 'Could not update request.', 'error');
    }
  };

  const handleUploadMoreFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedRequest || !e.target.files?.length || isUploadingMore) return;
    setIsUploadingMore(true);
    try {
      for (const f of Array.from(e.target.files)) {
        await rdService.uploadFile(selectedRequest.id, f, currentUser.id);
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
    if (!selectedRequest || !commentInput.trim() || isSendingComment) return;
    setIsSendingComment(true);
    try {
      await rdService.addComment(selectedRequest.id, currentUser.id, commentInput.trim());
      await notifyRdUsers(
        [selectedRequest.createdById, selectedRequest.assignedToId || ''],
        `R&D Comment (${selectedRequest.code})`,
        `${currentUser.name}: ${commentInput.trim().slice(0, 120)}`
      );
      setCommentInput('');
      await loadAll(false);
    } catch (err: any) {
      pushToast('Error', err?.message || 'Could not send comment.', 'error');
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

          <div className="flex items-center rounded-[4px] border border-[var(--apex-base-border)] overflow-hidden text-[12px]">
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
                className={`px-3 h-[28px] transition-colors ${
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
              return (
                <div
                  key={st.value}
                  className="w-[268px] min-w-[268px] flex flex-col rounded-[6px] bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] overflow-hidden"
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
                        const assignee = req.assignedToId ? userMap.get(req.assignedToId) : undefined;
                        return (
                          <div
                            key={req.id}
                            onClick={() => setSelectedId(req.id)}
                            className={`p-2.5 rounded-[6px] border cursor-pointer transition-all bg-[var(--apex-base-bg)]/60 hover:bg-[var(--apex-control-hover-bg)]/50 ${
                              selectedId === req.id
                                ? 'border-[var(--apex-theme-action-bg)] ring-1 ring-[var(--apex-theme-action-bg)]/30'
                                : 'border-[var(--apex-base-border)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <span className="text-[10px] font-mono text-[#9A9A9A]">{req.code}</span>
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
                            <div className="text-[12px] font-semibold leading-snug line-clamp-2 mb-1.5">
                              {req.title}
                            </div>
                            <div className="text-[10px] text-[#9A9A9A] mb-2 truncate">{req.targetApp}</div>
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
                              {assignee ? (
                                <ApexAvatar
                                  src={assignee.avatar}
                                  name={assignee.name}
                                  initials={assignee.initials}
                                  color={assignee.color}
                                  size={22}
                                />
                              ) : (
                                <span className="text-[10px] text-[#9A9A9A] italic">Unassigned</span>
                              )}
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
                  <th className="px-3 w-[150px]">Assignee</th>
                  <th className="px-3 w-[60px] text-center">Files</th>
                  <th className="px-3 w-[95px]">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--apex-base-border)]">
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-10 text-[#9A9A9A]">
                      No R&D requests found.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => {
                    const cat = catMeta(req.category);
                    const pri = priMeta(req.priority);
                    const st = stMeta(req.status);
                    const requester = userMap.get(req.createdById);
                    const assignee = req.assignedToId ? userMap.get(req.assignedToId) : undefined;
                    const fCount = (filesByReq.get(req.id) || []).length;
                    return (
                      <tr
                        key={req.id}
                        onClick={() => setSelectedId(req.id)}
                        className="h-[42px] hover:bg-[var(--apex-control-hover-bg)]/40 cursor-pointer"
                      >
                        <td className="px-3 font-mono text-[11px] text-[#9A9A9A]">{req.code}</td>
                        <td className="px-3 font-medium truncate max-w-[280px]">{req.title}</td>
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
                          {assignee ? (
                            <div className="flex items-center gap-1.5">
                              <ApexAvatar src={assignee.avatar} name={assignee.name} initials={assignee.initials} color={assignee.color} size={22} />
                              <span className="truncate text-[11px]">{assignee.name}</span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#9A9A9A] italic">Unassigned</span>
                          )}
                        </td>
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
            onPaste={(e) => {
              const pasted = extractClipboardFiles(e);
              if (pasted.length > 0) {
                setNewFiles((prev) => [...prev, ...pasted]);
                pushToast('Pasted', `Added ${pasted.length} file(s) from clipboard.`, 'info');
              }
            }}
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
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Target Date (Optional)</label>
              <input
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="w-full h-[30px] px-2.5 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[12px]"
              />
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

      {/* Detail Side Drawer */}
      {selectedRequest && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div className="flex-1 bg-black/30" onClick={() => setSelectedId(null)} />
          <div
            onPaste={async (e) => {
              if (!canEditSelected(selectedRequest) || isUploadingMore) return;
              const pasted = extractClipboardFiles(e);
              if (pasted.length === 0) return;
              setIsUploadingMore(true);
              try {
                for (const f of pasted) {
                  await rdService.uploadFile(selectedRequest.id, f, currentUser.id);
                }
                await loadAll(false);
                pushToast('Uploaded', `Pasted ${pasted.length} file(s).`, 'success');
              } catch (err: any) {
                pushToast('Error', err?.message || 'Paste upload failed.', 'error');
              } finally {
                setIsUploadingMore(false);
              }
            }}
            className="w-[460px] max-w-[96vw] h-full bg-[var(--apex-control-bg)] border-l border-[var(--apex-popup-border)] flex flex-col shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[var(--apex-base-border)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--apex-base-bg)] text-[#9A9A9A]">
                  {selectedRequest.code}
                </span>
                <span className="text-[13px] font-semibold truncate">{selectedRequest.targetApp}</span>
              </div>
              <div className="flex items-center gap-1">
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

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <h3 className="text-[15px] font-semibold leading-snug select-text">{selectedRequest.title}</h3>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-[#9A9A9A]">
                  <span>By {userMap.get(selectedRequest.createdById)?.name || '-'}</span>
                  <span>·</span>
                  <span>{formatDateShort(selectedRequest.createdAt)}</span>
                </div>
              </div>

              {/* Metadata Controls */}
              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-[6px] bg-[var(--apex-base-bg)]/60 border border-[var(--apex-base-border)]">
                <div>
                  <label className="block text-[10px] text-[#9A9A9A] mb-1">Status</label>
                  <ApexSelect
                    value={selectedRequest.status}
                    disabled={!canEditSelected(selectedRequest)}
                    onChange={(v) => handleUpdateField(selectedRequest, { status: v as RdStatus }, 'Status updated.')}
                    options={RD_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#9A9A9A] mb-1">Priority</label>
                  <ApexSelect
                    value={selectedRequest.priority}
                    disabled={!canEditSelected(selectedRequest)}
                    onChange={(v) => handleUpdateField(selectedRequest, { priority: v as RdPriority })}
                    options={priorityList.map((p) => ({ value: p.value, label: p.label }))}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#9A9A9A] mb-1">Type</label>
                  <ApexSelect
                    value={selectedRequest.category}
                    disabled={!canEditSelected(selectedRequest)}
                    onChange={(v) => handleUpdateField(selectedRequest, { category: v as RdCategory })}
                    options={categoryList.map((c) => ({ value: c.value, label: c.label }))}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#9A9A9A] mb-1">Assignee</label>
                  <ApexSelect
                    value={selectedRequest.assignedToId || ''}
                    searchable
                    itemVariant="card"
                    disabled={!isRdManager && !isRdHandler}
                    onChange={(v) => handleUpdateField(selectedRequest, { assignedToId: v || null }, 'Assignee updated.')}
                    options={[
                      { value: '', label: 'Unassigned' },
                      ...handlerCandidates.map((u) => ({
                        value: u.id,
                        label: u.name,
                      })),
                    ]}
                    renderValue={renderUserCardValue}
                    renderOption={renderUserCardOption}
                  />
                </div>
                <div className="col-span-2 flex items-center justify-between text-[11px] pt-1">
                  <span className="flex items-center gap-1 text-[#9A9A9A]">
                    <Calendar size={12} /> Target Date
                  </span>
                  <input
                    type="date"
                    disabled={!canEditSelected(selectedRequest)}
                    value={selectedRequest.dueDate ? selectedRequest.dueDate.slice(0, 10) : ''}
                    onChange={(e) =>
                      handleUpdateField(selectedRequest, {
                        dueDate: e.target.value ? new Date(`${e.target.value}T17:30:00`).toISOString() : null,
                      })
                    }
                    className="h-[26px] px-2 rounded border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[11px] disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <div className="text-[11px] font-semibold text-[#9A9A9A] mb-1">Description</div>
                <div className="text-[12px] whitespace-pre-wrap leading-relaxed p-3 rounded-[6px] bg-[var(--apex-base-bg)]/50 border border-[var(--apex-base-border)] select-text">
                  {selectedRequest.description || '-'}
                </div>
              </div>

              {/* Attachments */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold text-[#9A9A9A]">
                    Attachments ({selectedFiles.length})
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
                        <Upload size={11} /> {isUploadingMore ? 'Uploading...' : 'Add file'}
                      </button>
                    </>
                  )}
                </div>

                {selectedFiles.length === 0 ? (
                  <div className="text-[11px] text-[#9A9A9A] italic py-2">No attachments.</div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedFiles.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-base-bg)]/40"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewFile(f)}
                          className="flex items-center gap-2 min-w-0 text-left hover:underline"
                        >
                          {renderFileIcon(f)}
                          <span className="text-[11px] truncate">{f.fileName}</span>
                          {f.fileSize > 0 && (
                            <span className="text-[10px] text-[#9A9A9A] shrink-0">({formatFileSize(f.fileSize)})</span>
                          )}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={f.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1 rounded hover:bg-[var(--apex-control-hover-bg)]"
                            title="Open in new tab"
                          >
                            <ExternalLink size={12} />
                          </a>
                          {(isRdManager || f.uploadedById === currentUser.id) && (
                            <button
                              type="button"
                              onClick={async () => {
                                await rdService.deleteFile(f.id);
                                await loadAll(false);
                              }}
                              className="p-1 rounded text-red-500 hover:bg-red-500/10"
                              title="Remove file"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Comments */}
              <div>
                <div className="text-[11px] font-semibold text-[#9A9A9A] mb-2">
                  Discussion ({selectedComments.length})
                </div>
                <div className="space-y-2 mb-3">
                  {selectedComments.length === 0 ? (
                    <div className="text-[11px] text-[#9A9A9A] italic">No comments yet.</div>
                  ) : (
                    selectedComments.map((c) => {
                      const u = c.userId ? userMap.get(c.userId) : undefined;
                      return (
                        <div key={c.id} className="p-2.5 rounded-[6px] bg-[var(--apex-base-bg)]/50 border border-[var(--apex-base-border)]">
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-1.5">
                              <ApexAvatar src={u?.avatar} name={u?.name || '?'} initials={u?.initials} color={u?.color} size={20} />
                              <span className="text-[11px] font-semibold">{u?.name || 'User'}</span>
                            </div>
                            <span className="text-[10px] text-[#9A9A9A]">{formatDateShort(c.createdAt)}</span>
                          </div>
                          <div className="text-[12px] whitespace-pre-wrap select-text">{c.body}</div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendComment();
                      }
                    }}
                    placeholder="Write a comment... (Enter to send)"
                    className="flex-1 p-2 rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[12px] focus:outline-none select-text"
                  />
                  <ApexActionButton
                    type="button"
                    loading={isSendingComment}
                    disabled={!commentInput.trim()}
                    onClick={handleSendComment}
                    className="px-3 h-[34px]"
                  >
                    <Send size={13} />
                  </ApexActionButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* File Preview Modal (Image / PDF / Video) */}
      {previewFile && (
        <div
          onClick={() => setPreviewFile(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--apex-control-bg)] rounded-[6px] max-w-[92vw] max-h-[90vh] w-[960px] flex flex-col overflow-hidden border border-[var(--apex-popup-border)]"
          >
            <div className="px-4 py-2 border-b border-[var(--apex-base-border)] flex items-center justify-between">
              <span className="text-[12px] font-semibold truncate">{previewFile.fileName}</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewFile.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[var(--apex-theme-action-bg)] hover:underline flex items-center gap-1"
                >
                  <ExternalLink size={12} /> Open
                </a>
                <button type="button" onClick={() => setPreviewFile(null)} className="apex-icon-btn">
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-black/20 min-h-[360px]">
              {isImageMime(previewFile.fileType, previewFile.fileName) ? (
                <img src={previewFile.fileUrl} alt={previewFile.fileName} className="max-w-full max-h-[75vh] object-contain rounded" />
              ) : isVideoMime(previewFile.fileType, previewFile.fileName) ? (
                <video src={previewFile.fileUrl} controls className="max-w-full max-h-[75vh] rounded" />
              ) : isPdfMime(previewFile.fileType, previewFile.fileName) ? (
                <iframe src={previewFile.fileUrl} title={previewFile.fileName} className="w-full h-[75vh] rounded bg-white" />
              ) : (
                <div className="text-center space-y-2 py-10">
                  <FileText size={32} className="mx-auto text-[#9A9A9A]" />
                  <div className="text-[12px]">Preview not available for this file type.</div>
                  <a
                    href={previewFile.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="apex-btn-primary inline-flex"
                  >
                    Download / Open
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
