import React, { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Save, X, GripVertical } from 'lucide-react';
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
  if (!u || !s) return false;
  return u === s || u.startsWith(`${s} `) || u.endsWith(` ${s}`) || u.includes(` ${s} `);
};

// Horizontal bus row where connector line starts exactly at first child's center and ends at last child's center (zero overhang)
const BranchBus: React.FC<{ color: string; gapClass?: string; children: React.ReactNode }> = ({
  color,
  gapClass = 'gap-6',
  children,
}) => {
  const items = React.Children.toArray(children).filter(Boolean);
  const count = items.length;
  return (
    <div className={`flex items-start ${gapClass}`}>
      {items.map((child, idx) => (
        <div key={idx} className="relative flex flex-col items-center">
          {count > 1 && (
            <div
              className="absolute top-0 h-[2px] pointer-events-none"
              style={{
                backgroundColor: color,
                left: idx === 0 ? '50%' : '-24px',
                right: idx === count - 1 ? '50%' : '-24px',
              }}
            />
          )}
          {child}
        </div>
      ))}
    </div>
  );
};

// Reusable downward arrow connector matching org chart style
const DownArrow: React.FC<{ color: string; height?: number }> = ({ color, height = 22 }) => (
  <div className="flex flex-col items-center shrink-0" style={{ height: `${height}px` }}>
    <div className="w-[2px] flex-1" style={{ backgroundColor: color }} />
    <div
      style={{
        width: 0,
        height: 0,
        borderLeft: '5px solid transparent',
        borderRight: '5px solid transparent',
        borderTop: `7px solid ${color}`,
      }}
    />
  </div>
);

// All seed names that belong to the fixed org chart hierarchy
const CHART_SEEDS = [
  'VU DO',
  'SON LAM', 'LINH HUYNH', 'NGAN TRAN',
  'DUC PHAM', 'NHAN PHAM', 'KY PHAN', 'MINH NGUYEN',
  'NHAN NGUYEN',
  'HOANG PHAM', 'TIEN TRAN', 'TRUNG NGUYEN', 'ANH NGUYEN',
  'CUONG PHAM', 'NAM LE', 'LOC PHAM', 'QUANG TRAN', 'KHANG TRINH',
  'NGUYEN LY', 'KHIEM NGUYEN', 'KHANH NGUYEN', 'QUAN NGUYEN',
];

const persistedUserMindmap: {
  zoom: number;
  pan: { x: number; y: number };
  pendingChanges: Record<string, PendingUserChange>;
} = {
  zoom: 0.85,
  pan: { x: 0, y: 0 },
  pendingChanges: {},
};

