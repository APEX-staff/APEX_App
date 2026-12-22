import React, { useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Save, X, CheckCircle2, Ban, GripVertical } from 'lucide-react';
import { User } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { userService } from '@/services/userService';
import { ApexAvatar } from '@/components/ui/ApexControls';

interface UserMindmapProps {
  users: User[];
  onEditUser: (user: User) => void;
}

interface PendingUserChange {
  team?: string;
  layout?: string; // '' = active, 'delete' = resigned
}

interface TeamLaneDef {
  id: string;
  title: string;
  dbTeam: string;
  color: string;
  lightBg: string;
  borderColor: string;
  seedNames: string[];
  isResigned?: boolean;
}

const normName = (s: string) =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

const matchesSeed = (userName: string, seed: string) => {
  const u = normName(userName);
  const s = normName(seed);
  return u === s || u.startsWith(`${s} `) || u.includes(s);
};

// Org chart structure matching the reference TEAM ORGANIZATION diagram
const ROOT_LEADER = 'VU DO';

const BRANCH_SON_LAM: TeamLaneDef = {
  id: 'son_lam',
  title: 'SON LAM',
  dbTeam: 'ADMIN',
  color: '#FF5A5F',
  lightBg: '#FEE2E2',
  borderColor: '#FCA5A5',
  seedNames: ['SON LAM', 'LINH HUYNH', 'NGAN TRAN'],
};

const BRANCH_DUC_PHAM: TeamLaneDef = {
  id: 'duc_pham',
  title: 'DUC PHAM',
  dbTeam: 'ENGINEER',
  color: '#F59E0B',
  lightBg: '#FEF3C7',
  borderColor: '#FCD34D',
  seedNames: ['DUC PHAM', 'NHAN PHAM', 'KY PHAN', 'MINH NGUYEN'],
};

const NHAN_NGUYEN_TEAMS: TeamLaneDef[] = [
  {
    id: 'ptreo_1',
    title: 'PT&REO TEAM 1',
    dbTeam: 'PT&REO 1',
    color: '#7C3AED',
    lightBg: '#EDE9FE',
    borderColor: '#C4B5FD',
    seedNames: ['HOANG PHAM', 'TIEN TRAN', 'TRUNG NGUYEN', 'ANH NGUYEN'],
  },
  {
    id: 'ptreo_2',
    title: 'PT&REO TEAM 2',
    dbTeam: 'PT&REO 2',
    color: '#7C3AED',
    lightBg: '#EDE9FE',
    borderColor: '#C4B5FD',
    seedNames: ['CUONG PHAM', 'NAM LE', 'LOC PHAM', 'QUANG TRAN', 'KHANG TRINH'],
  },
  {
    id: 'modeling',
    title: 'MODELING TEAM',
    dbTeam: 'MODELLING',
    color: '#16A34A',
    lightBg: '#DCFCE7',
    borderColor: '#86EFAC',
    seedNames: ['NGUYEN LY', 'KHIEM NGUYEN', 'KHANH NGUYEN', 'QUAN NGUYEN', 'KHANG TRINH'],
  },
  {
    id: 'mto',
    title: 'MTO TEAM',
    dbTeam: 'MTO',
    color: '#1D4ED8',
    lightBg: '#DBEAFE',
    borderColor: '#93C5FD',
    seedNames: ['KHANH NGUYEN', 'KHANG TRINH'],
  },
  {
    id: 'rnd',
    title: 'R&D TEAM',
    dbTeam: 'R&D',
    color: '#EA580C',
    lightBg: '#FFEDD5',
    borderColor: '#FDBA74',
    seedNames: ['KHANH NGUYEN', 'NGUYEN LY'],
  },
];

const ALL_CHART_SEEDS = [
  ROOT_LEADER,
  'NHAN NGUYEN',
  ...BRANCH_SON_LAM.seedNames,
  ...BRANCH_DUC_PHAM.seedNames,
  ...NHAN_NGUYEN_TEAMS.flatMap((t) => t.seedNames),
];

