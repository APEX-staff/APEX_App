import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { X, Bell, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { CallOverlay } from '@/components/messages/CallOverlay';
import { UpcomingAlertDialog } from '@/components/ui/UpcomingAlertDialog';
import { useCallStore } from '@/services/callService';
import { subscribeWebNavBridge } from '@/utils/webNavBridge';
import { useAppStore } from '@/store/useAppStore';
import { ApexDotsLoader } from '@/components/ui/ApexControls';
import { APP_VERSION } from '@/config/version';
import { getSupabase } from '@/services/supabase';
import { taskService } from '@/services/taskService';
import { notifyService } from '@/services/notifyService';

const TaskView = lazy(() => import('@/components/tasks/TaskView').then((m) => ({ default: m.TaskView })));
const UserView = lazy(() => import('@/components/users/UserView').then((m) => ({ default: m.UserView })));
const DashboardView = lazy(() => import('@/components/dashboard/DashboardView').then((m) => ({ default: m.DashboardView })));
const PlanView = lazy(() => import('@/components/plan/PlanView').then((m) => ({ default: m.PlanView })));
const MessageView = lazy(() => import('@/components/messages/MessageView').then((m) => ({ default: m.MessageView })));
const ProjectView = lazy(() => import('@/components/projects/ProjectView').then((m) => ({ default: m.ProjectView })));
const MeetingView = lazy(() => import('@/components/meeting/MeetingView').then((m) => ({ default: m.MeetingView })));
const RdView = lazy(() => import('@/components/rd/RdView').then((m) => ({ default: m.RdView })));
const PointsView = lazy(() => import('@/components/points/PointsView').then((m) => ({ default: m.PointsView })));
const NotifyView = lazy(() => import('@/components/notifications/NotifyView').then((m) => ({ default: m.NotifyView })));
const LeaveView = lazy(() => import('@/components/leave/LeaveView').then((m) => ({ default: m.LeaveView })));
const SetupView = lazy(() => import('@/components/setup/SetupView').then((m) => ({ default: m.SetupView })));
const TimeSheetView = lazy(() => import('@/components/timesheet/TimeSheetView').then((m) => ({ default: m.TimeSheetView })));
const QuickReviewView = lazy(() => import('@/components/quick/QuickReviewView').then((m) => ({ default: m.QuickReviewView })));

export const App: React.FC = () => {
  const {
    activeTab,
    authState,
    authEmail,
    authError,
    signInWithMicrosoft,
    signOutWeb,
    initData,
    isDarkMode,
    themeName,
    toasts,
    dismissToast,
    banners,
    dismissBanner,
    openNotification,
    borrowReviewNotify,
    setBorrowReviewNotify,
    currentUser,
    refreshNotifications,
    pushToast,
    isLoadingData,
    isTabLoading,
  } = useAppStore();

  useEffect(() => {
    initData();
    if (typeof window !== 'undefined' && !window.electronAPI?.getSystemUser) {
      const { data } = getSupabase().auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          initData();
        } else if (event === 'SIGNED_IN' && useAppStore.getState().authState !== 'authenticated') {
          initData();
        }
      });
      return () => data.subscription.unsubscribe();
    }
  }, [initData]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    document.documentElement.setAttribute('data-theme', themeName);
  }, [isDarkMode, themeName]);

  useEffect(() => {
    if (!currentUser?.id || authState !== 'authenticated') return;
    // Handle deep-link URL query parameters (e.g. opened from Quick Review -> Web)
    if (typeof window !== 'undefined' && window.location.search) {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('mode') !== 'quick-review') {
        const tab = qs.get('tab') || undefined;
        const taskId = qs.get('taskId') || undefined;
        const openMode = (qs.get('openMode') || undefined) as any;
        const roomId = qs.get('roomId') || undefined;
        const meetingId = qs.get('meetingId') || undefined;
        const leaveUserId = qs.get('leaveUserId') || undefined;
        const date = qs.get('date') || undefined;
        if (tab || taskId || roomId || meetingId || leaveUserId) {
          useAppStore.getState().openDeepLink({ tab, taskId, openMode, roomId, meetingId, leaveUserId, date });
          try {
            window.history.replaceState({}, '', window.location.pathname + window.location.hash);
          } catch {}
        }
      }
    }
    const cleanupCall = useCallStore.getState().initGlobalListener(currentUser.id);
    const isWebClient = typeof window !== 'undefined' && !window.electronAPI?.getSystemUser;
    const cleanupWebNav = isWebClient
      ? subscribeWebNavBridge(currentUser.id, (navPayload) => {
          useAppStore.getState().openDeepLink(navPayload);
        })
      : undefined;
    return () => {
      cleanupCall?.();
      cleanupWebNav?.();
    };
  }, [currentUser?.id, authState]);

  const [availableWebVersion, setAvailableWebVersion] = useState<string | null>(null);

  // On Web, poll ./version.json every 60s (and on tab focus) to notify user when a new version is deployed
  useEffect(() => {
    const isWebClient = typeof window !== 'undefined' && !window.electronAPI?.getSystemUser;
    if (!isWebClient) return;
    let cancelled = false;
    const checkVersion = async () => {
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const remote = typeof data?.version === 'string' ? data.version.trim() : '';
        if (!cancelled && remote && remote !== APP_VERSION) {
          setAvailableWebVersion(remote);
        }
      } catch {
        // ignore offline/network errors
      }
    };
    const timer = window.setInterval(checkVersion, 60000);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    const cleanups: Array<() => void> = [];
    if (window.electronAPI?.onNavigateTab) {
      cleanups.push(
        window.electronAPI.onNavigateTab((tab) => {
          useAppStore.getState().setActiveTab(tab as any);
        })
      );
    }
    if (window.electronAPI?.onNavigatePayload) {
      cleanups.push(
        window.electronAPI.onNavigatePayload((payload) => {
          useAppStore.getState().openDeepLink(payload);
        })
      );
    }
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, []);

  const canonicalTab = useMemo(() => {
    switch (activeTab) {
      case 'Dashboard':
      case 'dashboard':
        return 'Dashboard';
      case 'Task':
      case 'tasks':
      case 'mindmap':
        return 'Task';
      case 'Plan':
        return 'Plan';
      case 'User':
        return 'User';
      case 'Message':
      case 'messages':
        return 'Message';
      case 'Project':
        return 'Project';
      case 'Meeting':
      case 'meeting':
        return 'Meeting';
      case 'RD':
      case 'rd':
        return 'RD';
      case 'Points':
      case 'points':
        return 'Points';
      case 'Notify':
      case 'notifications':
        return 'Notify';
      case 'Leave':
      case 'leave':
        return 'Leave';
      case 'Setup':
      case 'settings':
        return 'Setup';
      case 'TimeSheet':
      case 'timesheet':
        return 'TimeSheet';
      default:
        return 'Task';
    }
  }, [activeTab]);

  // Keep every visited tab mounted so switching tabs NEVER resets sub-tabs, filters, or scroll state
  const [visitedTabs, setVisitedTabs] = useState<string[]>(() => [canonicalTab]);
  useEffect(() => {
    setVisitedTabs((prev) => (prev.includes(canonicalTab) ? prev : [...prev, canonicalTab]));
  }, [canonicalTab]);

  const tabViews: Array<{ key: string; element: React.ReactNode }> = [
    { key: 'Dashboard', element: <DashboardView /> },
    { key: 'Task', element: <TaskView /> },
    { key: 'Plan', element: <PlanView /> },
    { key: 'User', element: <UserView /> },
    { key: 'Message', element: <MessageView /> },
    { key: 'Project', element: <ProjectView /> },
    { key: 'Meeting', element: <MeetingView /> },
    { key: 'RD', element: <RdView /> },
    { key: 'Points', element: <PointsView /> },
    { key: 'Notify', element: <NotifyView /> },
    { key: 'Leave', element: <LeaveView /> },
    { key: 'Setup', element: <SetupView /> },
    { key: 'TimeSheet', element: <TimeSheetView /> },
  ];

  const themeShellClass =
    themeName === 'Spring'
      ? 'bg-[#F4F9F4] text-[#1F1F1F]'
      : themeName === 'Summer'
      ? 'bg-[#FFFDF5] text-[#1F1F1F]'
      : themeName === 'Autumn'
      ? 'bg-[#FAF5F0] text-[#1F1F1F]'
      : themeName === 'Winter'
      ? 'bg-[#F0F7FF] text-[#0F172A]'
      : isDarkMode
      ? 'dark bg-[#3A3A3A] text-[#F3F3F3]'
      : 'bg-[#F3F3F3] text-[#1F1F1F]';

  const handleGlobalBorrowDecision = async (decision: 'approved' | 'rejected') => {
    if (!borrowReviewNotify?.borrowId) return;
    try {
      await taskService.decideTaskBorrow(borrowReviewNotify.borrowId, decision);
      await notifyService.markAsRead(borrowReviewNotify.id);
      if (borrowReviewNotify.createById) {
        await notifyService.insertNotify({
          send_to_id: borrowReviewNotify.createById,
          create_by_id: currentUser.id,
          kind: decision === 'approved' ? 'borrow_yes' : 'borrow_no',
          title: decision === 'approved' ? 'Borrow Approved' : 'Borrow Rejected',
          body: borrowReviewNotify.body,
          task_id: borrowReviewNotify.taskId || undefined,
          borrow_id: borrowReviewNotify.borrowId,
        });
      }
      await refreshNotifications();
      setBorrowReviewNotify(null);
      pushToast(
        decision === 'approved' ? 'Approved' : 'Rejected',
        `Borrow request ${decision}.`,
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err) {
      console.error('Borrow decision failed:', err);
      pushToast('Error', 'Could not update borrow request.', 'error');
    }
  };

  const isWeb = typeof window !== 'undefined' && !window.electronAPI?.getSystemUser;
  if (isWeb && authState !== 'authenticated') {
    return (
      <div className={`flex h-screen w-screen items-center justify-center p-4 select-none ${themeShellClass}`}>
        <div className="w-full max-w-[380px] rounded-[6px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] p-6 shadow-lg text-center space-y-4">
          <div className="text-[20px] font-bold tracking-tight">APEX App</div>
          {authState === 'checking' ? (
            <div className="text-[12px] text-[#9A9A9A] py-4">Checking Outlook session...</div>
          ) : (
            <>
              <div className="text-[12px] text-[#9A9A9A]">
                Sign in with your company Microsoft / Outlook account to continue.
              </div>
              {authError && (
                <div className="text-[12px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-[4px] p-2.5 text-left">
                  {authError}
                </div>
              )}
              <button
                type="button"
                onClick={() => signInWithMicrosoft()}
                className="w-full h-[38px] rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] hover:opacity-90 text-[13px] font-medium flex items-center justify-center space-x-2.5 transition-opacity"
              >
                <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true">
                  <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                  <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                </svg>
                <span>Sign in with Microsoft</span>
              </button>
              {authEmail && (
                <button
                  type="button"
                  onClick={() => signOutWeb()}
                  className="text-[11px] text-[#9A9A9A] hover:underline"
                >
                  Sign out ({authEmail})
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  const isQuickReview =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'quick-review';

  if (isQuickReview) {
    return (
      <div className={themeShellClass}>
        <Suspense
          fallback={
            <div className="flex h-screen w-screen items-center justify-center bg-[var(--apex-base-bg)]">
              <ApexDotsLoader dotSize={10} />
            </div>
          }
        >
          <QuickReviewView />
        </Suspense>
        <CallOverlay />
        <UpcomingAlertDialog compact />

        {/* Web Auto-Update Banner */}
        {availableWebVersion && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-[#1A1A1A] dark:bg-[#F3F3F3] text-white dark:text-[#1F1F1F] rounded-[6px] px-4 py-2 shadow-xl border border-white/15 dark:border-black/15 flex items-center space-x-3 text-[12px]">
            <span>
              New version <strong>v{availableWebVersion}</strong> is available (current: v{APP_VERSION}).
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-2.5 py-1 rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-semibold hover:opacity-90"
            >
              Reload
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex h-screen w-screen overflow-hidden ${themeShellClass}`}>
      {/* 1:1 WPF 70px Sidebar */}
      <Sidebar />

      {/* Main Content Area (keep visited tabs mounted to preserve all tab state) */}
      <main className="flex-1 flex flex-col h-full overflow-hidden relative">
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center bg-[var(--apex-base-bg)]/45 backdrop-blur-md">
              <ApexDotsLoader dotSize={11} />
            </div>
          }
        >
          {tabViews.map(({ key, element }) =>
            visitedTabs.includes(key) ? (
              <div
                key={key}
                className={
                  canonicalTab === key
                    ? 'flex-1 flex flex-col h-full w-full overflow-hidden'
                    : 'hidden'
                }
              >
                {element}
              </div>
            ) : null
          )}
        </Suspense>

        {(isLoadingData || isTabLoading) && (
          <div
            aria-label="Loading tab"
            className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--apex-base-bg)]/45 backdrop-blur-md"
          >
            <ApexDotsLoader dotSize={11} />
          </div>
        )}

        <CallOverlay />
        <UpcomingAlertDialog />

        {/* Web Auto-Update Banner */}
        {availableWebVersion && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-[#1A1A1A] dark:bg-[#F3F3F3] text-white dark:text-[#1F1F1F] rounded-[6px] px-4 py-2 shadow-xl border border-white/15 dark:border-black/15 flex items-center space-x-3 text-[12px]">
            <span>
              New version <strong>v{availableWebVersion}</strong> is available (current: v{APP_VERSION}).
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-2.5 py-1 rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-semibold hover:opacity-90"
            >
              Reload
            </button>
          </div>
        )}

        {/* Global Borrow Request Review Overlay */}
        {borrowReviewNotify && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-[#1E1E1E] rounded-lg p-5 w-[400px] shadow-2xl space-y-3 border border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm text-gray-900 dark:text-white">Borrow Request Review</h3>
                <button onClick={() => setBorrowReviewNotify(null)} className="text-gray-400 hover:text-gray-700 dark:hover:text-white">
                  <X size={16} />
                </button>
              </div>
              <div className="text-xs font-medium text-gray-800 dark:text-gray-200">{borrowReviewNotify.title}</div>
              <p className="text-xs text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-[#262626] p-2.5 rounded border border-gray-200 dark:border-gray-700">
                {borrowReviewNotify.body}
              </p>
              <div className="flex justify-end space-x-2 pt-1">
                <button
                  onClick={() => setBorrowReviewNotify(null)}
                  className="px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-xs"
                >
                  Close
                </button>
                <button
                  onClick={() => handleGlobalBorrowDecision('rejected')}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-medium"
                >
                  Reject
                </button>
                <button
                  onClick={() => handleGlobalBorrowDecision('approved')}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-medium"
                >
                  Approve
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Global Floating Notification Banners (top-right) */}
        {banners.length > 0 && (
          <div className="fixed top-3 right-3 z-50 flex flex-col space-y-2 w-80 pointer-events-none">
            {banners.map((b) => (
              <div
                key={b.id}
                onClick={() => {
                  openNotification(b);
                  dismissBanner(b.id);
                }}
                className="pointer-events-auto bg-white dark:bg-[#252525] border border-blue-200 dark:border-blue-800 rounded-lg shadow-xl p-3 flex items-start space-x-2.5 cursor-pointer hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors animate-in slide-in-from-right-4"
              >
                <Bell size={16} className="text-blue-600 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-gray-900 dark:text-white truncate">{b.title}</div>
                  <div className="text-[11px] text-gray-600 dark:text-gray-300 line-clamp-2 mt-0.5">{b.body}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    dismissBanner(b.id);
                  }}
                  className="text-gray-400 hover:text-gray-700 dark:hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Global Snackbar Stack (bottom-right, 1:1 Snackbar.xaml) */}
        {toasts.length > 0 && (
          <div className="fixed bottom-4 right-4 z-50 flex flex-col space-y-2 pointer-events-none">
            {toasts.map((t) => (
              <div
                key={t.id}
                className="pointer-events-auto min-w-[280px] max-w-[420px] bg-[#323232] dark:bg-[#111111] text-white dark:text-[#F5F5F5] rounded-[4px] px-[14px] py-[10px] flex items-center justify-between space-x-3 shadow-md"
              >
                <div className="flex-1 min-w-0 text-[12px]">
                  <span className="font-semibold">{t.title || t.message}</span>
                  {t.body && <span className="ml-1.5 opacity-90">{t.body}</span>}
                </div>
                <button
                  onClick={() => dismissToast(t.id)}
                  className="text-white/70 hover:text-white shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
