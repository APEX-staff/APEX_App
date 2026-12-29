import React, { useState, useMemo } from 'react';
import { RotateCw, ChevronDown, Check, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { taskService } from '@/services/taskService';
import { notifyService } from '@/services/notifyService';
import { NotificationItem } from '@/types';
import { ApexSelect } from '@/components/ui/ApexControls';

const classifyKind = (n: NotificationItem): 'Task' | 'TimeSheet' | 'Leave' | 'Message' | 'Meeting' | 'R&D' | 'Other' => {
  const k = (n.kind || '').toLowerCase();
  const title = (n.title || '').toLowerCase();
  const body = (n.body || '').toLowerCase();
  if (k === 'leave') return 'Leave';
  if (k === 'timesheet' || title.includes('timesheet') || body.includes('timesheet')) return 'TimeSheet';
  if (k === 'rd' || title.startsWith('[r&d]') || title.startsWith('r&d ')) return 'R&D';
  if (k === 'meeting' || title.startsWith('[meeting]') || title.startsWith('meeting ')) return 'Meeting';
  if (k === 'message' || Boolean(n.roomId)) return 'Message';
  if (
    Boolean(n.taskId) ||
    k.startsWith('task') ||
    ['assign', 'like', 'share', 'borrow', 'borrow_yes', 'borrow_no'].includes(k)
  ) {
    return 'Task';
  }
  return 'Other';
};

export const NotifyView: React.FC = () => {
  const {
    notifications,
    markAllNotificationsAsRead,
    markNotificationAsRead,
    refreshNotifications,
    openNotification,
    currentUser,
    users,
    initData,
    pushToast,
  } = useAppStore();

  const [activeFilter, setActiveFilter] = useState<'All' | 'Task' | 'TimeSheet' | 'Leave' | 'Message' | 'Meeting' | 'R&D' | 'Other'>('All');
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
  const [decidedBorrowIds, setDecidedBorrowIds] = useState<Record<string, 'approved' | 'rejected'>>({});
  const [borrowReviewItem, setBorrowReviewItem] = useState<NotificationItem | null>(null);

  const filteredNotifications = useMemo(() => {
    const list =
      activeFilter === 'All'
        ? notifications
        : notifications.filter((n) => classifyKind(n) === activeFilter);
    return [...list].sort((a, b) => {
      if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [notifications, activeFilter]);

  const filteredUnreadCount = useMemo(
    () => filteredNotifications.filter((n) => !n.isRead).length,
    [filteredNotifications]
  );

  const formatTimeLabel = (iso: string) => {
    try {
      const d = new Date(iso);
      const diffMs = Date.now() - d.getTime();
      const mins = Math.floor(diffMs / 60000);
      if (mins < 1) return 'now';
      if (mins < 60) return `${mins}m`;
      const now = new Date();
      if (d.toDateString() === now.toDateString()) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      }
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
    } catch {
      return '';
    }
  };

  const getBadgeLabel = (kind?: string) => {
    const k = (kind || '').toLowerCase();
    const map: Record<string, string> = {
      message: 'Chat',
      task_assign: 'Task',
      assign: 'Task Assign',
      task_complete: 'Done',
      task_check: 'Check',
      task_recheck: 'Recheck',
      task_start: 'Start',
      task_file: 'File',
      task_chat: 'Task chat',
      rd: 'R&D',
      meeting: 'Meeting',
      like: 'Like',
      leave: 'Leave',
      timesheet: 'TimeSheet',
      borrow: 'Borrow',
      borrow_yes: 'Borrow Approved',
      borrow_no: 'Borrow Denied',
      share: 'Share',
      received: 'Received',
    };
    return map[k] || kind || 'Info';
  };

  const handleBorrowDecision = async (e: React.MouseEvent | null, item: NotificationItem, approved: boolean) => {
    if (e) e.stopPropagation();
    if (!item.borrowId) return;
    try {
      await taskService.decideTaskBorrow(item.borrowId, approved ? 'approved' : 'rejected');
      await markNotificationAsRead(item.id);
      setDecidedBorrowIds((prev) => ({ ...prev, [item.id]: approved ? 'approved' : 'rejected' }));
      if (item.createById) {
        await notifyService.insertNotify({
          send_to_id: item.createById,
          create_by_id: currentUser.id,
          kind: approved ? 'borrow_yes' : 'borrow_no',
          title: approved ? 'Borrow Approved' : 'Borrow Denied',
          body: item.body || `${currentUser.name} ${approved ? 'approved' : 'rejected'} your borrow request.`,
          task_id: item.taskId,
          borrow_id: item.borrowId,
        });
      }
      setBorrowReviewItem(null);
      pushToast(approved ? 'Approved' : 'Rejected', 'Borrow request updated.', approved ? 'success' : 'info');
    } catch (err) {
      console.error('Borrow decision failed:', err);
      pushToast('Error', 'Could not update borrow request.', 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--apex-base-bg)] select-none text-[var(--apex-base-fg)]">
      {/* Top Filter Bar (NotifyView.xaml:22-67) */}
      <div className="flex items-center justify-between px-3 pt-4 pb-2.5 text-[12px]">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => refreshNotifications()}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} />
          </button>

          <button
            onClick={() => markAllNotificationsAsRead()}
            className="px-3 h-[30px] bg-[var(--apex-control-bg)] border border-[var(--apex-control-border)] rounded-[4px] text-[12px] font-medium hover:bg-[var(--apex-control-hover-bg)] hover:border-[var(--apex-control-hover-border)] text-[var(--apex-control-fg)]"
          >
            Mark all read
          </button>

          <ApexSelect
            value={activeFilter}
            onChange={(v) => setActiveFilter(v as typeof activeFilter)}
            className="w-[140px]"
            options={(['All', 'Task', 'TimeSheet', 'Leave', 'Message', 'Meeting', 'R&D', 'Other'] as const).map((f) => ({
              value: f,
              label: f,
            }))}
          />
        </div>

        <div className="text-[12px] opacity-70 pr-1">Unread: {filteredUnreadCount}</div>
      </div>

      {/* Notifications Card List (NotifyView.xaml:68-207) */}
      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1.5">
        {filteredNotifications.length === 0 ? (
          <div className="text-center text-xs text-[#9A9A9A] py-12">No notifications.</div>
        ) : (
          filteredNotifications.map((item) => {
            const fromUser = item.createById ? users.find((u) => u.id === item.createById) : undefined;
            const isBorrow = (item.kind || '').toLowerCase() === 'borrow' && Boolean(item.borrowId);
            const borrowDecision = decidedBorrowIds[item.id];
            const timeLabel = formatTimeLabel(item.createdAt);
            const fromLabel = fromUser?.name || fromUser?.email || item.fromName || 'System';

            return (
              <div key={item.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openNotification(item)}
                  className={`flex-1 min-w-0 text-left rounded-[4px] border px-2.5 py-2 transition-colors ${
                    !item.isRead
                      ? 'bg-[var(--apex-control-check-bg)] border-[var(--apex-control-check-border)] font-semibold'
                      : 'bg-[var(--apex-control-bg)] border-[var(--apex-control-border)] font-normal'
                  } hover:bg-[var(--apex-control-hover-bg)] hover:border-[var(--apex-control-hover-border)]`}
                >
                  <div className="grid grid-cols-[10px_1fr_auto_auto] items-center gap-x-2">
                    <span
                      className={`w-2 h-2 rounded-full bg-[var(--apex-badge-bg)] ${
                        item.isRead ? 'opacity-0' : 'opacity-100'
                      }`}
                    />
                    <div className="min-w-0 pr-2">
                      <div className={`text-[13px] truncate ${!item.isRead ? 'font-bold' : 'font-normal'}`}>
                        {item.title}
                      </div>
                      <div className="text-[12px] opacity-70 truncate mt-0.5">{item.body}</div>
                      <div className="text-[11px] opacity-45 truncate mt-0.5">
                        {fromLabel} · {timeLabel}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-[4px] text-[11px] bg-[var(--apex-control-hover-bg)] text-[var(--apex-base-fg)] shrink-0">
                      {getBadgeLabel(item.kind)}
                    </span>
                    <span className="text-[11px] opacity-50 shrink-0 pl-1">{timeLabel}</span>
                  </div>
                </button>

                {isBorrow && !borrowDecision && (
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleBorrowDecision(e, item, true)}
                      className="px-3 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] text-[12px] font-medium hover:opacity-90"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleBorrowDecision(e, item, false)}
                      className="px-3 h-[30px] rounded-[4px] bg-[var(--apex-control-bg)] border border-[var(--apex-control-border)] hover:bg-[var(--apex-control-hover-bg)] text-[var(--apex-control-fg)] text-[12px]"
                    >
                      Reject
                    </button>
                  </div>
                )}
                {borrowDecision && (
                  <span className="text-[11px] font-semibold uppercase opacity-60 shrink-0 px-2">
                    {borrowDecision}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Borrow Review Overlay */}
      {borrowReviewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] rounded-[4px] p-5 w-[400px] border border-gray-200 dark:border-[#4E4E4E] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Borrow Request Review</h3>
              <button onClick={() => setBorrowReviewItem(null)}><X size={16} /></button>
            </div>
            <div className="text-xs font-medium">{borrowReviewItem.title}</div>
            <div className="text-xs text-gray-600 dark:text-gray-300">{borrowReviewItem.body}</div>
            <div className="flex justify-end space-x-2 pt-2">
              <button
                onClick={() => handleBorrowDecision(null, borrowReviewItem, false)}
                className="px-3 py-1.5 rounded bg-red-600 text-white text-xs font-medium"
              >
                Reject
              </button>
              <button
                onClick={() => handleBorrowDecision(null, borrowReviewItem, true)}
                className="px-4 py-1.5 rounded bg-emerald-600 text-white text-xs font-medium"
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