export const UserMindmap: React.FC<UserMindmapProps> = ({ users, onEditUser }) => {
  const { can, isAdminApp, initData, pushToast } = useAppStore();
  const canEdit = can('user_edit') || isAdminApp();

  const [zoom, setZoom] = useState(0.92);
  const [pendingChanges, setPendingChanges] = useState<Record<string, PendingUserChange>>({});
  const [draggingUserId, setDraggingUserId] = useState<string | null>(null);
  const [dragOverLaneId, setDragOverLaneId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const getEffectiveTeam = (u: User) =>
    pendingChanges[u.id]?.team !== undefined ? pendingChanges[u.id].team! : u.team || '';

  const getEffectiveLayout = (u: User) =>
    pendingChanges[u.id]?.layout !== undefined ? pendingChanges[u.id].layout! : u.layout || '';

  const isUserResigned = (u: User) => getEffectiveLayout(u).toLowerCase() === 'delete';

  const stageUserChange = (u: User, patch: PendingUserChange) => {
    if (!canEdit) return;
    setPendingChanges((prev) => {
      const existing = prev[u.id] || {};
      const merged: PendingUserChange = { ...existing, ...patch };
      const origTeam = u.team || '';
      const origLayout = u.layout || '';
      const effTeam = merged.team !== undefined ? merged.team : origTeam;
      const effLayout = merged.layout !== undefined ? merged.layout : origLayout;
      if (effTeam === origTeam && effLayout === origLayout) {
        const next = { ...prev };
        delete next[u.id];
        return next;
      }
      return { ...prev, [u.id]: merged };
    });
  };

  const handleDropOnLane = (e: React.DragEvent, lane: { id: string; dbTeam: string; isResigned?: boolean }) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverLaneId(null);
    const uid = draggingUserId || e.dataTransfer.getData('text/plain');
    setDraggingUserId(null);
    if (!uid || !canEdit) return;
    const u = users.find((x) => x.id === uid);
    if (!u) return;

    if (lane.isResigned) {
      stageUserChange(u, { layout: 'delete' });
    } else {
      stageUserChange(u, { team: lane.dbTeam, layout: '' });
    }
  };

  const handleSaveAll = async () => {
    const entries = Object.entries(pendingChanges);
    if (entries.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      for (const [uid, change] of entries) {
        const payload: Record<string, any> = {};
        if (change.team !== undefined) payload.team = change.team;
        if (change.layout !== undefined) payload.layout = change.layout;
        await userService.updateUser(uid, payload);
      }
      setPendingChanges({});
      await initData();
      pushToast('Saved', `Updated ${entries.length} user(s) in team organization.`, 'success');
    } catch (err) {
      console.error('Save user org changes failed:', err);
      pushToast('Error', 'Could not save team changes.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Resolve users into org chart slots + Other + Resigned
  const {
    vuDoUser,
    nhanNguyenUser,
    sonLamMembers,
    ducPhamMembers,
    teamBuckets,
    otherUsers,
    resignedUsers,
  } = useMemo(() => {
    const active = users.filter((u) => !isUserResigned(u));
    const resigned = users.filter((u) => isUserResigned(u));

    const findBySeed = (seed: string) => active.find((u) => matchesSeed(u.name, seed));

    const vu = findBySeed(ROOT_LEADER);
    const nhan = findBySeed('NHAN NGUYEN');

    const placedIds = new Set<string>();
    if (vu) placedIds.add(vu.id);
    if (nhan) placedIds.add(nhan.id);

    const belongsToLane = (u: User, lane: TeamLaneDef) => {
      const stagedTeam = pendingChanges[u.id]?.team;
      if (stagedTeam !== undefined) {
        return stagedTeam.toUpperCase() === lane.dbTeam.toUpperCase();
      }
      if (lane.seedNames.some((s) => matchesSeed(u.name, s))) return true;
      const t = (u.team || '').toUpperCase();
      if (lane.id === 'duc_pham' && t === 'ENGINEER') return true;
      if (lane.id === 'ptreo_1' && t === 'PT&REO 1') return true;
      if (lane.id === 'ptreo_2' && t === 'PT&REO 2') return true;
      if (lane.id === 'modeling' && (t === 'MODELLING' || t === 'MODELING')) return true;
      if (lane.id === 'mto' && t === 'MTO') return true;
      if (lane.id === 'rnd' && (t === 'R&D' || t === 'RND')) return true;
      return false;
    };

    const sonLamList = active.filter(
      (u) => u.id !== vu?.id && u.id !== nhan?.id && belongsToLane(u, BRANCH_SON_LAM)
    );
    sonLamList.forEach((u) => placedIds.add(u.id));

    const ducPhamList = active.filter(
      (u) => u.id !== vu?.id && u.id !== nhan?.id && belongsToLane(u, BRANCH_DUC_PHAM)
    );
    ducPhamList.forEach((u) => placedIds.add(u.id));

    const buckets: Record<string, User[]> = {};
    NHAN_NGUYEN_TEAMS.forEach((lane) => {
      const members = active.filter(
        (u) => u.id !== vu?.id && u.id !== nhan?.id && belongsToLane(u, lane)
      );
      members.forEach((u) => placedIds.add(u.id));
      buckets[lane.id] = members;
    });

    const others = active.filter((u) => {
      const stagedTeam = pendingChanges[u.id]?.team;
      if (stagedTeam !== undefined) return stagedTeam.toUpperCase() === 'OTHER';
      return !placedIds.has(u.id) && !ALL_CHART_SEEDS.some((s) => matchesSeed(u.name, s));
    });

    return {
      vuDoUser: vu,
      nhanNguyenUser: nhan,
      sonLamMembers: sonLamList,
      ducPhamMembers: ducPhamList,
      teamBuckets: buckets,
      otherUsers: others,
      resignedUsers: resigned,
    };
  }, [users, pendingChanges]);

  const pendingCount = Object.keys(pendingChanges).length;

  const renderUserCard = (u: User, accentColor: string, keyPrefix: string) => {
    const change = pendingChanges[u.id];
    const resigned = isUserResigned(u);
    const effTeam = getEffectiveTeam(u);
    const isDirty = Boolean(change);

    return (
      <div
        key={`${keyPrefix}-${u.id}`}
        draggable={canEdit}
        onDragStart={(e) => {
          if (!canEdit) return;
          setDraggingUserId(u.id);
          e.dataTransfer.setData('text/plain', u.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggingUserId(null);
          setDragOverLaneId(null);
        }}
        onDoubleClick={() => canEdit && onEditUser(u)}
        className={`group relative w-[186px] rounded-[6px] border px-2 py-1.5 bg-white dark:bg-[#2A2A2A] shadow-sm transition-all ${
          canEdit ? 'cursor-grab active:cursor-grabbing' : ''
        } ${
          isDirty
            ? 'ring-2 ring-amber-500 border-amber-500'
            : 'border-[#D4D4D4] dark:border-[#555] hover:border-[#888]'
        } ${resigned ? 'opacity-80' : ''}`}
        style={{ borderLeftWidth: 4, borderLeftColor: accentColor }}
        title={`${u.name} · ${effTeam || 'No team'} · Double-click to edit, drag to change team`}
      >
        <div className="flex items-center space-x-2 min-w-0">
          {canEdit && (
            <GripVertical size={12} className="text-gray-400 shrink-0 -ml-0.5 opacity-60 group-hover:opacity-100" />
          )}
          <ApexAvatar
            src={u.avatar}
            name={u.name}
            initials={u.initials}
            color={u.color || accentColor}
            size={26}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold truncate text-[#1F1F1F] dark:text-[#F3F3F3]">
              {u.name}
            </div>
            <div className="text-[9px] text-[#888] truncate">
              {effTeam || 'Other'} {u.position ? `· ${u.position}` : ''}
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stageUserChange(u, { layout: resigned ? '' : 'delete' });
              }}
              className={`px-1.5 h-[20px] rounded text-[9px] font-semibold flex items-center space-x-0.5 shrink-0 transition-colors ${
                resigned
                  ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-gray-100 text-gray-600 hover:bg-red-100 hover:text-red-600 dark:bg-[#3A3A3A] dark:text-gray-300'
              }`}
              title={resigned ? 'Stage Activate user' : 'Stage Deactivate / Resigned'}
            >
              {resigned ? <CheckCircle2 size={10} /> : <Ban size={10} />}
              <span>{resigned ? 'Active' : 'Off'}</span>
            </button>
          )}
        </div>
        {isDirty && (
          <div className="mt-1 text-[9px] font-semibold text-amber-600 dark:text-amber-400 truncate">
            Pending: {change.layout === 'delete' ? 'Resigned' : change.layout === '' && u.layout === 'delete' ? 'Active' : ''}
            {change.team !== undefined ? ` → ${change.team}` : ''}
          </div>
        )}
      </div>
    );
  };

  const renderDropLane = (
    lane: { id: string; title: string; dbTeam: string; color: string; isResigned?: boolean },
    members: User[]
  ) => {
    const isOver = dragOverLaneId === lane.id;
    return (
      <div
        key={lane.id}
        onDragOver={(e) => {
          if (!canEdit) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDragOverLaneId(lane.id);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDragOverLaneId((prev) => (prev === lane.id ? null : prev));
          }
        }}
        onDrop={(e) => handleDropOnLane(e, lane)}
        className={`flex flex-col items-center rounded-[8px] p-2 transition-all min-w-[206px] ${
          isOver
            ? 'bg-blue-50/90 dark:bg-blue-950/40 ring-2 ring-blue-500'
            : 'bg-transparent'
        }`}
      >
        {/* Team Header Pill */}
        <div
          className="px-4 py-2 rounded-[6px] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px] tracking-wide"
          style={{ backgroundColor: lane.color }}
        >
          {lane.title} ({members.length})
        </div>

        {/* Vertical Spine Line */}
        <div className="w-[2px] h-4 bg-gray-400 dark:bg-gray-500" />

        {/* Members Vertical Stack with Connector Dots */}
        <div className="relative pl-4 border-l-2 border-gray-400 dark:border-gray-500 space-y-2 py-1 min-h-[48px]">
          {members.length === 0 ? (
            <div className="w-[186px] py-3 text-center text-[10px] text-gray-400 border border-dashed border-gray-300 dark:border-gray-600 rounded-[6px]">
              Drop user card here
            </div>
          ) : (
            members.map((m) => (
              <div key={`${lane.id}-${m.id}`} className="relative flex items-center">
                <span
                  className="absolute -left-[22px] w-2.5 h-2.5 rounded-full border-2 border-gray-500 bg-emerald-200 dark:bg-emerald-700"
                />
                <span className="w-3 h-[2px] bg-gray-400 dark:bg-gray-500 -ml-4 mr-1 shrink-0" />
                {renderUserCard(m, lane.color, lane.id)}
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 relative flex flex-col overflow-hidden bg-[#F8F9FA] dark:bg-[#1E1E1E]">
      {/* Floating Controls + Staged Save Bar */}
      <div className="absolute top-3 right-3 z-20 flex items-center space-x-2">
        {pendingCount > 0 && (
          <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-[6px] bg-amber-50 dark:bg-amber-950/80 border border-amber-400 shadow-md">
            <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              {pendingCount} unsaved change{pendingCount > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={() => setPendingChanges({})}
              disabled={isSaving}
              className="px-2 h-[26px] rounded-[4px] border border-amber-400 text-[11px] hover:bg-amber-100 dark:hover:bg-amber-900/50 flex items-center space-x-1"
            >
              <X size={12} />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={isSaving}
              className="px-3 h-[26px] rounded-[4px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center space-x-1 shadow-sm disabled:opacity-50"
            >
              <Save size={12} />
              <span>{isSaving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        )}

        <div className="flex items-center space-x-1 bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#555] rounded-[6px] p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Math.round((z - 0.1) * 100) / 100))}
            className="w-7 h-7 rounded hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center justify-center"
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <span className="text-[11px] font-medium w-10 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 100) / 100))}
            className="w-7 h-7 rounded hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center justify-center"
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(0.92)}
            className="w-7 h-7 rounded hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center justify-center"
            title="Reset zoom"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {/* Subtle Hint */}
      {canEdit && (
        <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-[4px] bg-white/90 dark:bg-[#2A2A2A]/90 border border-[#E5E5E5] dark:border-[#4E4E4E] text-[10px] text-gray-500">
          Drag user cards between teams or click Active/Off, then click <b>Save</b> to apply.
        </div>
      )}

      {/* Scrollable Org Chart Canvas with Subtle Grid Background */}
      <div
        className="flex-1 overflow-auto p-10"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top center',
            width: 'max-content',
            margin: '0 auto',
          }}
          className="flex flex-col items-center pb-16"
        >
          {/* Title Pill */}
          <div className="px-8 py-2 rounded-full bg-[#C8DDF8] dark:bg-blue-900/60 text-[#111827] dark:text-blue-100 font-semibold text-[16px] tracking-wide shadow-sm mb-4">
            TEAM ORGANIZATION
          </div>

          {/* Root Node: VU DO */}
          <div className="flex flex-col items-center">
            <div
              onDoubleClick={() => vuDoUser && canEdit && onEditUser(vuDoUser)}
              className="px-7 py-2.5 rounded-[6px] bg-[#B91C1C] text-white font-bold text-[14px] shadow-md flex items-center space-x-2 cursor-pointer"
            >
              {vuDoUser && (
                <ApexAvatar
                  src={vuDoUser.avatar}
                  name={vuDoUser.name}
                  initials={vuDoUser.initials}
                  color="#991B1B"
                  size={26}
                />
              )}
              <span>{vuDoUser?.name?.toUpperCase() || 'VU DO'}</span>
            </div>
            <div className="w-[2px] h-7 bg-[#DC2626]" />
          </div>

          {/* Horizontal Connector Bar for 3 Main Branches */}
          <div className="w-full max-w-[1520px] border-t-2 border-[#DC2626] relative flex items-start justify-between gap-6 pt-5">
            {/* Branch 1: SON LAM */}
            <div className="flex flex-col items-center">
              {renderDropLane(BRANCH_SON_LAM, sonLamMembers)}
            </div>

            {/* Branch 2: DUC PHAM */}
            <div className="flex flex-col items-center">
              {renderDropLane(BRANCH_DUC_PHAM, ducPhamMembers)}
            </div>

            {/* Branch 3: NHAN NGUYEN -> 5 Technical Teams */}
            <div className="flex flex-col items-center">
              <div
                onDoubleClick={() => nhanNguyenUser && canEdit && onEditUser(nhanNguyenUser)}
                className="px-7 py-2.5 rounded-[6px] bg-[#FF5A5F] text-white font-bold text-[13px] shadow-md flex items-center space-x-2 cursor-pointer"
              >
                {nhanNguyenUser && (
                  <ApexAvatar
                    src={nhanNguyenUser.avatar}
                    name={nhanNguyenUser.name}
                    initials={nhanNguyenUser.initials}
                    color="#E11D48"
                    size={26}
                  />
                )}
                <span>{nhanNguyenUser?.name?.toUpperCase() || 'NHAN NGUYEN'}</span>
              </div>
              <div className="w-[2px] h-6 bg-[#FF5A5F]" />

              {/* Horizontal Connector across 5 Teams */}
              <div className="border-t-2 border-[#FF5A5F] pt-4 flex items-start gap-3">
                {NHAN_NGUYEN_TEAMS.map((lane) =>
                  renderDropLane(lane, teamBuckets[lane.id] || [])
                )}
              </div>
            </div>
          </div>

          {/* Bottom Extra Lanes: OTHER & RESIGNED (ĐÃ NGHỈ) */}
          <div className="mt-10 pt-6 border-t-2 border-dashed border-gray-300 dark:border-gray-600 w-full flex items-start justify-center gap-12">
            {renderDropLane(
              { id: 'other', title: 'OTHER', dbTeam: 'OTHER', color: '#64748B' },
              otherUsers
            )}
            {renderDropLane(
              { id: 'resigned', title: 'RESIGNED / ĐÃ NGHỈ', dbTeam: '', color: '#6B7280', isResigned: true },
              resignedUsers
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
