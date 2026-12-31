import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock, ExternalLink, Video, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

type AlertItem =
  | {
      key: string;
      kind: 'meeting';
      id: string;
      title: string;
      subtitle: string;
      targetMs: number;
      meetingLink?: string;
    }
  | {
      key: string;
      kind: 'task';
      id: string;
      title: string;
      subtitle: string;
      targetMs: number;
      thresholdMin: number;
    };

const STORAGE_KEY = 'apex_upcoming_alerts_v1';
const MEETING_WARN_MS = 10 * 60_000; // 10 minutes before meeting start
const TASK_MAX_WARN_MS = 30 * 60_000; // 30 minutes before task deadline
const TASK_MIN_WARN_MS = 5 * 60_000; // floor for ultra-short tasks

function loadDismissed(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    // Prune entries older than 3 days
    const cutoff = Date.now() - 3 * 24 * 3600_000;
    const clean: Record<string, number> = {};
    Object.entries(parsed).forEach(([k, v]) => {
      if (typeof v === 'number' && v > cutoff) clean[k] = v;
    });
    return clean;
  } catch {
    return {};
  }
}

function saveDismissed(map: Record<string, number>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  if (isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const UpcomingAlertDialog: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { currentUser, tasks, myUpcomingMeetings, setActiveTab, setActiveChatTaskId } = useAppStore();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState<Record<string, number>>(() => loadDismissed());

  // Pure in-RAM clock tick every 15s (ZERO DB queries!)
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const activeAlerts = useMemo<AlertItem[]>(() => {
    if (!currentUser?.id) return [];
    const list: AlertItem[] = [];

    // 1) Upcoming Meetings within 10 minutes
    for (const m of myUpcomingMeetings) {
      if (m.status !== 'scheduled' || (m.layout || '').toLowerCase() === 'delete') continue;
      const isMine = m.organizerId === currentUser.id || m.attendeeIds.includes(currentUser.id);
      if (!isMine) continue;
      const startMs = new Date(m.startAt).getTime();
      if (isNaN(startMs)) continue;
      const diff = startMs - nowMs;
      if (diff > 0 && diff <= MEETING_WARN_MS) {
        const key = `meeting:${m.id}:${m.startAt}`;
        if (!dismissed[key]) {
          list.push({
            key,
            kind: 'meeting',
            id: m.id,
            title: m.title || 'Meeting',
            subtitle: `${formatClock(startMs)}${m.locationLabel ? ` · ${m.locationLabel}` : ''}`,
            targetMs: startMs,
            meetingLink: m.meetingLink,
          });
        }
      }
    }

    // 2) Upcoming Task deadlines within min(30 min, 1/4 task duration)
    for (const tk of tasks) {
      if (tk.isDeleted) continue;
      if (tk.assignedToId !== currentUser.id) continue;
      // Only warn active unfinished tasks (New=1 or Start=2)
      if (tk.status !== 1 && tk.status !== 2) continue;
      if (!tk.plannedEnd) continue;
      const endMs = new Date(tk.plannedEnd).getTime();
      if (isNaN(endMs)) continue;
      const diff = endMs - nowMs;
      if (diff <= 0) continue;

      let durationMs = 0;
      if (tk.hoursPlanned && tk.hoursPlanned > 0) {
        durationMs = tk.hoursPlanned * 3600_000;
      } else {
        const startIso = tk.startedAt || tk.plannedStart;
        if (startIso) {
          const sMs = new Date(startIso).getTime();
          if (!isNaN(sMs) && endMs > sMs) durationMs = endMs - sMs;
        }
      }
      const quarterMs = durationMs > 0 ? durationMs / 4 : TASK_MAX_WARN_MS;
      const thresholdMs = Math.min(TASK_MAX_WARN_MS, Math.max(TASK_MIN_WARN_MS, quarterMs));

      if (diff <= thresholdMs) {
        const key = `task:${tk.id}:${tk.plannedEnd}`;
        if (!dismissed[key]) {
          list.push({
            key,
            kind: 'task',
            id: tk.id,
            title: tk.name || 'Task',
            subtitle: `Deadline ${formatClock(endMs)}${tk.projectName ? ` · ${tk.projectName}` : ''}`,
            targetMs: endMs,
            thresholdMin: Math.round(thresholdMs / 60_000),
          });
        }
      }
    }

    // Soonest first
    return list.sort((a, b) => a.targetMs - b.targetMs);
  }, [currentUser?.id, myUpcomingMeetings, tasks, nowMs, dismissed]);

  const current = activeAlerts[0];
  if (!current) return null;

  const minsLeft = Math.max(1, Math.ceil((current.targetMs - nowMs) / 60_000));
  const isMeeting = current.kind === 'meeting';

  const handleDismiss = () => {
    const next = { ...dismissed, [current.key]: Date.now() };
    setDismissed(next);
    saveDismissed(next);
  };

  const openWebUrl = (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    const url = `https://apex-staff.github.io/APEX_App/?${qs}`;
    if (window.electronAPI?.openPath) {
      window.electronAPI.openPath(url);
    } else {
      window.open(url, '_blank', 'noopener');
    }
  };

  const handleOpen = () => {
    handleDismiss();
    if (isMeeting) {
      if (compact) {
        openWebUrl({ tab: 'Meeting', meetingId: current.id });
      } else {
        setActiveTab('Meeting');
        useAppStore.getState().setActiveMeetingId(current.id);
      }
    } else {
      if (compact) {
        openWebUrl({ tab: 'Task', taskId: current.id, openMode: 'chat' });
      } else {
        setActiveTab('Task');
        useAppStore.getState().setActiveTaskAction('chat');
        setActiveChatTaskId(current.id);
      }
    }
  };

  const handleJoinLink = () => {
    if (!isMeeting || !current.meetingLink) return;
    handleDismiss();
    if (window.electronAPI?.openPath) {
      window.electronAPI.openPath(current.meetingLink);
    } else {
      window.open(current.meetingLink, '_blank', 'noopener');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[90] flex items-center justify-center bg-black/45 backdrop-blur-[1px] ${
        compact ? 'p-2' : 'p-4'
      }`}
    >
      <div
        className={`w-full rounded-[6px] border shadow-2xl bg-[var(--apex-control-bg)] border-[var(--apex-base-border)] text-[var(--apex-control-fg)] overflow-hidden ${
          compact ? 'max-w-[260px]' : 'max-w-[400px]'
        }`}
      >
        <div
          className={`px-3 py-2 flex items-center justify-between text-white ${
            isMeeting ? 'bg-[#2563EB]' : 'bg-[#D97706]'
          }`}
        >
          <div className="flex items-center space-x-2 min-w-0">
            {isMeeting ? <Video size={compact ? 14 : 16} /> : <AlertTriangle size={compact ? 14 : 16} />}
            <span className={`font-bold truncate ${compact ? 'text-[11px]' : 'text-[13px]'}`}>
              {isMeeting ? 'Upcoming Meeting' : 'Task Deadline Alert'}
            </span>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold tabular-nums">
              {minsLeft}m left
            </span>
            <button
              type="button"
              onClick={handleDismiss}
              className="text-white/80 hover:text-white"
              title="Dismiss"
            >
              <X size={compact ? 14 : 16} />
            </button>
          </div>
        </div>

        <div className={`${compact ? 'p-2.5 space-y-2' : 'p-4 space-y-3'}`}>
          <div className={`font-semibold leading-snug ${compact ? 'text-[12px]' : 'text-[14px]'}`}>
            {current.title}
          </div>
          <div className={`flex items-center space-x-1.5 text-[var(--apex-control-disabled-fg)] ${compact ? 'text-[10px]' : 'text-[12px]'}`}>
            <Clock size={compact ? 12 : 14} className="shrink-0" />
            <span className="truncate">{current.subtitle}</span>
          </div>
          {activeAlerts.length > 1 && (
            <div className="text-[10px] text-[var(--apex-control-disabled-fg)]">
              +{activeAlerts.length - 1} more upcoming alert(s)
            </div>
          )}

          <div className={`flex items-center justify-end gap-1.5 ${compact ? 'pt-1 flex-wrap' : 'pt-2'}`}>
            <button
              type="button"
              onClick={handleDismiss}
              className={`rounded-[4px] border border-[var(--apex-base-border)] hover:bg-[var(--apex-control-hover-bg)] font-medium ${
                compact ? 'px-2 h-[26px] text-[10px]' : 'px-3 h-[30px] text-[12px]'
              }`}
            >
              Dismiss
            </button>
            {isMeeting && current.meetingLink && (
              <button
                type="button"
                onClick={handleJoinLink}
                className={`rounded-[4px] bg-emerald-600 hover:bg-emerald-700 text-white font-medium flex items-center space-x-1 ${
                  compact ? 'px-2 h-[26px] text-[10px]' : 'px-3 h-[30px] text-[12px]'
                }`}
              >
                <ExternalLink size={compact ? 10 : 12} />
                <span>Join</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpen}
              className={`rounded-[4px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] font-medium ${
                compact ? 'px-2.5 h-[26px] text-[10px]' : 'px-3.5 h-[30px] text-[12px]'
              }`}
            >
              {isMeeting ? 'Open Meeting' : 'Open Task'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
