import React, { useState, useEffect, useMemo } from 'react';
import { RotateCw, Search, ChevronDown } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { filterTasks } from '@/utils/taskFilterUtils';
import { TASK_STATUS_LIST, getTaskStatusColor, getTaskStatusName } from '@/utils/statusConstants';
import { ApexAvatar, ApexProgressRing, ApexSegmentedToggle, ApexTextBox } from '@/components/ui/ApexControls';

export const DashboardView: React.FC = () => {
  const {
    tasks,
    users,
    projects,
    statusColors,
    currentUser,
    can,
    selectedRoleOverride,
    roles,
    userRoles,
    initData,
    isLoadingData,
    searchTerm,
    setSearchTerm,
    selectedProjectId,
    setSelectedProjectId,
    selectedStatuses,
    setSelectedStatuses,
    isAssignedToMe,
    setIsAssignedToMe,
    filterToday,
    setFilterToday,
    filterWeek,
    setFilterWeek,
    filterMonth,
    setFilterMonth,
    filterYear,
    setFilterYear,
  } = useAppStore();

  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour12: false })
  );
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isProjectOpen, setIsProjectOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString('en-GB', { hour12: false }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const canAssign = can('can_assign');
  const effectiveAssignedToMe = canAssign ? isAssignedToMe : true;
  const selectableProjects = useMemo(() => projects.filter((p) => p.layout !== 'timesheet'), [projects]);

  const filteredTasks = useMemo(
    () =>
      filterTasks(tasks, {
        searchTerm,
        selectedProjectId,
        selectedStatuses,
        isAssignedToMe: effectiveAssignedToMe,
        currentUserId: currentUser?.id,
        canSeeAllTasks: can('see_tasks'),
        seeDeleted: can('see_deleted'),
        filterToday,
        filterWeek,
        filterMonth,
        filterYear,
      }),
    [
      tasks,
      searchTerm,
      selectedProjectId,
      selectedStatuses,
      effectiveAssignedToMe,
      currentUser?.id,
      can,
      selectedRoleOverride,
      roles,
      userRoles,
      filterToday,
      filterWeek,
      filterMonth,
      filterYear,
    ]
  );

  const metrics = useMemo(() => {
    const total = filteredTasks.length;
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

    // Canonical Status 0..5: 0=Complete, 1=New, 2=Start, 3=Checked, 4=ReChecked, 5=Hold
    const doneCount = filteredTasks.filter((t) => t.status === 0).length;
    const newCount = filteredTasks.filter((t) => t.status === 1).length;
    const startCount = filteredTasks.filter((t) => t.status === 2).length;
    const checkedCount = filteredTasks.filter((t) => t.status === 3).length;
    const recheckCount = filteredTasks.filter((t) => t.status === 4).length;
    const holdCount = filteredTasks.filter((t) => t.status === 5).length;
    const openCount = newCount + startCount + checkedCount + recheckCount;
    const checkOnlyCount = filteredTasks.filter((t) => t.checkOnly).length;

    const plannedHrs = filteredTasks.reduce((acc, t) => acc + (t.hoursPlanned ?? 0), 0);
    const workHrs = filteredTasks.reduce((acc, t) => acc + (t.hoursReport ?? 0), 0);
    const otHrs = filteredTasks.reduce((acc, t) => acc + (t.hoursOt ?? 0), 0);

    const perfTasks = filteredTasks.filter((t) => (t.performance ?? 0) > 0);
    const avgPerf =
      perfTasks.length > 0
        ? Math.round(perfTasks.reduce((a, t) => a + (t.performance ?? 0), 0) / perfTasks.length)
        : 0;
    const avgProg = total > 0 ? Math.round(filteredTasks.reduce((a, t) => a + (t.progress ?? 0), 0) / total) : 0;

    // F_Dashboard Confidence: (doneRate*0.42 + progRate*0.28 + clamp(avgPerf/100, 0, 1.2)/1.2 * 0.30) * 100
    const doneRate = total > 0 ? doneCount / total : 0;
    const progRate = avgProg / 100;
    const perfRate = Math.min(1.2, Math.max(0, avgPerf / 100)) / 1.2;
    const pClose = total > 0 ? ((doneRate * 0.42 + progRate * 0.28 + perfRate * 0.3) * 100).toFixed(1) : '0.0';

    const circ = 2 * Math.PI * 14;
    const statusBreakdown = [
      { label: 'New', count: newCount, color: getTaskStatusColor(1, statusColors) },
      { label: 'Start', count: startCount, color: getTaskStatusColor(2, statusColors) },
      { label: 'Checked', count: checkedCount, color: getTaskStatusColor(3, statusColors) },
      { label: 'ReChecked', count: recheckCount, color: getTaskStatusColor(4, statusColors) },
      { label: 'Hold', count: holdCount, color: getTaskStatusColor(5, statusColors) },
      { label: 'Complete', count: doneCount, color: getTaskStatusColor(0, statusColors) },
    ];
    let offset = 0;
    const donutSegments = statusBreakdown.map((s) => {
      const len = total > 0 ? (s.count / total) * circ : 0;
      const seg = { ...s, len, offset, pct: pct(s.count) };
      offset -= len;
      return seg;
    });

    // FolderBars (Top 6 task.folder, default 'General', scale by peak)
    const folderMap = new Map<string, number>();
    filteredTasks.forEach((t) => {
      const folder = (t.folder || '').trim() || 'General';
      folderMap.set(folder, (folderMap.get(folder) || 0) + 1);
    });
    const folderBars = Array.from(folderMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const maxFolderCount = Math.max(1, ...folderBars.map((f) => f.count));

    // Week load (Mon-Sun)
    const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weekCounts = [0, 0, 0, 0, 0, 0, 0];
    filteredTasks.forEach((t) => {
      const ds = t.plannedEnd || t.plannedStart || t.createdAt;
      if (!ds) return;
      const d = new Date(ds);
      if (isNaN(d.getTime())) return;
      const idx = (d.getDay() + 6) % 7;
      weekCounts[idx]++;
    });
    const maxWeek = Math.max(1, ...weekCounts);

    // Projects breakdown (Top 8 sorted desc)
    const projMap = new Map<string, { key: string; count: number; hours: number }>();
    filteredTasks.forEach((t) => {
      const key = t.projectKey || t.projectName || 'General';
      const cur = projMap.get(key) || { key, count: 0, hours: 0 };
      cur.count++;
      cur.hours += t.hoursReport ?? 0;
      projMap.set(key, cur);
    });
    const projBars = Array.from(projMap.values())
      .sort((a, b) => b.count - a.count || b.hours - a.hours)
      .slice(0, 8);
    const maxProjCount = Math.max(1, ...projBars.map((p) => p.count));

    // Performance buckets
    const perfBuckets = [
      { label: 'Quiet', count: filteredTasks.filter((t) => (t.performance ?? 0) === 0).length, color: '#9CA3AF' },
      { label: '<30', count: filteredTasks.filter((t) => (t.performance ?? 0) > 0 && (t.performance ?? 0) <= 30).length, color: '#EF4444' },
      { label: '31–70', count: filteredTasks.filter((t) => (t.performance ?? 0) > 30 && (t.performance ?? 0) <= 70).length, color: '#F97316' },
      { label: '71–100', count: filteredTasks.filter((t) => (t.performance ?? 0) > 70 && (t.performance ?? 0) <= 100).length, color: '#3B82F6' },
      { label: '>100', count: filteredTasks.filter((t) => (t.performance ?? 0) > 100).length, color: '#10B981' },
    ];
    const maxPerfBucket = Math.max(1, ...perfBuckets.map((b) => b.count));

    // Top 10 leaderboard: skip unassigned; clamp avgPerf <= 150, avgProg <= 100
    const userScores = new Map<
      string,
      { id: string; name: string; team?: string; initials: string; avatar?: string; color: string; total: number; done: number; hours: number; perfSum: number; perfCount: number; progSum: number }
    >();
    filteredTasks.forEach((t) => {
      if (!t.assignedToId || !t.assignedToName || t.assignedToName === '-') return;
      const uid = t.assignedToId;
      const u = users.find((x) => x.id === uid);
      if (u && (u.layout || '').toLowerCase() === 'delete') return;
      const cur = userScores.get(uid) || {
        id: uid,
        name: u?.name || t.assignedToName,
        team: u?.team,
        initials: u?.initials || t.assignedToInitials || 'US',
        avatar: u?.avatar || t.assignedToAvatar,
        color: u?.color || t.assignedToColor || '#1E3A8A',
        total: 0,
        done: 0,
        hours: 0,
        perfSum: 0,
        perfCount: 0,
        progSum: 0,
      };
      cur.total++;
      if (t.status === 0) cur.done++;
      cur.hours += t.hoursReport ?? 0;
      if ((t.performance ?? 0) > 0) {
        cur.perfSum += t.performance ?? 0;
        cur.perfCount++;
      }
      cur.progSum += t.progress ?? 0;
      userScores.set(uid, cur);
    });
    const leaderboard = Array.from(userScores.values())
      .map((u) => {
        const rawPerf = Math.min(150, u.perfCount > 0 ? u.perfSum / u.perfCount : 0);
        const uRate = u.total > 0 ? u.done / u.total : 0;
        const uProg = Math.min(100, u.total > 0 ? u.progSum / u.total : 0);
        const score = Math.round(((rawPerf / 150) * 50 + uRate * 30 + (uProg / 100) * 20) * 10) / 10;
        return { ...u, avgPerf: Math.round(rawPerf), score };
      })
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, 10);

    // Recent Activity sorted by CompletedAt ?? StartedAt ?? PlannedEnd ?? CreatedAt DESC
    const recentActivity = [...filteredTasks]
      .sort((a, b) => {
        const ta = new Date(a.completedAt || a.startedAt || a.plannedEnd || a.createdAt || 0).getTime();
        const tb = new Date(b.completedAt || b.startedAt || b.plannedEnd || b.createdAt || 0).getTime();
        return tb - ta;
      })
      .slice(0, 8);

    const maxHrs = Math.max(1, plannedHrs, workHrs, otHrs);

    return {
      total,
      openCount,
      doneCount,
      holdCount,
      checkOnlyCount,
      plannedHrs: Number(plannedHrs.toFixed(1)),
      workHrs: Number(workHrs.toFixed(1)),
      otHrs: Number(otHrs.toFixed(1)),
      maxHrs,
      avgPerf,
      avgProg,
      pClose,
      pct,
      donutSegments,
      folderBars,
      maxFolderCount,
      weekLoad: weekDays.map((day, i) => ({ day, count: weekCounts[i] })),
      maxWeek,
      projBars,
      maxProjCount,
      perfBuckets,
      maxPerfBucket,
      leaderboard,
      recentActivity,
    };
  }, [filteredTasks, users, statusColors]);

  const toggleStatusOption = (code: number) => {
    const next = selectedStatuses.includes(code)
      ? selectedStatuses.filter((s) => s !== code)
      : [...selectedStatuses, code];
    setSelectedStatuses(next);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F3F3F3] dark:bg-[#3A3A3A] select-none text-[#1F1F1F] dark:text-[#F3F3F3]">
      {/* Top Filter Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-[#F3F3F3] dark:bg-[#3A3A3A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px]">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => initData()}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} className={isLoadingData ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox
            value={searchTerm}
            onChange={setSearchTerm}
            hint="Search"
            isSearch
            className="w-[220px]"
          />

          {canAssign && (
            <ApexSegmentedToggle
              leftLabel="AssignedByMe"
              rightLabel="AssignedToMe"
              isRightActive={isAssignedToMe}
              onChange={setIsAssignedToMe}
            />
          )}

          <label className="flex items-center space-x-1.5 cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={filterToday}
              onChange={(e) => setFilterToday(e.target.checked)}
              className="w-4 h-4 rounded border-[#EDEDED] dark:border-[#4E4E4E] text-[#1A1A1A] cursor-pointer"
            />
            <span className="text-[12px]">Today</span>
          </label>

          <ApexTextBox
            value={filterWeek}
            onChange={setFilterWeek}
            hint="Week"
            align="center"
            className="w-[72px]"
          />

          <ApexTextBox
            value={filterMonth}
            onChange={setFilterMonth}
            hint="Month"
            align="center"
            className="w-[72px]"
          />

          <ApexTextBox
            value={filterYear}
            onChange={setFilterYear}
            hint="Year"
            align="center"
            className="w-[80px]"
          />
        </div>

        <div className="flex items-center space-x-2.5">
          <div className="relative">
            <button
              onClick={() => setIsStatusOpen(!isStatusOpen)}
              className="w-[140px] h-[30px] px-2.5 flex items-center justify-between bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px]"
            >
              <span>
                {selectedStatuses.length === TASK_STATUS_LIST.length
                  ? 'All Status'
                  : selectedStatuses.length === 1
                  ? TASK_STATUS_LIST.find((s) => s.code === selectedStatuses[0])?.name || 'Status'
                  : `Status (${selectedStatuses.length})`}
              </span>
              <ChevronDown size={14} className="text-gray-500" />
            </button>
            {isStatusOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setIsStatusOpen(false)} />
                <div className="absolute right-0 mt-1 w-[160px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] py-1 z-30 text-xs">
                <label className="flex items-center space-x-2 px-3 py-1.5 border-b border-gray-100 dark:border-[#4E4E4E] hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={selectedStatuses.length === TASK_STATUS_LIST.length}
                    onChange={(e) => setSelectedStatuses(e.target.checked ? [0, 1, 2, 3, 4, 5] : [])}
                    className="w-3.5 h-3.5 rounded"
                  />
                  <span>All</span>
                </label>
                {TASK_STATUS_LIST.map((s) => (
                  <label key={s.code} className="flex items-center space-x-2 px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedStatuses.includes(s.code)}
                      onChange={() => toggleStatusOption(s.code)}
                      className="w-3.5 h-3.5 rounded"
                    />
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.name}</span>
                  </label>
                ))}
              </div>
              </>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => setIsProjectOpen(!isProjectOpen)}
              className="w-[180px] h-[30px] px-2.5 flex items-center justify-between bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-[12px]"
            >
              <span className="truncate">
                {selectedProjectId === 'all' ? 'Project' : projects.find((p) => p.id === selectedProjectId)?.key || 'Project'}
              </span>
              <ChevronDown size={14} className="text-gray-500 shrink-0" />
            </button>
            {isProjectOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setIsProjectOpen(false)} />
                <div className="absolute right-0 mt-1 w-[220px] max-h-64 overflow-y-auto bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] py-1 z-30 text-xs">
                <button
                  onClick={() => { setSelectedProjectId('all'); setIsProjectOpen(false); }}
                  className="w-full px-3 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 font-medium"
                >
                  All Projects
                </button>
                {selectableProjects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { setSelectedProjectId(p.id); setIsProjectOpen(false); }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] flex items-center space-x-2 truncate"
                  >
                    <ApexAvatar
                      src={p.image}
                      name={p.name}
                      initials={p.badge || p.key?.slice(0, 2)}
                      color={p.color || '#16A34A'}
                      size={30}
                    />
                    <span className="truncate">{p.key ? `${p.key} - ${p.name}` : p.name}</span>
                  </button>
                ))}
              </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Header Info */}
      <div className="flex items-center justify-between px-6 pt-3 pb-1">
        <div>
          <h1 className="text-sm font-bold text-gray-800 dark:text-gray-100">Dashboard</h1>
          <span className="text-[11px] text-gray-400">
            {metrics.total === 0 ? 'No tasks in this filter' : `${metrics.total} tasks · same as Task table`}
          </span>
        </div>
        <div className="text-right">
          <span className="text-sm font-semibold text-blue-600 tracking-wider">{currentTime}</span>
          <div className="text-[10px] text-gray-400">{metrics.pClose}%</div>
        </div>
      </div>

      {/* 10 KPI Cards */}
      <div className="px-6 py-2 grid grid-cols-5 gap-3">
        {[
          { title: 'TASKS', val: metrics.total, sub: 'In filter', ring: 100, ringColor: 'border-blue-500 text-blue-600' },
          { title: 'OPEN', val: metrics.openCount, sub: 'Active', ring: metrics.pct(metrics.openCount), ringColor: 'border-purple-600 text-purple-600' },
          { title: 'DONE', val: metrics.doneCount, sub: 'Complete', ring: metrics.pct(metrics.doneCount), ringColor: 'border-green-600 text-green-700' },
          { title: 'HOLD', val: metrics.holdCount, sub: 'Paused', ring: metrics.pct(metrics.holdCount), ringColor: 'border-red-500 text-red-600' },
          { title: 'CHECK', val: metrics.checkOnlyCount, sub: 'Only check', ring: metrics.pct(metrics.checkOnlyCount), ringColor: 'border-orange-500 text-orange-500' },
        ].map((k) => (
          <div key={k.title} className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 flex items-center justify-between shadow-sm">
            <div>
              <div className="text-[10px] font-bold text-gray-500 uppercase">{k.title}</div>
              <div className="text-xl font-bold text-black dark:text-white mt-0.5">{k.val}</div>
              <div className="text-[10px] text-gray-400">{k.sub}</div>
            </div>
            {(() => {
              const pct = Math.max(0, Math.min(100, Number(k.ring) || 0));
              const strokeHex =
                k.title === 'TASKS'
                  ? '#3B82F6'
                  : k.title === 'OPEN'
                  ? '#7E22CE'
                  : k.title === 'DONE'
                  ? '#10B981'
                  : k.title === 'CHECK'
                  ? '#F97316'
                  : '#EF4444';
              return <ApexProgressRing value={pct} size={36} strokeWidth={3} color={strokeHex} />;
            })()}
          </div>
        ))}

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[10px] font-bold text-gray-500 uppercase">HOURS</div>
            <div className="text-lg font-bold text-black dark:text-white mt-0.5">
              {metrics.workHrs} {metrics.plannedHrs > 0 && <span className="text-xs text-gray-400 font-normal">/ {metrics.plannedHrs}</span>}
            </div>
            <div className="text-[10px] text-gray-400">Logged</div>
          </div>
          {(() => {
            const pct = metrics.plannedHrs > 0 ? Math.min(100, Math.round((metrics.workHrs / metrics.plannedHrs) * 100)) : 0;
            return <ApexProgressRing value={pct} size={36} strokeWidth={3} color="#3B82F6" />;
          })()}
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[10px] font-bold text-gray-500 uppercase">OT</div>
            <div className="text-xl font-bold text-black dark:text-white mt-0.5">
              {metrics.otHrs} <span className="text-xs text-gray-400 font-normal">h</span>
            </div>
            <div className="text-[10px] text-gray-400">Overtime</div>
          </div>
          {(() => {
            const pct = Math.min(100, Math.round(metrics.otHrs * 8));
            return <ApexProgressRing value={pct} size={36} strokeWidth={3} color="#F97316" />;
          })()}
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[10px] font-bold text-gray-500 uppercase">PERF</div>
            <div className="text-xl font-bold text-black dark:text-white mt-0.5">
              {metrics.avgPerf} <span className="text-xs text-gray-400 font-normal">%</span>
            </div>
            <div className="text-[10px] text-gray-400">Average</div>
          </div>
          {(() => {
            const perfHex = metrics.avgPerf > 100 ? '#10B981' : metrics.avgPerf >= 71 ? '#3B82F6' : metrics.avgPerf >= 31 ? '#F97316' : '#EF4444';
            return <ApexProgressRing value={metrics.avgPerf} size={36} strokeWidth={3} color={perfHex} />;
          })()}
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[10px] font-bold text-gray-500 uppercase">PROGRESS</div>
            <div className="text-xl font-bold text-black dark:text-white mt-0.5">
              {metrics.avgProg} <span className="text-xs text-gray-400 font-normal">%</span>
            </div>
            <div className="text-[10px] text-gray-400">Average</div>
          </div>
          <ApexProgressRing value={metrics.avgProg} size={36} strokeWidth={3} color="#34C759" />
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[10px] font-bold text-gray-500 uppercase">P(CLOSE)</div>
            <div className="text-xl font-bold text-black dark:text-white mt-0.5">
              {metrics.pClose} <span className="text-xs text-gray-400 font-normal">%</span>
            </div>
            <div className="text-[10px] text-gray-400">Probability</div>
          </div>
          {(() => {
            const val = Math.round(Number(metrics.pClose) || 0);
            return <ApexProgressRing value={val} size={36} strokeWidth={3} color="#00C7BE" />;
          })()}
        </div>
      </div>

      {/* Middle Row Charts: Status Donut | Types (Top 6 FolderBars) | Week Load */}
      <div className="px-6 py-2 grid grid-cols-3 gap-3">
        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2">Status</div>
          <div className="flex items-center justify-between">
            <div className="relative w-28 h-28">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                {metrics.total === 0 ? (
                  <circle cx="18" cy="18" r="14" fill="transparent" stroke="#E5E7EB" strokeWidth="4" />
                ) : (
                  metrics.donutSegments.map(
                    (seg) =>
                      seg.len > 0 && (
                        <circle
                          key={seg.label}
                          cx="18"
                          cy="18"
                          r="14"
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth="4"
                          strokeDasharray={`${seg.len} 100`}
                          strokeDashoffset={seg.offset}
                        />
                      )
                  )
                )}
              </svg>
            </div>
            <div className="space-y-1 text-[11px] text-gray-600 dark:text-gray-300">
              {metrics.donutSegments.map((seg) => (
                <div key={seg.label} className="flex items-center justify-between space-x-4">
                  <span className="flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seg.color }} />
                    <span>{seg.label}</span>
                  </span>
                  <span>{seg.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2">Types</div>
          <div className="space-y-2 mt-2">
            {metrics.folderBars.length === 0 ? (
              <div className="text-xs text-gray-400">No folder data</div>
            ) : (
              metrics.folderBars.map((f) => (
                <div key={f.name}>
                  <div className="flex justify-between text-[11px] text-gray-700 dark:text-gray-300 mb-0.5">
                    <span className="truncate">{f.name}</span>
                    <span>{f.count}</span>
                  </div>
                  <div className="w-full h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{
                        width: `${Math.round((f.count / metrics.maxFolderCount) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2">Week load</div>
          <div className="flex items-end justify-between h-24 pt-4 px-2">
            {metrics.weekLoad.map((d) => (
              <div key={d.day} className="flex flex-col items-center space-y-1">
                <span className="text-[10px] text-gray-400">{d.count}</span>
                <div
                  className="w-4 bg-blue-600 rounded-t-sm transition-all"
                  style={{ height: d.count > 0 ? `${Math.max(12, Math.round((d.count / metrics.maxWeek) * 44))}px` : '4px' }}
                />
                <span className="text-[10px] text-gray-500">{d.day}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Projects (Top 8) | Performance | Hours */}
      <div className="px-6 py-2 grid grid-cols-3 gap-3">
        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2">Projects</div>
          <div className="flex items-end space-x-3 h-24 pt-4 px-2 overflow-x-auto">
            {metrics.projBars.length === 0 ? (
              <span className="text-xs text-gray-400">No project data</span>
            ) : (
              metrics.projBars.map((p, idx) => {
                const palette = ['#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#6366F1'];
                return (
                  <div key={p.key} className="flex flex-col items-center space-y-1 shrink-0">
                    <span className="text-[9px] text-gray-500 font-medium whitespace-nowrap">
                      {p.count} · {p.hours.toFixed(1)}h
                    </span>
                    <div
                      className="w-4 rounded-t-sm"
                      style={{
                        height: `${Math.max(10, Math.round((p.count / metrics.maxProjCount) * 44))}px`,
                        backgroundColor: palette[idx % palette.length],
                      }}
                    />
                    <span className="text-[9px] text-gray-500 truncate w-10 text-center">{p.key}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2">Performance</div>
          <div className="flex items-end justify-between h-24 pt-4 px-2">
            {metrics.perfBuckets.map((p) => (
              <div key={p.label} className="flex flex-col items-center space-y-1">
                <span className="text-[10px] text-gray-400">{p.count}</span>
                <div
                  className="w-4 rounded-t-sm"
                  style={{
                    height: p.count > 0 ? `${Math.max(12, Math.round((p.count / metrics.maxPerfBucket) * 44))}px` : '4px',
                    backgroundColor: p.color,
                  }}
                />
                <span className="text-[10px] text-gray-500">{p.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2">Hours</div>
          <div className="flex items-end justify-center space-x-6 h-24 pt-4 px-4">
            <div className="flex flex-col items-center space-y-1">
              <span className="text-[10px] text-gray-500 font-medium">{metrics.plannedHrs}</span>
              <div
                className="w-5 bg-gray-400 rounded-t-sm"
                style={{ height: `${metrics.plannedHrs > 0 ? Math.max(8, Math.round((metrics.plannedHrs / metrics.maxHrs) * 48)) : 4}px` }}
              />
              <span className="text-[10px] text-gray-500">Plan</span>
            </div>
            <div className="flex flex-col items-center space-y-1">
              <span className="text-[10px] text-gray-500 font-medium">{metrics.workHrs}</span>
              <div
                className="w-5 bg-blue-600 rounded-t-sm"
                style={{ height: `${metrics.workHrs > 0 ? Math.max(8, Math.round((metrics.workHrs / metrics.maxHrs) * 48)) : 4}px` }}
              />
              <span className="text-[10px] text-gray-500">Work</span>
            </div>
            <div className="flex flex-col items-center space-y-1">
              <span className="text-[10px] text-gray-400">{metrics.otHrs}</span>
              <div
                className={`w-5 rounded-t-sm ${metrics.otHrs > 0 ? 'bg-orange-500' : 'bg-gray-300'}`}
                style={{ height: `${metrics.otHrs > 0 ? Math.max(8, Math.round((metrics.otHrs / metrics.maxHrs) * 48)) : 4}px` }}
              />
              <span className="text-[10px] text-gray-500">OT</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Activity List (col-span-2) | Top 10 Leaderboard */}
      <div className="px-6 py-2 grid grid-cols-3 gap-3 pb-8">
        <div className="col-span-2 bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2.5">Activity</div>
          <div className="space-y-2.5">
            {metrics.recentActivity.map((t) => (
              <div key={t.id} className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-gray-800 last:border-b-0 last:pb-0">
                <div className="min-w-0 pr-2">
                  <div className="font-semibold text-xs text-black dark:text-white truncate">{t.name}</div>
                  <div className="text-[11px] text-gray-500 truncate">
                    {t.projectKey || 'APEX'} · {t.assignedToName}
                  </div>
                </div>
                <span
                  className="px-2 py-0.5 rounded text-[10px] font-bold text-white shrink-0"
                  style={{ backgroundColor: getTaskStatusColor(t.status, statusColors) }}
                >
                  {getTaskStatusName(t.status)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#2A2A2A] rounded-md border border-[#E5E5E5] dark:border-[#4E4E4E] p-3.5 shadow-sm">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2.5">Top 10</div>

          {metrics.leaderboard.length >= 1 && (
            <div className="flex items-end justify-center space-x-4 py-2">
              {metrics.leaderboard[1] && (
                <div className="flex flex-col items-center">
                  <ApexAvatar
                    src={metrics.leaderboard[1].avatar}
                    name={metrics.leaderboard[1].name}
                    initials={metrics.leaderboard[1].initials}
                    color={metrics.leaderboard[1].color}
                    size={30}
                    className="mb-1 shadow-sm"
                  />
                  <span className="text-[10px] text-gray-600 dark:text-gray-300 truncate w-14 text-center">
                    {metrics.leaderboard[1].name}
                  </span>
                  <div className="w-12 h-[30px] bg-slate-300 rounded-t flex flex-col items-center justify-center font-bold text-[10px] text-slate-700 mt-1 leading-tight">
                    <span>02</span>
                    <span className="text-[8px]">SILVER</span>
                  </div>
                </div>
              )}

              <div className="flex flex-col items-center">
                <ApexAvatar
                  src={metrics.leaderboard[0].avatar}
                  name={metrics.leaderboard[0].name}
                  initials={metrics.leaderboard[0].initials}
                  color={metrics.leaderboard[0].color}
                  size={30}
                  className="mb-1 shadow-sm"
                />
                <span className="text-[10px] text-gray-600 dark:text-gray-300 truncate w-14 text-center">
                  {metrics.leaderboard[0].name}
                </span>
                <div className="w-12 h-12 bg-amber-400 rounded-t flex flex-col items-center justify-center font-bold text-[10px] text-amber-900 mt-1 leading-tight">
                  <span>01</span>
                  <span className="text-[8px]">GOLD</span>
                </div>
              </div>

              {metrics.leaderboard[2] && (
                <div className="flex flex-col items-center">
                  {metrics.leaderboard[2].avatar ? (
                    <img src={metrics.leaderboard[2].avatar} alt={metrics.leaderboard[2].name} className="w-8 h-[30px] rounded-full object-cover mb-1 shadow-sm" />
                  ) : (
                    <div
                      className="w-8 h-[30px] rounded-full text-white flex items-center justify-center text-xs font-bold mb-1 shadow-sm"
                      style={{ backgroundColor: metrics.leaderboard[2].color }}
                    >
                      {metrics.leaderboard[2].initials}
                    </div>
                  )}
                  <span className="text-[10px] text-gray-600 dark:text-gray-300 truncate w-14 text-center">
                    {metrics.leaderboard[2].name}
                  </span>
                  <div className="w-12 h-6 bg-amber-700 rounded-t flex flex-col items-center justify-center font-bold text-[9px] text-amber-100 mt-1 leading-tight">
                    <span>03</span>
                    <span className="text-[7px]">BRONZE</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5 mt-2 pt-2 border-t border-gray-100 dark:border-gray-800">
            {metrics.leaderboard.map((u, idx) => (
              <div key={u.id} className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2">
                  <span className={`font-bold ${idx === 0 ? 'text-amber-500' : 'text-slate-400'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <span className="font-medium text-black dark:text-white">{u.name}</span>
                    {u.team && <span className="ml-1.5 text-[9px] text-gray-400 uppercase">{u.team}</span>}
                    <div className="text-[10px] text-gray-400">
                      {u.done}/{u.total} FIN · {u.hours.toFixed(1)}h · PRF {u.avgPerf}
                    </div>
                  </div>
                </div>
                <span className="font-semibold text-gray-700 dark:text-gray-300">{u.score.toFixed(1)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
