import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { RotateCw, Award, Users, List as ListIcon } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { taskPointService, TaskPointRecord } from '@/services/taskPointService';
import { getSupabase } from '@/services/supabase';
import { ApexAvatar, ApexDotsLoader, ApexSelect, ApexTextBox } from '@/components/ui/ApexControls';

const formatDateShort = (iso?: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const formatPts = (n: number) => (n > 0 ? `+${n}` : String(n));

const ptsClass = (n: number) =>
  n > 0
    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
    : n < 0
    ? 'text-red-600 dark:text-red-400 font-semibold'
    : 'text-[#9A9A9A]';

export const PointsView: React.FC = () => {
  const { users, tasks, projects, can, pushToast } = useAppStore();

  const now = new Date();
  const [records, setRecords] = useState<TaskPointRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'summary' | 'detail'>('summary');
  const [yearFilter, setYearFilter] = useState<string>(String(now.getFullYear()));
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [userFilter, setUserFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const loadPoints = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      const data = await taskPointService.fetchAllPoints();
      setRecords(data);
    } catch (err) {
      console.error('Failed to load task points:', err);
      pushToast('Error', 'Could not load points data.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadPoints(true);
    const supabase = getSupabase();
    const ch = supabase
      .channel('points-view-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_Task_Point' }, () => loadPoints(false))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadPoints]);

  const availableTeams = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const u = r.userId ? userMap.get(r.userId) : undefined;
      const tm = (r.team || u?.team || '').trim();
      if (tm) set.add(tm);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records, userMap]);

  const availableYears = useMemo(() => {
    const set = new Set<string>([String(now.getFullYear())]);
    records.forEach((r) => {
      if (r.scoredAt) set.add(String(new Date(r.scoredAt).getFullYear()));
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      const u = r.userId ? userMap.get(r.userId) : undefined;
      const t = taskMap.get(r.taskId);
      const p = t?.projectId ? projectMap.get(t.projectId) : undefined;
      const team = (r.team || u?.team || '').trim();

      if (yearFilter !== 'all' && r.scoredAt) {
        if (String(new Date(r.scoredAt).getFullYear()) !== yearFilter) return false;
      }
      if (monthFilter !== 'all' && r.scoredAt) {
        if (String(new Date(r.scoredAt).getMonth() + 1) !== monthFilter) return false;
      }
      if (teamFilter !== 'all' && team.toLowerCase() !== teamFilter.toLowerCase()) return false;
      if (userFilter !== 'all' && r.userId !== userFilter) return false;
      if (q) {
        const hay = `${t?.name || ''} ${p?.key || ''} ${p?.name || ''} ${u?.name || ''} ${team}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, userMap, taskMap, projectMap, yearFilter, monthFilter, teamFilter, userFilter, searchTerm]);

  const stats = useMemo(() => {
    let timeline = 0;
    let ot = 0;
    let qa = 0;
    let total = 0;
    filteredRecords.forEach((r) => {
      timeline += r.timelinePoint;
      ot += r.otPoint;
      qa += r.qaPoint;
      total += r.totalPoint;
    });
    return { count: filteredRecords.length, timeline, ot, qa, total };
  }, [filteredRecords]);

  const userSummaries = useMemo(() => {
    const map = new Map<
      string,
      { userId: string; name: string; team: string; count: number; timeline: number; ot: number; qa: number; total: number }
    >();
    filteredRecords.forEach((r) => {
      const uid = r.userId || 'unknown';
      const u = r.userId ? userMap.get(r.userId) : undefined;
      const existing = map.get(uid) || {
        userId: uid,
        name: u?.name || 'Unknown',
        team: r.team || u?.team || '-',
        count: 0,
        timeline: 0,
        ot: 0,
        qa: 0,
        total: 0,
      };
      existing.count += 1;
      existing.timeline += r.timelinePoint;
      existing.ot += r.otPoint;
      existing.qa += r.qaPoint;
      existing.total += r.totalPoint;
      map.set(uid, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [filteredRecords, userMap]);

  if (!can('can_view_points')) {
    return (
      <div className="flex-1 flex items-center justify-center text-[13px] text-[#9A9A9A]">
        You do not have permission to view Points.
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--apex-base-bg)] text-[var(--apex-base-fg)] select-none">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--apex-control-bg)] border-b border-[var(--apex-base-border)] shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => loadPoints(true)} className="apex-icon-btn" title="Refresh">
            <RotateCw size={17} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox value={searchTerm} onChange={setSearchTerm} hint="Search task, user, project..." isSearch className="w-[210px]" />

          <div className="grid grid-cols-2 w-[180px] rounded-[4px] border border-[var(--apex-base-border)] overflow-hidden text-[12px] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`h-[28px] flex items-center justify-center gap-1 transition-colors ${
                viewMode === 'summary'
                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-medium'
                  : 'bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)]'
              }`}
            >
              <Users size={12} /> Summary
            </button>
            <button
              type="button"
              onClick={() => setViewMode('detail')}
              className={`h-[28px] flex items-center justify-center gap-1 transition-colors ${
                viewMode === 'detail'
                  ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] font-medium'
                  : 'bg-[var(--apex-control-bg)] hover:bg-[var(--apex-control-hover-bg)]'
              }`}
            >
              <ListIcon size={12} /> Detail
            </button>
          </div>

          <ApexSelect
            value={yearFilter}
            onChange={setYearFilter}
            className="w-[95px]"
            options={[
              { value: 'all', label: 'All Years' },
              ...availableYears.map((y) => ({ value: y, label: y })),
            ]}
          />

          <ApexSelect
            value={monthFilter}
            onChange={setMonthFilter}
            className="w-[105px]"
            options={[
              { value: 'all', label: 'All Months' },
              ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Month ${i + 1}` })),
            ]}
          />

          <ApexSelect
            value={teamFilter}
            onChange={setTeamFilter}
            className="w-[130px]"
            options={[
              { value: 'all', label: 'All Teams' },
              ...availableTeams.map((t) => ({ value: t, label: t })),
            ]}
          />

          <ApexSelect
            value={userFilter}
            onChange={setUserFilter}
            searchable
            itemVariant="card"
            className="w-[180px]"
            options={[
              { value: 'all', label: 'All Users' },
              ...users
                .filter((u) => (u.layout || '').toLowerCase() !== 'delete')
                .map((u) => ({ value: u.id, label: u.name })),
            ]}
            renderValue={(opt) => {
              if (!opt || opt.value === 'all') return undefined;
              const u = userMap.get(opt.value);
              if (!u) return undefined;
              return (
                <div className="flex items-center space-x-2 min-w-0">
                  <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={20} />
                  <span className="truncate">{u.name}</span>
                </div>
              );
            }}
            renderOption={(opt) => {
              if (opt.value === 'all') return <span className="text-[12px]">All Users</span>;
              const u = userMap.get(opt.value);
              if (!u) return <span>{opt.label}</span>;
              return (
                <div className="flex items-center space-x-2 min-w-0">
                  <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={28} />
                  <div className="min-w-0 leading-tight">
                    <div className="text-[12px] font-medium truncate">{u.name}</div>
                    <div className="text-[10px] text-[#9A9A9A] truncate">{u.team || u.position || '-'}</div>
                  </div>
                </div>
              );
            }}
          />
        </div>
      </div>

      {/* Summary Strip */}
      <div className="px-3 py-2 bg-[var(--apex-control-bg)]/60 border-b border-[var(--apex-base-border)] flex flex-wrap items-center gap-5 text-[11px] shrink-0">
        <span className="flex items-center gap-1.5 font-semibold">
          <Award size={14} className="text-amber-500" />
          Scored Tasks: <strong>{stats.count}</strong>
        </span>
        <span>Timeline: <span className={ptsClass(stats.timeline)}>{formatPts(stats.timeline)}</span></span>
        <span>OT: <span className={ptsClass(stats.ot)}>{formatPts(stats.ot)}</span></span>
        <span>QA Miss: <span className={ptsClass(stats.qa)}>{formatPts(stats.qa)}</span></span>
        <span>Total Point: <span className={`text-[12px] ${ptsClass(stats.total)}`}>{formatPts(stats.total)}</span></span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-3">
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <ApexDotsLoader dotSize={10} />
          </div>
        ) : viewMode === 'summary' ? (
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--apex-base-border)] text-[11px] text-[#9A9A9A] h-[34px]">
                  <th className="px-3 w-[50px] text-center">#</th>
                  <th className="px-3">User</th>
                  <th className="px-3 w-[130px]">Team</th>
                  <th className="px-3 w-[90px] text-center">Tasks</th>
                  <th className="px-3 w-[100px] text-center">Timeline</th>
                  <th className="px-3 w-[90px] text-center">OT</th>
                  <th className="px-3 w-[90px] text-center">QA Miss</th>
                  <th className="px-3 w-[110px] text-center">Total Point</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--apex-base-border)]">
                {userSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-[#9A9A9A]">No scored tasks found.</td>
                  </tr>
                ) : (
                  userSummaries.map((row, i) => {
                    const u = userMap.get(row.userId);
                    return (
                      <tr
                        key={row.userId}
                        onClick={() => {
                          setUserFilter(row.userId);
                          setViewMode('detail');
                        }}
                        className="h-[44px] hover:bg-[var(--apex-control-hover-bg)]/40 cursor-pointer"
                      >
                        <td className="px-3 text-center text-[#9A9A9A]">{i + 1}</td>
                        <td className="px-3">
                          <div className="flex items-center gap-2">
                            <ApexAvatar src={u?.avatar} name={row.name} initials={u?.initials} color={u?.color} size={26} />
                            <span className="font-medium">{row.name}</span>
                          </div>
                        </td>
                        <td className="px-3 text-[11px]">{row.team}</td>
                        <td className="px-3 text-center">{row.count}</td>
                        <td className={`px-3 text-center ${ptsClass(row.timeline)}`}>{formatPts(row.timeline)}</td>
                        <td className={`px-3 text-center ${ptsClass(row.ot)}`}>{formatPts(row.ot)}</td>
                        <td className={`px-3 text-center ${ptsClass(row.qa)}`}>{formatPts(row.qa)}</td>
                        <td className={`px-3 text-center text-[13px] ${ptsClass(row.total)}`}>{formatPts(row.total)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="bg-[var(--apex-control-bg)] border border-[var(--apex-base-border)] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--apex-base-border)] text-[11px] text-[#9A9A9A] h-[34px]">
                  <th className="px-3">Task</th>
                  <th className="px-3 w-[110px]">Project</th>
                  <th className="px-3 w-[150px]">User</th>
                  <th className="px-3 w-[95px]">Team</th>
                  <th className="px-3 w-[68px] text-center">Plan</th>
                  <th className="px-3 w-[68px] text-center">Done</th>
                  <th className="px-3 w-[80px] text-center">Delta %</th>
                  <th className="px-3 w-[75px] text-center">Timeline</th>
                  <th className="px-3 w-[60px] text-center">OT</th>
                  <th className="px-3 w-[85px] text-center">QA</th>
                  <th className="px-3 w-[80px] text-center">Total</th>
                  <th className="px-3 w-[130px]">Scored By</th>
                  <th className="px-3 w-[90px]">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--apex-base-border)]">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="text-center py-10 text-[#9A9A9A]">No scored tasks found.</td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => {
                    const t = taskMap.get(r.taskId);
                    const p = t?.projectId ? projectMap.get(t.projectId) : undefined;
                    const u = r.userId ? userMap.get(r.userId) : undefined;
                    const scorer = r.scoredById ? userMap.get(r.scoredById) : undefined;
                    return (
                      <tr key={r.taskId} className="h-[42px] hover:bg-[var(--apex-control-hover-bg)]/40">
                        <td className="px-3 font-medium truncate max-w-[260px]" title={t?.name || r.taskId}>
                          {t?.name || r.taskId.slice(0, 8)}
                        </td>
                        <td className="px-3 text-[11px] truncate">{p?.key || p?.name || '-'}</td>
                        <td className="px-3">
                          {u ? (
                            <div className="flex items-center gap-1.5">
                              <ApexAvatar src={u.avatar} name={u.name} initials={u.initials} color={u.color} size={22} />
                              <span className="text-[11px] truncate">{u.name}</span>
                            </div>
                          ) : '-'}
                        </td>
                        <td className="px-3 text-[11px]">{r.team || u?.team || '-'}</td>
                        <td className="px-3 text-center text-[11px]">{r.planHours}h</td>
                        <td className="px-3 text-center text-[11px]">{r.actualHours}h</td>
                        <td className="px-3 text-center text-[11px]">
                          {r.timelineDeltaPct > 0 ? `+${r.timelineDeltaPct}%` : `${r.timelineDeltaPct}%`}
                        </td>
                        <td className={`px-3 text-center ${ptsClass(r.timelinePoint)}`}>{formatPts(r.timelinePoint)}</td>
                        <td className={`px-3 text-center ${ptsClass(r.otPoint)}`}>{formatPts(r.otPoint)}</td>
                        <td className={`px-3 text-center text-[11px] ${ptsClass(r.qaPoint)}`}>
                          {r.qaLevel === 'none' ? '0' : `${r.qaLevel} (${r.qaPoint})`}
                        </td>
                        <td className={`px-3 text-center font-bold ${ptsClass(r.totalPoint)}`}>{formatPts(r.totalPoint)}</td>
                        <td className="px-3 text-[11px] truncate">{scorer?.name || '-'}</td>
                        <td className="px-3 text-[11px] text-[#9A9A9A]">{formatDateShort(r.scoredAt)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