export const UserMindmap: React.FC<UserMindmapProps> = ({ users, onEditUser }) => {
  const { can, isAdminApp, initData, pushToast } = useAppStore();
  const canEdit = can('user_edit') || isAdminApp();

  const [zoom, setZoomState] = useState(() => persistedUserMindmap.zoom);
  const [pan, setPanState] = useState(() => persistedUserMindmap.pan);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const lastMiddleClickRef = useRef(0);

  const [pendingChanges, setPendingChangesState] = useState<Record<string, PendingUserChange>>(
    () => persistedUserMindmap.pendingChanges
  );

  const setZoom = (updater: number | ((z: number) => number)) => {
    setZoomState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      persistedUserMindmap.zoom = next;
      return next;
    });
  };
  const setPan = (next: { x: number; y: number }) => {
    persistedUserMindmap.pan = next;
    setPanState(next);
  };
  const setPendingChanges = (
    updater:
      | Record<string, PendingUserChange>
      | ((prev: Record<string, PendingUserChange>) => Record<string, PendingUserChange>)
  ) => {
    setPendingChangesState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      persistedUserMindmap.pendingChanges = next;
      return next;
    });
  };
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
      useAppStore.setState((s) => ({
        users: s.users.map((u) => {
          const ch = pendingChanges[u.id];
          if (!ch) return u;
          return {
            ...u,
            ...(ch.team !== undefined ? { team: ch.team } : {}),
            ...(ch.layout !== undefined ? { layout: ch.layout } : {}),
          };
        }),
      }));
      setPendingChanges({});
      pushToast('Saved', `Updated ${entries.length} user(s) in team organization.`, 'success');
    } catch (err) {
      console.error('Save user org changes failed:', err);
      pushToast('Error', 'Could not save team changes.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Infinite wheel zoom (no upper cap!) + middle-mouse / background drag pan
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setZoom((z) => Math.max(0.05, Math.round(z * factor * 1000) / 1000));
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    // Double middle-click zooms back to center of context
    if (e.button === 1) {
      const now = Date.now();
      if (now - lastMiddleClickRef.current < 350) {
        e.preventDefault();
        lastMiddleClickRef.current = 0;
        setZoom(0.85);
        setPan({ x: 0, y: 0 });
        return;
      }
      lastMiddleClickRef.current = now;
    }
    // Pan with middle mouse button OR left click anywhere not on a user card / interactive control
    const target = e.target as HTMLElement;
    const isMiddle = e.button === 1;
    const isNonCardLeft =
      e.button === 0 && !target.closest('[data-mindmap-card="true"], button, input, select');
    if (!isMiddle && !isNonCardLeft) return;
    e.preventDefault();
    isPanningRef.current = true;
    panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
    const onMove = (ev: MouseEvent) => {
      if (!isPanningRef.current) return;
      setPan({
        x: panStartRef.current.px + (ev.clientX - panStartRef.current.mx),
        y: panStartRef.current.py + (ev.clientY - panStartRef.current.my),
      });
    };
    const onUp = () => {
      isPanningRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Resolve exact hierarchy slots from users + pendingChanges
  const org = useMemo(() => {
    const active = users.filter((u) => !isUserResigned(u));
    const resigned = users.filter((u) => isUserResigned(u));

    const findActive = (seed: string) => active.find((u) => matchesSeed(u.name, seed));

    // Helper: pick ordered seed users (respecting if user was staged to a different team) + any extra users whose team matches
    const resolveOrderedMembers = (
      seeds: string[],
      teamMatch: (teamUpper: string) => boolean,
      excludeIds: Set<string>
    ): User[] => {
      const list: User[] = [];
      const used = new Set<string>();

      // 1. Seed members in exact chart order (unless staged away to another team)
      seeds.forEach((s) => {
        const found = findActive(s);
        if (!found || excludeIds.has(found.id) || used.has(found.id)) return;
        const stagedTeam = pendingChanges[found.id]?.team;
        if (stagedTeam !== undefined && !teamMatch(stagedTeam.toUpperCase())) return;
        list.push(found);
        used.add(found.id);
      });

      // 2. Additional active users whose effective team matches this lane
      active.forEach((u) => {
        if (excludeIds.has(u.id) || used.has(u.id)) return;
        const effTeam = getEffectiveTeam(u).toUpperCase();
        const stagedTeam = pendingChanges[u.id]?.team;
        if (stagedTeam !== undefined) {
          if (teamMatch(stagedTeam.toUpperCase())) {
            list.push(u);
            used.add(u.id);
          }
        } else if (teamMatch(effTeam) && !CHART_SEEDS.some((s) => matchesSeed(u.name, s))) {
          list.push(u);
          used.add(u.id);
        }
      });

      return list;
    };

    const vuDo = findActive('VU DO');
    const sonLam = findActive('SON LAM');
    const ducPham = findActive('DUC PHAM');
    const nhanNguyen = findActive('NHAN NGUYEN');
    const cuongPham = findActive('CUONG PHAM');
    const nguyenLy = findActive('NGUYEN LY');
    const khanhNguyen = findActive('KHANH NGUYEN');

    const topExclude = new Set([vuDo?.id, sonLam?.id, ducPham?.id, nhanNguyen?.id].filter(Boolean) as string[]);

    const sonLamSubs = resolveOrderedMembers(
      ['LINH HUYNH', 'NGAN TRAN'],
      (t) => t === 'ADMIN' || t === 'HR',
      topExclude
    );

    const ducPhamSubs = resolveOrderedMembers(
      ['NHAN PHAM', 'KY PHAN', 'MINH NGUYEN'],
      (t) => t === 'ENGINEER',
      topExclude
    );

    const ptreo1Peers = resolveOrderedMembers(
      ['HOANG PHAM', 'TIEN TRAN', 'TRUNG NGUYEN', 'ANH NGUYEN'],
      (t) => t === 'PT&REO 1',
      topExclude
    );

    const ptreo2Exclude = new Set([...topExclude, ...(cuongPham ? [cuongPham.id] : [])]);
    const ptreo2Subs = resolveOrderedMembers(
      ['NAM LE', 'LOC PHAM', 'QUANG TRAN', 'KHANG TRINH'],
      (t) => t === 'PT&REO 2',
      ptreo2Exclude
    );

    const modelingExclude = new Set([
      ...topExclude,
      ...(nguyenLy ? [nguyenLy.id] : []),
      ...(khanhNguyen ? [khanhNguyen.id] : []),
    ]);
    const nguyenLySubs = resolveOrderedMembers(['KHIEM NGUYEN'], () => false, modelingExclude);
    const khanhModelingSubs = resolveOrderedMembers(
      ['QUAN NGUYEN', 'KHANG TRINH'],
      (t) => t === 'MODELLING' || t === 'MODELING',
      new Set([...modelingExclude, ...nguyenLySubs.map((x) => x.id)])
    );

    const mtoSubs = resolveOrderedMembers(
      ['KHANG TRINH'],
      (t) => t === 'MTO',
      new Set([...topExclude, ...(khanhNguyen ? [khanhNguyen.id] : [])])
    );

    const rndSubs = resolveOrderedMembers(
      ['NGUYEN LY'],
      (t) => t === 'R&D' || t === 'RND',
      new Set([...topExclude, ...(khanhNguyen ? [khanhNguyen.id] : [])])
    );

    // Collect all placed user IDs to determine OTHER
    const placedIds = new Set<string>(
      [
        vuDo, sonLam, ducPham, nhanNguyen, cuongPham, nguyenLy, khanhNguyen,
        ...sonLamSubs, ...ducPhamSubs, ...ptreo1Peers, ...ptreo2Subs,
        ...nguyenLySubs, ...khanhModelingSubs, ...mtoSubs, ...rndSubs,
      ]
        .filter(Boolean)
        .map((u) => u!.id)
    );

    const others = active.filter((u) => {
      const stagedTeam = pendingChanges[u.id]?.team;
      if (stagedTeam !== undefined) return stagedTeam.toUpperCase() === 'OTHER';
      return !placedIds.has(u.id);
    });

    return {
      vuDo,
      sonLam,
      ducPham,
      nhanNguyen,
      cuongPham,
      nguyenLy,
      khanhNguyen,
      sonLamSubs,
      ducPhamSubs,
      ptreo1Peers,
      ptreo2Subs,
      nguyenLySubs,
      khanhModelingSubs,
      mtoSubs,
      rndSubs,
      others,
      resigned,
    };
  }, [users, pendingChanges]);

  const pendingCount = Object.keys(pendingChanges).length;

  const renderUserCard = (
    u: User | undefined,
    fallbackLabel: string,
    accentColor: string,
    keyPrefix: string,
    variant: 'leader' | 'subleader' | 'member' = 'member'
  ) => {
    if (!u) {
      return (
        <div
          key={`${keyPrefix}-placeholder`}
          className="px-4 py-2 rounded-[6px] font-bold text-[12px] text-white text-center shadow-sm min-w-[140px]"
          style={{ backgroundColor: accentColor }}
        >
          {fallbackLabel}
        </div>
      );
    }

    const change = pendingChanges[u.id];
    const resigned = isUserResigned(u);
    const effTeam = getEffectiveTeam(u);
    const isDirty = Boolean(change);
    const isFilledHeader = variant === 'leader';

    return (
      <div
        key={`${keyPrefix}-${u.id}`}
        data-mindmap-card="true"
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
        className={`group relative rounded-[6px] border px-2.5 py-1.5 shadow-sm transition-all ${
          canEdit ? 'cursor-grab active:cursor-grabbing' : ''
        } ${
          isFilledHeader
            ? 'min-w-[216px] text-white border-transparent'
            : variant === 'subleader'
            ? 'w-[228px] bg-white dark:bg-[#2A2A2A] border-2'
            : 'w-[228px] bg-white dark:bg-[#2A2A2A] border-[#D4D4D4] dark:border-[#555]'
        } ${isDirty ? 'ring-2 ring-amber-400' : ''} ${resigned ? 'opacity-80' : ''}`}
        style={
          isFilledHeader
            ? { backgroundColor: accentColor }
            : variant === 'subleader'
            ? { borderColor: accentColor }
            : { borderLeftWidth: 4, borderLeftColor: accentColor }
        }
        title={`${u.name} · ${effTeam || 'Other'} · Double-click to edit, drag to change team`}
      >
        <div className="flex items-center space-x-2 min-w-0">
          {canEdit && (
            <GripVertical
              size={12}
              className={`shrink-0 -ml-0.5 ${isFilledHeader ? 'text-white/75' : 'text-gray-400 opacity-60 group-hover:opacity-100'}`}
            />
          )}
          <ApexAvatar
            src={u.avatar}
            name={u.name}
            initials={u.initials}
            color={u.color || accentColor}
            size={24}
          />
          <div className="min-w-0 flex-1">
            <div
              className={`text-[11px] font-bold truncate ${
                isFilledHeader ? 'text-white' : 'text-[#1F1F1F] dark:text-[#F3F3F3]'
              }`}
            >
              {u.name}
            </div>
            {!isFilledHeader && (
              <div className="text-[9px] text-[#888] truncate">{effTeam || 'Other'}</div>
            )}
          </div>
        </div>
        {isDirty && (
          <div
            className={`mt-1 text-[9px] font-semibold truncate ${
              isFilledHeader ? 'text-amber-200' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            Pending: {change.layout === 'delete' ? 'Resigned' : change.layout === '' && u.layout === 'delete' ? 'Active' : ''}
            {change.team !== undefined ? ` → ${change.team}` : ''}
          </div>
        )}
      </div>
    );
  };

  // Vertical spine with green junction dots that terminates cleanly at the last member's dot (zero dangling line)
  const renderVerticalSpine = (members: User[], accentColor: string, keyPrefix: string) => {
    if (members.length === 0) return null;
    return (
      <div className="relative ml-4 pl-6 pt-2 flex flex-col">
        {members.map((m, idx) => {
          const isLast = idx === members.length - 1;
          return (
            <div key={`${keyPrefix}-${m.id}`} className={`relative flex items-center ${isLast ? '' : 'pb-2.5'}`}>
              {/* Vertical spine segment: extends from top to bottom for non-last, stops at 50% (center of dot) for last */}
              <span
                className="absolute -left-6 w-[2.5px] bg-[#1F1F1F] dark:bg-gray-400 pointer-events-none"
                style={{
                  top: idx === 0 ? '-8px' : '0px',
                  bottom: isLast ? '50%' : '0px',
                }}
              />
              {/* Horizontal branch stub into card */}
              <span className="absolute -left-6 top-1/2 -translate-y-1/2 w-6 h-[2px] bg-[#1F1F1F] dark:bg-gray-400 pointer-events-none" />
              {/* Green junction dot */}
              <span className="absolute -left-[29px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border-2 border-[#1F1F1F] dark:border-gray-300 bg-[#86EFAC] dark:bg-emerald-600 z-10 pointer-events-none" />
              {renderUserCard(m, m.name, accentColor, keyPrefix, 'member')}
            </div>
          );
        })}
      </div>
    );
  };

  const laneDropProps = (lane: { id: string; dbTeam: string; isResigned?: boolean }) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canEdit) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDragOverLaneId(lane.id);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
        setDragOverLaneId((prev) => (prev === lane.id ? null : prev));
      }
    },
    onDrop: (e: React.DragEvent) => handleDropOnLane(e, lane),
  });

  return (
    <div className="flex-1 relative flex flex-col overflow-hidden bg-[#F8F9FA] dark:bg-[#1E1E1E] select-none">
      {/* Floating Controls + Staged Save Bar */}
      <div className="absolute top-3 right-3 z-20 flex items-center space-x-2">
        {pendingCount > 0 && (
          <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-[6px] bg-amber-50 dark:bg-amber-950/90 border border-amber-400 shadow-md">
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
            onClick={() => setZoom((z) => Math.max(0.05, Math.round((z / 1.15) * 1000) / 1000))}
            className="w-7 h-7 rounded hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center justify-center"
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <span className="text-[11px] font-medium min-w-[44px] text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.round(z * 1.15 * 1000) / 1000)}
            className="w-7 h-7 rounded hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center justify-center"
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(0.85);
              setPan({ x: 0, y: 0 });
            }}
            className="w-7 h-7 rounded hover:bg-gray-100 dark:hover:bg-[#3A3A3A] flex items-center justify-center"
            title="Reset zoom & pan"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {/* Hint */}
      <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-[4px] bg-white/90 dark:bg-[#2A2A2A]/90 border border-[#E5E5E5] dark:border-[#4E4E4E] text-[10px] text-gray-500 dark:text-gray-300">
        Scroll wheel to zoom infinitely · Drag background / middle-click to pan
        {canEdit && ' · Drag cards to change team, then Save'}
      </div>

      {/* Infinite Zoom + Pan Canvas */}
      <div
        data-canvas-bg="true"
        onWheel={handleWheel}
        onMouseDown={handleCanvasMouseDown}
        className="flex-1 overflow-hidden relative cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        <div
          data-canvas-bg="true"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'top center',
            width: 'max-content',
            margin: '44px auto 80px',
          }}
          className="flex flex-col items-center"
        >
          {/* Title Pill */}
          <div className="px-8 py-2 rounded-full bg-[#C8DDF8] dark:bg-blue-900/60 text-[#111827] dark:text-blue-100 font-semibold text-[16px] tracking-wide shadow-sm mb-3">
            TEAM ORGANIZATION
          </div>

          {/* Root Level 0: VU DO */}
          <div className="flex flex-col items-center">
            {renderUserCard(org.vuDo, 'VU DO', '#B91C1C', 'root', 'leader')}
            <div className="w-[2px] h-7 bg-[#DC2626]" />
          </div>

          {/* Level 1 Horizontal Bus (Red) with 3 Downward Arrows -> SON LAM | DUC PHAM | NHAN NGUYEN */}
          <BranchBus color="#DC2626" gapClass="gap-10">
            {/* Branch 1: SON LAM */}
            <div
              {...laneDropProps({ id: 'son_lam', dbTeam: 'ADMIN' })}
              className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                dragOverLaneId === 'son_lam' ? 'bg-red-50/80 dark:bg-red-950/40 ring-2 ring-red-400' : ''
              }`}
            >
              <DownArrow color="#DC2626" height={24} />
              {renderUserCard(org.sonLam, 'SON LAM', '#FF5A5F', 'branch-sonlam', 'leader')}
              {renderVerticalSpine(org.sonLamSubs, '#FF5A5F', 'sonlam')}
            </div>

            {/* Branch 2: DUC PHAM */}
            <div
              {...laneDropProps({ id: 'duc_pham', dbTeam: 'ENGINEER' })}
              className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                dragOverLaneId === 'duc_pham' ? 'bg-amber-50/80 dark:bg-amber-950/40 ring-2 ring-amber-400' : ''
              }`}
            >
              <DownArrow color="#DC2626" height={24} />
              {renderUserCard(org.ducPham, 'DUC PHAM', '#EAB308', 'branch-ducpham', 'leader')}
              {renderVerticalSpine(org.ducPhamSubs, '#EAB308', 'ducpham')}
            </div>

            {/* Branch 3: NHAN NGUYEN -> 5 Technical Team Branches */}
            <div className="flex flex-col items-center">
              <DownArrow color="#DC2626" height={24} />
              {renderUserCard(org.nhanNguyen, 'NHAN NGUYEN', '#FF5A5F', 'branch-nhan', 'leader')}
              <div className="w-[2px] h-6 bg-[#FF5A5F]" />

              {/* Level 2 Horizontal Bus (Coral) with 5 Downward Arrows */}
              <BranchBus color="#FF5A5F" gapClass="gap-6">
                {/* 3.1 PT&REO TEAM 1: 4 Horizontal Peer Cards with Purple Arrows */}
                <div
                  {...laneDropProps({ id: 'ptreo_1', dbTeam: 'PT&REO 1' })}
                  className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                    dragOverLaneId === 'ptreo_1' ? 'bg-purple-50/80 dark:bg-purple-950/40 ring-2 ring-purple-500' : ''
                  }`}
                >
                  <DownArrow color="#FF5A5F" height={24} />
                  <div className="px-5 py-2 rounded-[6px] bg-[#7C3AED] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                    PT&amp;REO TEAM 1
                  </div>
                  <div className="w-[2px] h-5 bg-[#7C3AED]" />
                  <BranchBus color="#7C3AED" gapClass="gap-3">
                    {org.ptreo1Peers.map((m) => (
                      <div key={`pt1-${m.id}`} className="flex flex-col items-center">
                        <DownArrow color="#7C3AED" height={18} />
                        {renderUserCard(m, m.name, '#7C3AED', 'pt1', 'subleader')}
                      </div>
                    ))}
                  </BranchBus>
                </div>

                {/* 3.2 PT&REO TEAM 2: CUONG PHAM sub-leader -> Vertical Spine */}
                <div
                  {...laneDropProps({ id: 'ptreo_2', dbTeam: 'PT&REO 2' })}
                  className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                    dragOverLaneId === 'ptreo_2' ? 'bg-purple-50/80 dark:bg-purple-950/40 ring-2 ring-purple-500' : ''
                  }`}
                >
                  <DownArrow color="#FF5A5F" height={24} />
                  <div className="px-5 py-2 rounded-[6px] bg-[#7C3AED] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                    PT&amp;REO TEAM 2
                  </div>
                  <DownArrow color="#7C3AED" height={24} />
                  {renderUserCard(org.cuongPham, 'CUONG PHAM', '#7C3AED', 'pt2-lead', 'subleader')}
                  {renderVerticalSpine(org.ptreo2Subs, '#7C3AED', 'pt2')}
                </div>

                {/* 3.3 MODELING TEAM: 2 Sub-leaders (NGUYEN LY & KHANH NGUYEN) with Green Arrows -> Vertical Spines */}
                <div
                  {...laneDropProps({ id: 'modeling', dbTeam: 'MODELLING' })}
                  className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                    dragOverLaneId === 'modeling' ? 'bg-emerald-50/80 dark:bg-emerald-950/40 ring-2 ring-emerald-500' : ''
                  }`}
                >
                  <DownArrow color="#FF5A5F" height={24} />
                  <div className="px-5 py-2 rounded-[6px] bg-[#16A34A] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                    MODELING TEAM
                  </div>
                  <div className="w-[2px] h-5 bg-[#16A34A]" />
                  <BranchBus color="#16A34A" gapClass="gap-5">
                    <div className="flex flex-col items-center">
                      <DownArrow color="#16A34A" height={18} />
                      {renderUserCard(org.nguyenLy, 'NGUYEN LY', '#16A34A', 'mod-ly', 'subleader')}
                      {renderVerticalSpine(org.nguyenLySubs, '#16A34A', 'mod-ly-sub')}
                    </div>
                    <div className="flex flex-col items-center">
                      <DownArrow color="#16A34A" height={18} />
                      {renderUserCard(org.khanhNguyen, 'KHANH NGUYEN', '#16A34A', 'mod-khanh', 'subleader')}
                      {renderVerticalSpine(org.khanhModelingSubs, '#16A34A', 'mod-khanh-sub')}
                    </div>
                  </BranchBus>
                </div>

                {/* 3.4 MTO TEAM: KHANH NGUYEN sub-leader -> KHANG TRINH */}
                <div
                  {...laneDropProps({ id: 'mto', dbTeam: 'MTO' })}
                  className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                    dragOverLaneId === 'mto' ? 'bg-blue-50/80 dark:bg-blue-950/40 ring-2 ring-blue-500' : ''
                  }`}
                >
                  <DownArrow color="#FF5A5F" height={24} />
                  <div className="px-5 py-2 rounded-[6px] bg-[#1D4ED8] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                    MTO TEAM
                  </div>
                  <DownArrow color="#1D4ED8" height={24} />
                  {renderUserCard(org.khanhNguyen, 'KHANH NGUYEN', '#1D4ED8', 'mto-lead', 'subleader')}
                  {renderVerticalSpine(org.mtoSubs, '#1D4ED8', 'mto')}
                </div>

                {/* 3.5 R&D TEAM: KHANH NGUYEN sub-leader -> NGUYEN LY */}
                <div
                  {...laneDropProps({ id: 'rnd', dbTeam: 'R&D' })}
                  className={`flex flex-col items-center rounded-[8px] px-2 pb-2 transition-colors ${
                    dragOverLaneId === 'rnd' ? 'bg-orange-50/80 dark:bg-orange-950/40 ring-2 ring-orange-500' : ''
                  }`}
                >
                  <DownArrow color="#FF5A5F" height={24} />
                  <div className="px-5 py-2 rounded-[6px] bg-[#EA580C] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                    R&amp;D TEAM
                  </div>
                  <DownArrow color="#EA580C" height={24} />
                  {renderUserCard(org.khanhNguyen, 'KHANH NGUYEN', '#EA580C', 'rnd-lead', 'subleader')}
                  {renderVerticalSpine(org.rndSubs, '#EA580C', 'rnd')}
                </div>
              </BranchBus>
            </div>
          </BranchBus>

          {/* Extra Lanes: OTHER & RESIGNED (ĐÃ NGHỈ) */}
          <div className="mt-12 pt-6 border-t-2 border-dashed border-gray-300 dark:border-gray-600 w-full flex items-start justify-center gap-16">
            <div
              {...laneDropProps({ id: 'other', dbTeam: 'OTHER' })}
              className={`flex flex-col items-center rounded-[8px] p-2 min-w-[210px] transition-colors ${
                dragOverLaneId === 'other' ? 'bg-slate-100 dark:bg-slate-800/70 ring-2 ring-slate-400' : ''
              }`}
            >
              <div className="px-5 py-2 rounded-[6px] bg-[#64748B] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                OTHER ({org.others.length})
              </div>
              {org.others.length > 0 ? (
                renderVerticalSpine(org.others, '#64748B', 'other')
              ) : (
                <div className="mt-3 w-[174px] py-3 text-center text-[10px] text-gray-400 border border-dashed border-gray-300 dark:border-gray-600 rounded-[6px]">
                  Drop user here
                </div>
              )}
            </div>

            <div
              {...laneDropProps({ id: 'resigned', dbTeam: '', isResigned: true })}
              className={`flex flex-col items-center rounded-[8px] p-2 min-w-[210px] transition-colors ${
                dragOverLaneId === 'resigned' ? 'bg-red-50/80 dark:bg-red-950/40 ring-2 ring-red-400' : ''
              }`}
            >
              <div className="px-5 py-2 rounded-[6px] bg-[#6B7280] text-white font-bold text-[12px] text-center shadow-sm min-w-[164px]">
                RESIGNED ({org.resigned.length})
              </div>
              {org.resigned.length > 0 ? (
                renderVerticalSpine(org.resigned, '#6B7280', 'resigned')
              ) : (
                <div className="mt-3 w-[174px] py-3 text-center text-[10px] text-gray-400 border border-dashed border-gray-300 dark:border-gray-600 rounded-[6px]">
                  Drop user here
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
