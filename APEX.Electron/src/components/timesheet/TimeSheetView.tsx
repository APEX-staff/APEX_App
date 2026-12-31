import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { RotateCw, Plus, Trash2, Save, Send, FileSpreadsheet } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { timesheetService, TimeSheetRow, TimeSheetTypeOption } from '@/services/timesheetService';
import { getIsoWeekInfo, getIsoWeekRange, workHours } from '@/utils/dateUtils';
import { canExportTimeSheetExcel } from '@/utils/permissionUtils';
import type { SheetPieChartSpec } from '@/utils/excelPieChart';
import { getTaskStatusName } from '@/utils/statusConstants';
import { notifyService } from '@/services/notifyService';
import { mailService, resolveUserEmail } from '@/services/mailService';
import { getSupabase } from '@/services/supabase';
import { ApexAvatar, ApexButtonSpinner, ApexHoverTooltip, ApexSegmentedToggle, ApexSelect, ApexTextBox } from '@/components/ui/ApexControls';

interface UIRow {
  id: string;
  isNew?: boolean;
  projectId: string;
  type: string;
  mon: string;
  tue: string;
  wed: string;
  thu: string;
  fri: string;
  sat: string;
  sun: string;
}

const roundHalfHour = (h: number) => (h > 0 ? Math.ceil(h * 2) / 2 : 0);

const defaultTypeForTeam = (team?: string, isApexVirtual?: boolean): string => {
  if (isApexVirtual) return 'LEARNING';
  const t = (team || '').toUpperCase();
  if (t.includes('MODEL') || t.includes('PT') || t.includes('REO')) return 'DRAFTING';
  return 'DESIGN';
};

let cachedTimeSheetTypes: TimeSheetTypeOption[] | null = null;
const timeSheetViewCache = new Map<string, { myRows?: UIRow[]; allWeekSheets?: TimeSheetRow[] }>();

export function invalidateTimeSheetViewCache() {
  timeSheetViewCache.clear();
}

export const TimeSheetView: React.FC = () => {
  const { projects, users, tasks, currentUser, appSettings, roles, userRoles, selectedRoleOverride, can, isAdminApp, pushToast, activeTimeSheetDate, setActiveTimeSheetDate } = useAppStore();

  const initialWeek = useMemo(() => getIsoWeekInfo(new Date()), []);
  const [selectedYear, setSelectedYear] = useState<number>(initialWeek.year);
  const [selectedWeek, setSelectedWeek] = useState<number>(initialWeek.week);
  const [yearInput, setYearInput] = useState<string>(String(initialWeek.year));
  const [weekInput, setWeekInput] = useState<string>(String(initialWeek.week));
  const [isUserMode, setIsUserMode] = useState(false);

  const initialKey = `${currentUser.id}|${initialWeek.year}|${initialWeek.week}|me`;
  const [typesItems, setTypesItems] = useState<TimeSheetTypeOption[]>(() => cachedTimeSheetTypes || []);
  const [myRows, setMyRows] = useState<UIRow[]>(() => timeSheetViewCache.get(initialKey)?.myRows || []);
  const [deletedRowIds, setDeletedRowIds] = useState<string[]>([]);
  const [allWeekSheets, setAllWeekSheets] = useState<TimeSheetRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [exportByMonth, setExportByMonth] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Jump to the right ISO year/week when opened from a TimeSheet notification
  useEffect(() => {
    if (!activeTimeSheetDate) return;
    const d = new Date(activeTimeSheetDate);
    if (!isNaN(d.getTime())) {
      const info = getIsoWeekInfo(d);
      setSelectedYear(info.year);
      setSelectedWeek(info.week);
      setYearInput(String(info.year));
      setWeekInput(String(info.week));
    }
    setActiveTimeSheetDate(null);
  }, [activeTimeSheetDate, setActiveTimeSheetDate]);

  const canExportExcel = useMemo(
    () => can('timesheet_export') || canExportTimeSheetExcel(currentUser.name, isAdminApp()),
    [can, currentUser.name, isAdminApp]
  );

  const canEditAllTsTypes = useMemo(
    () => Boolean(appSettings.edit_timesheet_type),
    [appSettings.edit_timesheet_type]
  );

  const isApexSheetProject = useCallback(
    (projId: string) => {
      const p = projects.find((x) => x.id === projId);
      if (!p) return false;
      return p.layout === 'timesheet' || (p.key || '').toUpperCase() === 'APEX';
    },
    [projects]
  );

  const canViewAllUsers = can('timesheet_view_all') || can('can_setup') || isAdminApp();

  const typesList = useMemo(
    () =>
      typesItems.length > 0
        ? typesItems.map((t) => t.type)
        : ['LEARNING', 'MTO', 'QA CHECK', 'DESIGN', 'DRAFTING'],
    [typesItems]
  );

  const typesMap = useMemo(() => {
    const m = new Map<string, string>();
    typesItems.forEach((t) => {
      m.set(t.id, t.type);
      m.set(t.type, t.id);
    });
    return m;
  }, [typesItems]);

  const weekDates = useMemo(() => {
    const { monday } = getIsoWeekRange(selectedYear, selectedWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + i));
      const label = `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]} ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      return { date: d, label };
    });
  }, [selectedYear, selectedWeek]);

  const trySpan = useCallback((t: (typeof tasks)[number]): { from: Date; to: Date } | null => {
    const parseOpt = (v?: string | null) => {
      if (!v) return null;
      const d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    };
    const sAt = parseOpt(t.startedAt);
    const pStart = parseOpt(t.plannedStart);
    const pEnd = parseOpt(t.plannedEnd);
    const cAt = parseOpt(t.completedAt);

    let start: Date | null = null;
    if (sAt && pStart) start = sAt < pStart ? sAt : pStart;
    else start = sAt || pStart || pEnd;

    let end: Date | null = null;
    if (cAt && pEnd) end = cAt > pEnd ? cAt : pEnd;
    else end = cAt || pEnd || sAt || pStart;

    if (!start || !end) return null;
    return { from: start, to: end < start ? start : end };
  }, []);

  const resolveAutoTypeForProject = useCallback(
    (projId: string): string => {
      const isApex = isApexSheetProject(projId);
      if (isApex) {
        return typesList.find((t) => !/leave|holiday/i.test(t)) || typesList[0] || 'R&D';
      }
      const { monday, sunday } = getIsoWeekRange(selectedYear, selectedWeek);
      const weekStart = new Date(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate(), 0, 0, 0);
      const weekEnd = new Date(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate(), 23, 59, 59);

      const projTasks = tasks.filter(
        (t) => !t.isDeleted && t.projectId === projId && t.assignedToId === currentUser.id && t.timesheetTypeId
      );
      const weekTasks = projTasks.filter((t) => {
        const span = trySpan(t);
        if (!span) return false;
        return span.from <= weekEnd && span.to >= weekStart;
      });
      const source = weekTasks.length > 0 ? weekTasks : projTasks;
      const typeNames = Array.from(
        new Set(
          source
            .map((t) => (t.timesheetTypeId ? typesMap.get(t.timesheetTypeId) : undefined))
            .filter((n): n is string => Boolean(n))
        )
      );
      if (typeNames.length === 1) return typeNames[0];
      if (typeNames.length > 1) return typeNames.join(' / ');
      // Fallback by team against available typesList
      const fallback = defaultTypeForTeam(currentUser.team, false);
      const exactMatch = typesList.find((t) => t.toLowerCase() === fallback.toLowerCase());
      return exactMatch || typesList.find((t) => !/leave|holiday/i.test(t)) || fallback;
    },
    [isApexSheetProject, selectedYear, selectedWeek, tasks, currentUser.id, currentUser.team, trySpan, typesMap, typesList]
  );

  const calcNetHours = useCallback(
    (
      task: (typeof tasks)[number],
      family: (typeof tasks),
      dayStart: Date,
      dayEnd: Date
    ): { gross: number; check: number; net: number } => {
      const span = trySpan(task);
      if (!span) return { gross: 0, check: 0, net: 0 };
      const clipFrom = span.from > dayStart ? span.from : dayStart;
      const clipTo = span.to < dayEnd ? span.to : dayEnd;
      if (clipTo <= clipFrom) return { gross: 0, check: 0, net: 0 };

      const weekend = clipFrom.getDay() === 0 || clipFrom.getDay() === 6 || Boolean(task.otNote?.trim());
      const gross = workHours(clipFrom, clipTo, weekend);

      const checkChildren = family.filter((item) => item.parentId === task.id && item.checkOnly);
      let intervals: Array<{ start: Date; end: Date }> = [{ start: clipFrom, end: clipTo }];
      for (const child of checkChildren) {
        const cSpan = trySpan(child);
        if (!cSpan) continue;
        const next: Array<{ start: Date; end: Date }> = [];
        for (const iv of intervals) {
          if (cSpan.to <= iv.start || cSpan.from >= iv.end) {
            next.push(iv);
          } else {
            if (cSpan.from > iv.start) next.push({ start: iv.start, end: cSpan.from });
            if (cSpan.to < iv.end) next.push({ start: cSpan.to, end: iv.end });
          }
        }
        intervals = next;
      }

      const net = intervals.reduce((sum, iv) => sum + workHours(iv.start, iv.end, weekend), 0);
      const check = Math.max(0, gross - net);
      return { gross, check, net };
    },
    [trySpan]
  );

  const renderProjectTip = useCallback(
    (projectId: string, ownerId: string, onlyOffset?: number) => {
      const proj = projects.find((p) => p.id === projectId);
      if (!proj) return null;
      const title = proj.key ? `${proj.key} - ${proj.name}` : proj.name;
      const monUtc = weekDates[0]?.date;
      if (!monUtc) return null;
      const weekStart = new Date(monUtc.getUTCFullYear(), monUtc.getUTCMonth(), monUtc.getUTCDate());
      const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);

      const allProjWeek = tasks.filter((t) => {
        if (t.projectId !== projectId) return false;
        const sp = trySpan(t);
        return sp ? sp.from < weekEnd && sp.to >= weekStart : false;
      });
      const ownerTasks = allProjWeek.filter((t) => t.assignedToId === ownerId);

      const fmtH = (h: number) => (Math.round(h * 10) / 10).toString();
      const fmtClock = (d: Date) =>
        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

      if (ownerTasks.length === 0) {
        return (
          <div className="text-[12px] space-y-0.5">
            <div className="font-semibold">{title}</div>
            <div>{onlyOffset !== undefined ? `No tasks on ${weekDates[onlyOffset]?.label || ''}` : 'No tasks this week'}</div>
          </div>
        );
      }

      const ownerIds = new Set(ownerTasks.map((t) => t.id));
      const dayBlocks: React.ReactNode[] = [];

      const startOffset = onlyOffset !== undefined ? onlyOffset : 0;
      const endOffset = onlyOffset !== undefined ? onlyOffset + 1 : 7;

      for (let offset = startOffset; offset < endOffset; offset++) {
        const dUtc = weekDates[offset]?.date;
        if (!dUtc) continue;
        const dayStart = new Date(dUtc.getUTCFullYear(), dUtc.getUTCMonth(), dUtc.getUTCDate());
        const dayEnd = new Date(dayStart.getTime() + 86400000);
        const onDay = ownerTasks.filter((t) => {
          const sp = trySpan(t);
          return sp ? sp.from < dayEnd && sp.to >= dayStart : false;
        });
        if (onDay.length === 0) continue;

        const netSum = onDay
          .filter((t) => !t.parentId || !ownerIds.has(t.parentId))
          .reduce((sum, t) => sum + calcNetHours(t, allProjWeek, dayStart, dayEnd).net, 0);

        const dayIds = new Set(onDay.map((t) => t.id));
        const roots = onDay
          .filter((t) => !t.parentId || !dayIds.has(t.parentId))
          .sort((a, b) => {
            const ta = new Date(a.plannedStart || a.startedAt || 0).getTime();
            const tb = new Date(b.plannedStart || b.startedAt || 0).getTime();
            return ta - tb;
          });

        const renderTaskNode = (task: (typeof tasks)[number], depth: number): React.ReactNode => {
          const pad = '\u00A0'.repeat(depth * 2);
          const sp = trySpan(task);
          const hrs = calcNetHours(task, allProjWeek, dayStart, dayEnd);
          const compDate = task.completedAt ? new Date(task.completedAt) : null;
          const isOtOnDay =
            (task.hoursOt ?? 0) > 0 &&
            compDate &&
            compDate.getFullYear() === dayStart.getFullYear() &&
            compDate.getMonth() === dayStart.getMonth() &&
            compDate.getDate() === dayStart.getDate();

          const children = onDay
            .filter((item) => item.parentId === task.id)
            .sort((a, b) => {
              const ta = new Date(a.plannedStart || a.startedAt || 0).getTime();
              const tb = new Date(b.plannedStart || b.startedAt || 0).getTime();
              return ta - tb;
            });

          return (
            <React.Fragment key={task.id}>
              <div>
                {pad}
                {task.name?.trim() || '-'} · {getTaskStatusName(task.status)}
              </div>
              {sp && (
                <div style={{ color: '#2F80C4' }}>
                  {pad}
                  {fmtClock(sp.from > dayStart ? sp.from : dayStart)} – {fmtClock(sp.to < dayEnd ? sp.to : dayEnd)}
                </div>
              )}
              {hrs.net <= 0 && hrs.check > 0 ? (
                <div className="font-semibold" style={{ color: '#D68910' }}>
                  {pad}
                  {fmtH(hrs.gross)}h · Only Check
                </div>
              ) : (
                <div className="font-semibold flex flex-wrap">
                  <span style={{ color: '#2EA05A' }}>
                    {pad}
                    {fmtH(hrs.net)}h
                  </span>
                  {hrs.check > 0 && (
                    <span style={{ color: '#D68910' }}>
                      {'\u00A0\u00A0− Only Check '}
                      {fmtH(hrs.check)}h
                    </span>
                  )}
                </div>
              )}
              {isOtOnDay && (
                <div style={{ color: '#7B5EA7' }}>
                  {pad}OT {fmtH(task.hoursOt || 0)}h{task.otNote?.trim() ? ` · ${task.otNote.trim()}` : ''}
                </div>
              )}
              {children.map((ch) => renderTaskNode(ch, depth + 1))}
            </React.Fragment>
          );
        };

        dayBlocks.push(
          <div key={offset} className="pt-1">
            <div className="font-semibold flex flex-wrap">
              <span>{weekDates[offset].label}</span>
              <span style={{ color: '#2EA05A' }}>{'\u00A0\u00A0\u00A0\u00A0Net '}
                {fmtH(netSum)}h
              </span>
            </div>
            {roots.map((r) => renderTaskNode(r, 0))}
          </div>
        );
      }

      if (dayBlocks.length === 0) {
        return (
          <div className="text-[12px] space-y-0.5">
            <div className="font-semibold">{title}</div>
            <div>{onlyOffset !== undefined ? `No tasks on ${weekDates[onlyOffset]?.label || ''}` : 'No tasks this week'}</div>
          </div>
        );
      }

      return (
        <div className="text-[12px] leading-snug space-y-0.5">
          <div className="font-semibold">{title}</div>
          {dayBlocks}
        </div>
      );
    },
    [projects, weekDates, tasks, trySpan, calcNetHours]
  );

  const weekTaskProjectIds = useMemo(() => {
    const { monday, sunday } = getIsoWeekRange(selectedYear, selectedWeek);
    const monLocal = new Date(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
    const sunLocal = new Date(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate(), 23, 59, 59);
    const ids = new Set<string>();
    tasks
      .filter((t) => t.assignedToId === currentUser.id)
      .forEach((t) => {
        const sRaw = t.startedAt || t.plannedStart || t.createdAt;
        const eRaw = t.completedAt || t.plannedEnd || sRaw;
        if (!sRaw || !eRaw) return;
        const ts = new Date(sRaw);
        const te = new Date(eRaw);
        if (!isNaN(ts.getTime()) && !isNaN(te.getTime()) && te >= monLocal && ts <= sunLocal) {
          ids.add(t.projectId);
        }
      });
    return ids;
  }, [tasks, currentUser.id, selectedYear, selectedWeek]);

  const timesheetProjects = useMemo(() => {
    const tsOnly = projects.filter((p) => p.layout === 'timesheet');
    const rowProjIds = new Set(myRows.map((r) => r.projectId));
    const weekProjs = projects.filter((p) => (weekTaskProjectIds.has(p.id) || rowProjIds.has(p.id)) && p.layout !== 'timesheet');
    const combined = [...tsOnly, ...weekProjs].sort((a, b) => (a.key || '').localeCompare(b.key || '') || a.name.localeCompare(b.name));
    return combined.length > 0 ? combined : projects;
  }, [projects, weekTaskProjectIds, myRows]);

  useEffect(() => {
    if (cachedTimeSheetTypes) return;
    timesheetService
      .fetchTimeSheetTypes()
      .then((items) => {
        cachedTimeSheetTypes = items;
        setTypesItems(items);
      })
      .catch(console.error);
  }, []);

  // Resolve any raw UUID type values in myRows once typesItems finishes loading
  useEffect(() => {
    if (typesItems.length === 0) return;
    const idToName = new Map(typesItems.map((t) => [t.id, t.type]));
    setMyRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        const mapped = idToName.get(r.type);
        if (mapped && mapped !== r.type) {
          changed = true;
          return { ...r, type: mapped };
        }
        return r;
      });
      return changed ? next : prev;
    });
  }, [typesItems]);

  const cacheKey = `${currentUser.id}|${selectedYear}|${selectedWeek}|${isUserMode ? 'user' : 'me'}`;

  const loadSheets = useCallback(async (showLoader = false) => {
    const setTabLoading = useAppStore.getState().setTabLoading;
    if (showLoader) setTabLoading(true);
    try {
      let activeTypesMap = typesMap;
      if (!cachedTimeSheetTypes || cachedTimeSheetTypes.length === 0) {
        const fetchedTypes = await timesheetService.fetchTimeSheetTypes();
        if (fetchedTypes.length > 0) {
          cachedTimeSheetTypes = fetchedTypes;
          setTypesItems(fetchedTypes);
          activeTypesMap = new Map<string, string>();
          fetchedTypes.forEach((t) => {
            activeTypesMap.set(t.id, t.type);
            activeTypesMap.set(t.type, t.id);
          });
        }
      }
      const sheets = await timesheetService.fetchTimeSheets(
        selectedWeek,
        selectedYear,
        isUserMode ? undefined : currentUser.id,
        activeTypesMap
      );
      if (isUserMode) {
        timeSheetViewCache.set(cacheKey, { allWeekSheets: sheets });
        setAllWeekSheets(sheets);
        return;
      }
      setDeletedRowIds([]);

      // Saved rows
      const savedRows: UIRow[] = sheets.map((s) => ({
        id: s.id || `tmp-${Math.random()}`,
        projectId: s.projectId,
        type: activeTypesMap.get(s.kind) || s.typeName || s.kind,
        mon: s.mon != null ? String(s.mon) : '',
        tue: s.tue != null ? String(s.tue) : '',
        wed: s.wed != null ? String(s.wed) : '',
        thu: s.thu != null ? String(s.thu) : '',
        fri: s.fri != null ? String(s.fri) : '',
        sat: s.sat != null ? String(s.sat) : '',
        sun: s.sun != null ? String(s.sun) : '',
      }));

      // Merge missing overlapping week tasks + APEX virtual row with blank hours
      const existingProjSet = new Set(savedRows.map((r) => r.projectId));
      const extraRows: UIRow[] = [];
      weekTaskProjectIds.forEach((pid) => {
        if (!existingProjSet.has(pid)) {
          existingProjSet.add(pid);
          extraRows.push({
            id: `tmp-${pid}`,
            isNew: true,
            projectId: pid,
            type: defaultTypeForTeam(currentUser.team, false),
            mon: '',
            tue: '',
            wed: '',
            thu: '',
            fri: '',
            sat: '',
            sun: '',
          });
        }
      });

      const apexProj = projects.find((p) => p.layout === 'timesheet' && p.key?.toUpperCase() === 'APEX');
      if (apexProj && !existingProjSet.has(apexProj.id)) {
        extraRows.push({
          id: `tmp-${apexProj.id}`,
          isNew: true,
          projectId: apexProj.id,
          type: 'LEARNING',
          mon: '',
          tue: '',
          wed: '',
          thu: '',
          fri: '',
          sat: '',
          sun: '',
        });
      }

      const pMap = new Map(projects.map((p) => [p.id, p]));
      const merged = [...savedRows, ...extraRows].sort((a, b) => {
        const pA = pMap.get(a.projectId);
        const pB = pMap.get(b.projectId);
        return (pA?.key || '').localeCompare(pB?.key || '') || (pA?.name || '').localeCompare(pB?.name || '') || a.type.localeCompare(b.type);
      });
      if (merged.length === 0) {
        const defaultProjId = projects.find((p) => p.layout !== 'delete')?.id || '';
        merged.push({
          id: `tmp-blank-${Date.now()}`,
          isNew: true,
          projectId: defaultProjId,
          type: defaultTypeForTeam(currentUser.team, false),
          mon: '',
          tue: '',
          wed: '',
          thu: '',
          fri: '',
          sat: '',
          sun: '',
        });
      }
      timeSheetViewCache.set(cacheKey, { myRows: merged });
      setMyRows(merged);
    } catch (err) {
      console.error('Failed to load timesheets:', err);
    } finally {
      if (showLoader) setTabLoading(false);
    }
  }, [cacheKey, selectedWeek, selectedYear, isUserMode, currentUser.id, currentUser.team, typesMap, weekTaskProjectIds, projects]);

  const loadSheetsRef = useRef(loadSheets);
  loadSheetsRef.current = loadSheets;
  const isUserModeRef = useRef(isUserMode);
  isUserModeRef.current = isUserMode;

  useEffect(() => {
    const cached = timeSheetViewCache.get(cacheKey);
    if (cached) {
      if (isUserMode && cached.allWeekSheets) {
        setAllWeekSheets(cached.allWeekSheets);
        return;
      }
      if (!isUserMode && cached.myRows) {
        setMyRows(cached.myRows);
        return;
      }
    }
    loadSheetsRef.current(true);
    return () => {
      useAppStore.getState().setTabLoading(false);
    };
  }, [cacheKey, isUserMode]);

  useEffect(() => {
    if (!isUserMode && myRows.length > 0) {
      timeSheetViewCache.set(cacheKey, { myRows });
    }
  }, [cacheKey, isUserMode, myRows]);

  useEffect(() => {
    const supabase = getSupabase();
    const ch = supabase
      .channel('ts-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_TimeSheet' }, () => {
        // Only auto-reload in read-only "User" view; in "Of me" edit mode never overwrite unsaved edits
        if (isUserModeRef.current) {
          loadSheetsRef.current(false);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'APEX_TimeSheetType' }, () => {
        timesheetService
          .fetchTimeSheetTypes()
          .then((items) => {
            cachedTimeSheetTypes = items;
            setTypesItems(items);
          })
          .catch(console.error);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  const commitPeriod = () => {
    const y = Math.max(2000, parseInt(yearInput, 10) || initialWeek.year);
    const w = Math.max(1, Math.min(53, parseInt(weekInput, 10) || initialWeek.week));
    setSelectedYear(y);
    setSelectedWeek(w);
    setYearInput(String(y));
    setWeekInput(String(w));
  };

  const handleAddRow = () => {
    const defaultProjId = timesheetProjects[0]?.id || '';
    const usedPairs = new Set(myRows.map((r) => `${r.projectId}__${r.type}`));
    const freeType = typesList.find((t) => !usedPairs.has(`${defaultProjId}__${t}`)) || typesList[0];
    setMyRows((prev) => [
      ...prev,
      {
        id: `tmp-${Date.now()}`,
        isNew: true,
        projectId: defaultProjId,
        type: freeType,
        mon: '',
        tue: '',
        wed: '',
        thu: '',
        fri: '',
        sat: '',
        sun: '',
      },
    ]);
  };

  const updateRowField = (id: string, field: keyof UIRow, val: string) => {
    if (field === 'projectId') {
      const suggestedType = resolveAutoTypeForProject(val);
      setMyRows((prev) => prev.map((r) => (r.id === id ? { ...r, projectId: val, type: suggestedType } : r)));
      return;
    }
    if (field === 'type') {
      const target = myRows.find((r) => r.id === id);
      if (target && myRows.some((r) => r.id !== id && r.projectId === target.projectId && r.type === val)) {
        pushToast('Duplicate', 'This Project + Type combination already exists.', 'error');
        return;
      }
    }
    setMyRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  };

  const handleHourBlur = (id: string, dayKey: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun') => {
    setMyRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const raw = r[dayKey].trim();
        if (!raw) return r;
        const num = parseFloat(raw);
        if (isNaN(num) || num < 0) return { ...r, [dayKey]: '' };
        if (num === 0) return { ...r, [dayKey]: '0' };
        return { ...r, [dayKey]: String(roundHalfHour(Math.min(24, num))) };
      })
    );
  };

  const handleDeleteRow = (row: UIRow) => {
    if (!row.isNew && !row.id.startsWith('tmp-')) {
      setDeletedRowIds((prev) => [...prev, row.id]);
    }
    setMyRows((prev) => {
      const next = prev.filter((r) => r.id !== row.id);
      if (next.length > 0) return next;
      const defaultProjId = timesheetProjects[0]?.id || '';
      return [
        {
          id: `tmp-blank-${Date.now()}`,
          isNew: true,
          projectId: defaultProjId,
          type: defaultTypeForTeam(currentUser.team, false),
          mon: '',
          tue: '',
          wed: '',
          thu: '',
          fri: '',
          sat: '',
          sun: '',
        },
      ];
    });
  };

  const parseHourOrNull = (s: string): number | null => {
    if (!s.trim()) return null;
    const n = parseFloat(s);
    if (isNaN(n) || n < 0) return null;
    return n === 0 ? 0 : roundHalfHour(n);
  };

  const handleSave = async (): Promise<boolean> => {
    setIsSaving(true);
    try {
      for (const delId of deletedRowIds) {
        await timesheetService.deleteTimeSheet(delId);
      }
      for (const r of myRows) {
        const vals = [r.mon, r.tue, r.wed, r.thu, r.fri, r.sat, r.sun].map(parseHourOrNull);
        const hasAnyHours = vals.some((v) => v !== null);
        if (!hasAnyHours) {
          if (!r.isNew && !r.id.startsWith('tmp-')) {
            await timesheetService.deleteTimeSheet(r.id);
          }
          continue;
        }
        if (!r.projectId) {
          pushToast('Validation', 'Every row with hours must have a Project selected.', 'error');
          setIsSaving(false);
          return false;
        }
        const kindUuid = typesMap.get(r.type) || r.type;
        await timesheetService.upsertTimeSheet({
          id: r.isNew || r.id.startsWith('tmp-') ? undefined : r.id,
          userId: currentUser.id,
          projectId: r.projectId,
          kind: kindUuid,
          week: selectedWeek,
          year: selectedYear,
          mon: vals[0],
          tue: vals[1],
          wed: vals[2],
          thu: vals[3],
          fri: vals[4],
          sat: vals[5],
          sun: vals[6],
        });
      }
      pushToast('Saved', `Timesheet Week ${selectedWeek}/${selectedYear} saved.`, 'success');
      await loadSheets();
      return true;
    } catch (err) {
      console.error('Save timesheet failed:', err);
      pushToast('Error', 'Could not save timesheet.', 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTimesheet = async () => {
    const ok = await handleSave();
    if (!ok) return;
    if (currentUser.managerId) {
      await notifyService.insertNotify({
        send_to_id: currentUser.managerId,
        create_by_id: currentUser.id,
        kind: 'timesheet',
        title: 'TimeSheet Submitted',
        body: `${currentUser.name} submitted TimeSheet for Week ${selectedWeek}/${selectedYear}.`,
      });
    }

    const vu =
      users.find((u) => u.name.trim().toLowerCase() === 'vu do') ||
      users.find((u) => u.id === currentUser.managerId);
    const toEmail = resolveUserEmail(vu?.email, appSettings.email_domain);
    const monUtc = weekDates[0]?.date;
    const monday = monUtc
      ? new Date(monUtc.getUTCFullYear(), monUtc.getUTCMonth(), monUtc.getUTCDate())
      : new Date();
    const mailRows = myRows
      .filter((r) => Boolean(r.projectId))
      .map((r) => {
        const p = projects.find((x) => x.id === r.projectId);
        return {
          projectLabel: p ? (p.key ? `${p.key} - ${p.name}` : p.name) : r.projectId,
          typeName: r.type || '',
          days: [r.mon, r.tue, r.wed, r.thu, r.fri, r.sat, r.sun],
        };
      });

    const mailRes = await mailService.sendTimesheet({
      mailEnabled: appSettings.mail,
      toEmail,
      ownerName: currentUser.name || currentUser.email,
      week: selectedWeek,
      year: selectedYear,
      monday,
      rows: mailRows,
    });

    if (mailRes.sent) {
      pushToast('Sent', 'Timesheet submitted & emailed via Outlook.', 'success');
    } else if (mailRes.reason === 'disabled') {
      pushToast('Sent', 'Timesheet submitted (Mail is OFF in Setup).', 'info');
    } else if (mailRes.reason === 'no_token' || mailRes.reason === 'expired') {
      pushToast('Sent (No Mail)', 'Timesheet saved, but no Outlook mail token. Please Sign out & Sign in again.', 'info');
    } else if (mailRes.reason === 'no_recipient') {
      pushToast('Sent (No Mail)', 'Timesheet saved, but recipient email (Vu Do / Manager) is empty.', 'info');
    } else {
      pushToast('Sent (Mail Failed)', `Timesheet saved, mail error: ${mailRes.error || mailRes.reason}`, 'error');
    }
  };

  const handleExportExcel = async () => {
    if (!canExportExcel || isExporting) return;
    setIsExporting(true);
    try {
      const [{ default: XLSX }, { embedPieChartsInXlsx }] = await Promise.all([
        import('xlsx-js-style'),
        import('@/utils/excelPieChart'),
      ]);
      const round2 = (v: number) => Math.round(v * 100) / 100;
      const dayKeys: ('mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun')[] = [
        'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun',
      ];
      const projectLabelMap = new Map<string, string>();
      projects.forEach((p) => {
        projectLabelMap.set(p.id, p.key ? `${p.key} - ${p.name}` : p.name);
      });
      const userMap = new Map<string, { name: string; team: string }>();
      users.forEach((u) => {
        userMap.set(u.id, { name: u.name, team: u.team || '-' });
      });

      const usedSheetNames = new Set<string>();
      const makeSheetName = (raw: string) => {
        const cleaned = raw.replace(/[\\/?*[\]:]/g, '-').trim() || 'Project';
        let base = cleaned.slice(0, 31).trim() || 'Project';
        let candidate = base;
        let idx = 2;
        while (usedSheetNames.has(candidate.toLowerCase())) {
          const suffix = `_${idx++}`;
          candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
        }
        usedSheetNames.add(candidate.toLowerCase());
        return candidate;
      };

      const saveWorkbook = async (
        wb: any,
        defaultFileName: string,
        pieCharts: SheetPieChartSpec[] = []
      ): Promise<string | null> => {
        const rawBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const finalBytes =
          pieCharts.length > 0 ? await embedPieChartsInXlsx(rawBuf, pieCharts) : new Uint8Array(rawBuf);
        const blob = new Blob([finalBytes as unknown as BlobPart], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });

        const picker = (window as any).showSaveFilePicker;
        if (typeof picker === 'function') {
          try {
            const handle = await picker({
              suggestedName: defaultFileName,
              types: [
                {
                  description: 'Excel Workbook',
                  accept: {
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                  },
                },
              ],
            });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            return handle.name || defaultFileName;
          } catch (err: any) {
            if (err?.name === 'AbortError') return null;
            // Fallback to default browser download if picker fails
          }
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = defaultFileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        return defaultFileName;
      };

      const thinBorder = {
        top: { style: 'thin', color: { rgb: '000000' } },
        bottom: { style: 'thin', color: { rgb: '000000' } },
        left: { style: 'thin', color: { rgb: '000000' } },
        right: { style: 'thin', color: { rgb: '000000' } },
      };

      const buildCombinedSheet = (
        titleLine: string,
        metaLine: string,
        headers: string[],
        projectTables: Array<{ projectName: string; userRows: (string | number)[][]; totalRow: (string | number)[] }>,
        colWidths: { wch: number }[],
        textColMaxIdx: number
      ) => {
        const aoa: (string | number)[][] = [[titleLine], [metaLine], [], headers];
        const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
        const totalRowIndices = new Set<number>();
        const projectMergeRows = new Set<number>();

        projectTables.forEach((tbl) => {
          const firstUserRow = aoa.length;
          tbl.userRows.forEach((r, rIdx) => {
            aoa.push([rIdx === 0 ? tbl.projectName : '', ...r]);
            projectMergeRows.add(firstUserRow + rIdx);
          });
          const lastUserRow = aoa.length - 1;
          if (lastUserRow > firstUserRow) {
            merges.push({ s: { r: firstUserRow, c: 0 }, e: { r: lastUserRow, c: 0 } });
          }
          const totalRowIdx = aoa.length;
          aoa.push(tbl.totalRow);
          totalRowIndices.add(totalRowIdx);
        });

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const totalColIdx = headers.length - 1;
        const headerRowIdx = 3;

        if (ws['A1']) {
          ws['A1'].s = { font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: '000000' } } };
        }
        if (ws['A2']) {
          ws['A2'].s = { font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: '555555' } } };
        }

        for (let r = headerRowIdx; r < aoa.length; r++) {
          for (let c = 0; c <= totalColIdx; c++) {
            const addr = XLSX.utils.encode_cell({ r, c });
            if (!ws[addr]) ws[addr] = { t: 's', v: '' };
            const isHeader = r === headerRowIdx;
            const isTotalRow = totalRowIndices.has(r);
            const isTotalCol = c === totalColIdx;
            const isProjectMergeCell = c === 0 && projectMergeRows.has(r);
            const isTextCol = c <= textColMaxIdx;

            let fillRgb: string | null = null;
            if (isHeader) {
              fillRgb = '92D050';
            } else if (isTotalRow) {
              fillRgb = 'FFFF00';
            } else if (isTotalCol) {
              fillRgb = 'FFC000';
            }

            ws[addr].s = {
              font: {
                name: 'Calibri',
                sz: 11,
                bold: isHeader || isTotalRow || isProjectMergeCell,
                color: { rgb: '000000' },
              },
              border: thinBorder,
              alignment: {
                horizontal: isHeader || isProjectMergeCell ? 'center' : isTextCol ? 'left' : 'right',
                vertical: 'center',
                wrapText: isProjectMergeCell,
              },
              ...(fillRgb ? { fill: { patternType: 'solid', fgColor: { rgb: fillRgb } } } : {}),
            };
          }
        }

        ws['!merges'] = merges;
        ws['!cols'] = colWidths;
        return ws;
      };

      const wb = XLSX.utils.book_new();
      let projectCount = 0;

      if (!exportByMonth) {
        // Export by selected Week: 1 sheet, single header, continuous projects, with Type column, sorted Team -> User -> Type
        const sheets = await timesheetService.fetchTimeSheets(selectedWeek, selectedYear, undefined, typesMap);
        type DayAgg = { mon: number; tue: number; wed: number; thu: number; fri: number; sat: number; sun: number; total: number };
        const projMap = new Map<string, Map<string, DayAgg>>();

        sheets.forEach((row) => {
          const pName = projectLabelMap.get(row.projectId) || 'Unknown Project';
          const uInfo = userMap.get(row.userId);
          const uName = uInfo?.name || row.userId;
          const uTeam = uInfo?.team || '-';
          const tName = row.typeName || (row.kind ? typesMap.get(row.kind) : '') || '-';
          const uKey = `${uName}|||${uTeam}|||${tName}`;
          if (!projMap.has(pName)) projMap.set(pName, new Map());
          const uMap = projMap.get(pName)!;
          const agg = uMap.get(uKey) || { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0, total: 0 };
          dayKeys.forEach((dk) => {
            const val = Number(row[dk]) || 0;
            agg[dk] += val;
            agg.total += val;
          });
          uMap.set(uKey, agg);
        });

        const sortedProjects = Array.from(projMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        const tables: Array<{ projectName: string; userRows: (string | number)[][]; totalRow: (string | number)[] }> = [];

        sortedProjects.forEach(([pName, uMap]) => {
          const pSum: DayAgg = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0, total: 0 };
          const userRows: (string | number)[][] = [];
          Array.from(uMap.entries())
            .sort((a, b) => {
              const [nameA, teamA, typeA] = a[0].split('|||');
              const [nameB, teamB, typeB] = b[0].split('|||');
              return (teamA || '').localeCompare(teamB || '') || (nameA || '').localeCompare(nameB || '') || (typeA || '').localeCompare(typeB || '');
            })
            .forEach(([uKey, agg]) => {
              if (agg.total <= 0) return;
              const [uName, uTeam, tName] = uKey.split('|||');
              dayKeys.forEach((dk) => {
                pSum[dk] += agg[dk];
              });
              pSum.total += agg.total;
              userRows.push([
                uName || '-',
                uTeam || '-',
                tName || '-',
                ...dayKeys.map((dk) => (agg[dk] > 0 ? round2(agg[dk]) : '')),
                round2(agg.total),
              ]);
            });

          if (pSum.total <= 0) return;
          tables.push({
            projectName: pName,
            userRows,
            totalRow: ['PROJECT TOTAL', '', '', '', ...dayKeys.map((dk) => round2(pSum[dk])), round2(pSum.total)],
          });
        });

        projectCount = tables.length;
        const headers = ['Project', 'User', 'Team', 'Type', ...weekDates.map((d) => d.label), 'Total (h)'];
        const ws =
          tables.length > 0
            ? buildCombinedSheet(
                `APEX TimeSheet Summary — Week ${selectedWeek} (${selectedYear})`,
                `Period: ${weekDates[0]?.label || ''} to ${weekDates[6]?.label || ''}  |  Exported: ${new Date().toLocaleString()}`,
                headers,
                tables,
                [{ wch: 30 }, { wch: 24 }, { wch: 16 }, { wch: 14 }, ...dayKeys.map(() => ({ wch: 12 })), { wch: 12 }],
                3
              )
            : XLSX.utils.aoa_to_sheet([[`No TimeSheet data for Week ${selectedWeek} (${selectedYear})`]]);

        XLSX.utils.book_append_sheet(wb, ws, makeSheetName(`Week ${selectedWeek}`));
        const weekSlices = tables.map((t) => ({
          label: t.projectName,
          value: Number(t.totalRow[t.totalRow.length - 1]) || 0,
        }));
        const pieCharts: SheetPieChartSpec[] =
          weekSlices.length > 0
            ? [
                {
                  sheetIndex: 1,
                  anchorCol: headers.length + 1,
                  anchorRow: 3,
                  title: `Project Hours Summary — Week ${selectedWeek} (${selectedYear})`,
                  subtitle: `${weekDates[0]?.label || ''} to ${weekDates[6]?.label || ''}`,
                  slices: weekSlices,
                },
              ]
            : [];
        const defaultName = `APEX_TimeSheet_W${String(selectedWeek).padStart(2, '0')}_${selectedYear}.xlsx`;
        const saved = await saveWorkbook(wb, defaultName, pieCharts);
        if (saved) pushToast('Excel Exported', `Saved ${saved} (${projectCount} project${projectCount === 1 ? '' : 's'})`, 'success');
      } else {
        // Export by current Month (auto current month/year at export time):
        // Tab 1: Monthly Summary (Project | User | Team | Wxx.. | Total)
        // Tab 2: Weekly Detail with Type (Project | Week | User | Team | Type | Mon..Sun | Total)
        const now = new Date();
        const targetYear = now.getFullYear();
        const targetMonth = now.getMonth(); // 0..11
        const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();

        const weekPairsMap = new Map<string, { year: number; week: number }>();
        for (let day = 1; day <= daysInMonth; day++) {
          const dt = new Date(targetYear, targetMonth, day);
          const info = getIsoWeekInfo(dt);
          const key = `${info.year}-W${String(info.week).padStart(2, '0')}`;
          if (!weekPairsMap.has(key)) weekPairsMap.set(key, info);
        }
        const weekPairs = Array.from(weekPairsMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        const weekKeys = weekPairs.map(([k]) => k);
        const weekLabels = weekPairs.map(([, v]) => `W${String(v.week).padStart(2, '0')}`);

        const weekResults = await Promise.all(
          weekPairs.map(async ([wKey, info]) => {
            const rows = await timesheetService.fetchTimeSheets(info.week, info.year, undefined, typesMap);
            const { monday } = getIsoWeekRange(info.year, info.week);
            return { wKey, wLabel: `W${String(info.week).padStart(2, '0')}`, monday, rows };
          })
        );

        type MonthAgg = { byWeek: Record<string, number>; total: number };
        type WeekDetailAgg = { mon: number; tue: number; wed: number; thu: number; fri: number; sat: number; sun: number; total: number };
        const projMap = new Map<string, Map<string, MonthAgg>>();
        const projWeeklyMap = new Map<string, Map<string, WeekDetailAgg>>();

        weekResults.forEach(({ wKey, wLabel, monday, rows }) => {
          const validDayIdx = dayKeys.map((_, i) => {
            const d = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + i));
            return d.getUTCFullYear() === targetYear && d.getUTCMonth() === targetMonth;
          });

          rows.forEach((row) => {
            let weekSum = 0;
            dayKeys.forEach((dk, i) => {
              if (validDayIdx[i]) weekSum += Number(row[dk]) || 0;
            });
            if (weekSum <= 0) return;

            const pName = projectLabelMap.get(row.projectId) || 'Unknown Project';
            const uInfo = userMap.get(row.userId);
            const uName = uInfo?.name || row.userId;
            const uTeam = uInfo?.team || '-';
            const tName = row.typeName || (row.kind ? typesMap.get(row.kind) : '') || '-';

            // Monthly summary aggregation
            const uKey = `${uName}|||${uTeam}`;
            if (!projMap.has(pName)) projMap.set(pName, new Map());
            const uMap = projMap.get(pName)!;
            const agg = uMap.get(uKey) || { byWeek: {}, total: 0 };
            agg.byWeek[wKey] = (agg.byWeek[wKey] || 0) + weekSum;
            agg.total += weekSum;
            uMap.set(uKey, agg);

            // Weekly detail (with Type) aggregation
            const wdKey = `${wLabel}|||${uName}|||${uTeam}|||${tName}`;
            if (!projWeeklyMap.has(pName)) projWeeklyMap.set(pName, new Map());
            const wdMap = projWeeklyMap.get(pName)!;
            const wdAgg = wdMap.get(wdKey) || { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0, total: 0 };
            dayKeys.forEach((dk, i) => {
              if (!validDayIdx[i]) return;
              const val = Number(row[dk]) || 0;
              wdAgg[dk] += val;
              wdAgg.total += val;
            });
            wdMap.set(wdKey, wdAgg);
          });
        });

        const monthLabel = `${String(targetMonth + 1).padStart(2, '0')}/${targetYear}`;
        const sortedProjects = Array.from(projMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        const monthlyTables: Array<{ projectName: string; userRows: (string | number)[][]; totalRow: (string | number)[] }> = [];

        sortedProjects.forEach(([pName, uMap]) => {
          const pByWeek: Record<string, number> = {};
          let pTotal = 0;
          const userRows: (string | number)[][] = [];

          Array.from(uMap.entries())
            .sort((a, b) => {
              const [nameA, teamA] = a[0].split('|||');
              const [nameB, teamB] = b[0].split('|||');
              return (teamA || '').localeCompare(teamB || '') || (nameA || '').localeCompare(nameB || '');
            })
            .forEach(([uKey, agg]) => {
              if (agg.total <= 0) return;
              const [uName, uTeam] = uKey.split('|||');
              weekKeys.forEach((wk) => {
                const v = agg.byWeek[wk] || 0;
                pByWeek[wk] = (pByWeek[wk] || 0) + v;
              });
              pTotal += agg.total;
              userRows.push([
                uName || '-',
                uTeam || '-',
                ...weekKeys.map((wk) => ((agg.byWeek[wk] || 0) > 0 ? round2(agg.byWeek[wk]) : '')),
                round2(agg.total),
              ]);
            });

          if (pTotal <= 0) return;
          monthlyTables.push({
            projectName: pName,
            userRows,
            totalRow: ['PROJECT TOTAL', '', '', ...weekKeys.map((wk) => round2(pByWeek[wk] || 0)), round2(pTotal)],
          });
        });

        projectCount = monthlyTables.length;
        const monthlyHeaders = ['Project', 'User', 'Team', ...weekLabels, 'Total (h)'];
        const wsMonth =
          monthlyTables.length > 0
            ? buildCombinedSheet(
                `APEX TimeSheet Summary — Month ${monthLabel}`,
                `Exported: ${now.toLocaleString()}`,
                monthlyHeaders,
                monthlyTables,
                [{ wch: 30 }, { wch: 24 }, { wch: 16 }, ...weekKeys.map(() => ({ wch: 12 })), { wch: 12 }],
                2
              )
            : XLSX.utils.aoa_to_sheet([[`No TimeSheet data for Month ${monthLabel}`]]);
        XLSX.utils.book_append_sheet(wb, wsMonth, makeSheetName(`${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`));

        // Tab 2: Weekly Detail with Type column
        const weeklyTables: Array<{ projectName: string; userRows: (string | number)[][]; totalRow: (string | number)[] }> = [];
        Array.from(projWeeklyMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .forEach(([pName, wdMap]) => {
            const pSum: WeekDetailAgg = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0, total: 0 };
            const rowsOut: (string | number)[][] = [];
            Array.from(wdMap.entries())
              .sort((a, b) => {
                const [wA, nameA, teamA, typeA] = a[0].split('|||');
                const [wB, nameB, teamB, typeB] = b[0].split('|||');
                return (
                  (wA || '').localeCompare(wB || '') ||
                  (teamA || '').localeCompare(teamB || '') ||
                  (nameA || '').localeCompare(nameB || '') ||
                  (typeA || '').localeCompare(typeB || '')
                );
              })
              .forEach(([wdKey, agg]) => {
                if (agg.total <= 0) return;
                const [wLabel, uName, uTeam, tName] = wdKey.split('|||');
                dayKeys.forEach((dk) => {
                  pSum[dk] += agg[dk];
                });
                pSum.total += agg.total;
                rowsOut.push([
                  wLabel || '-',
                  uName || '-',
                  uTeam || '-',
                  tName || '-',
                  ...dayKeys.map((dk) => (agg[dk] > 0 ? round2(agg[dk]) : '')),
                  round2(agg.total),
                ]);
              });

            if (pSum.total <= 0) return;
            weeklyTables.push({
              projectName: pName,
              userRows: rowsOut,
              totalRow: ['PROJECT TOTAL', '', '', '', '', ...dayKeys.map((dk) => round2(pSum[dk])), round2(pSum.total)],
            });
          });

        const weeklyHeaders = ['Project', 'Week', 'User', 'Team', 'Type', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Total (h)'];
        const wsWeekly =
          weeklyTables.length > 0
            ? buildCombinedSheet(
                `APEX TimeSheet Weekly Detail — Month ${monthLabel}`,
                `Exported: ${now.toLocaleString()}`,
                weeklyHeaders,
                weeklyTables,
                [{ wch: 30 }, { wch: 9 }, { wch: 24 }, { wch: 16 }, { wch: 14 }, ...dayKeys.map(() => ({ wch: 10 })), { wch: 12 }],
                4
              )
            : XLSX.utils.aoa_to_sheet([[`No weekly detail for Month ${monthLabel}`]]);
        XLSX.utils.book_append_sheet(wb, wsWeekly, makeSheetName('Weekly Detail'));

        const monthSlices = monthlyTables.map((t) => ({
          label: t.projectName,
          value: Number(t.totalRow[t.totalRow.length - 1]) || 0,
        }));
        const monthPieCharts: SheetPieChartSpec[] =
          monthSlices.length > 0
            ? [
                {
                  sheetIndex: 1,
                  anchorCol: monthlyHeaders.length + 1,
                  anchorRow: 3,
                  title: `Project Hours Summary — Month ${monthLabel}`,
                  subtitle: `All Projects Monthly Distribution`,
                  slices: monthSlices,
                },
                {
                  sheetIndex: 2,
                  anchorCol: weeklyHeaders.length + 1,
                  anchorRow: 3,
                  title: `Project Hours Summary — Month ${monthLabel}`,
                  subtitle: `Weekly Detail Project Distribution`,
                  slices: monthSlices,
                },
              ]
            : [];

        const defaultName = `APEX_TimeSheet_${targetYear}_${String(targetMonth + 1).padStart(2, '0')}.xlsx`;
        const saved = await saveWorkbook(wb, defaultName, monthPieCharts);
        if (saved) pushToast('Excel Exported', `Saved ${saved} (${projectCount} project${projectCount === 1 ? '' : 's'}, 2 tabs)`, 'success');
      }
    } catch (err) {
      console.error('Export TimeSheet Excel failed:', err);
      pushToast('Export Failed', 'Could not export timesheet to Excel.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const dayTotals = useMemo(() => {
    const keys: (keyof UIRow)[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    return keys.map((k) => myRows.reduce((acc, r) => acc + (parseFloat(String(r[k])) || 0), 0));
  }, [myRows]);

  const grandTotal = dayTotals.reduce((a, b) => a + b, 0);

  // User mode grouped by Team -> User (including all non-deleted users)
  const userModeTeams = useMemo(() => {
    const sheetsByUser = new Map<string, TimeSheetRow[]>();
    allWeekSheets.forEach((s) => {
      const arr = sheetsByUser.get(s.userId) || [];
      arr.push(s);
      sheetsByUser.set(s.userId, arr);
    });

    const teamMap = new Map<string, { user: (typeof users)[number]; rows: TimeSheetRow[] }[]>();
    [...users]
      .filter((u) => u.layout !== 'delete')
      .sort((a, b) => (a.team || '').localeCompare(b.team || '') || a.name.localeCompare(b.name))
      .forEach((u) => {
        const teamName = (u.team || 'OTHER').toUpperCase();
        const arr = teamMap.get(teamName) || [];
        arr.push({ user: u, rows: sheetsByUser.get(u.id) || [] });
        teamMap.set(teamName, arr);
      });

    return Array.from(teamMap.entries());
  }, [allWeekSheets, users]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-[#3A3A3A] select-none text-[#1F1F1F] dark:text-gray-100">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-[#F3F3F3] dark:bg-[#2A2A2A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[13px]">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => loadSheets(true)}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} />
          </button>

          {canViewAllUsers && (
            <ApexSegmentedToggle
              leftLabel="Of me"
              rightLabel="User"
              isRightActive={isUserMode}
              onChange={setIsUserMode}
            />
          )}

          <ApexTextBox
            value={yearInput}
            onChange={setYearInput}
            hint="Year"
            align="center"
            onBlur={commitPeriod}
            onKeyDown={(e) => e.key === 'Enter' && commitPeriod()}
            className="w-[80px]"
          />

          <ApexTextBox
            value={weekInput}
            onChange={setWeekInput}
            hint="Week"
            align="center"
            onBlur={commitPeriod}
            onKeyDown={(e) => e.key === 'Enter' && commitPeriod()}
            className="w-[70px]"
          />

          <span className="text-xs text-gray-500">
            {weekDates[0]?.label.split(' ')[1]} - {weekDates[6]?.label.split(' ')[1]}/{selectedYear}
          </span>
        </div>

        <div className="flex items-center space-x-2">
          {canExportExcel && (
            <div className="flex items-center space-x-2 pr-2 border-r border-[#D4D4D4] dark:border-[#4E4E4E]">
              <label
                className="flex items-center space-x-1.5 text-xs text-gray-700 dark:text-gray-200 cursor-pointer"
                title="Check to export current month automatically; uncheck to export selected week"
              >
                <input
                  type="checkbox"
                  checked={exportByMonth}
                  onChange={(e) => setExportByMonth(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-gray-400 text-black cursor-pointer"
                />
                <span>By Month</span>
              </label>
              <button
                onClick={handleExportExcel}
                disabled={isExporting}
                className="px-3 h-[30px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-[4px] text-xs font-medium flex items-center space-x-1.5 transition-colors disabled:opacity-40"
                title={exportByMonth ? 'Export current month TimeSheet (Project => User => Time)' : 'Export selected week TimeSheet (Project => User => Time)'}
              >
                <FileSpreadsheet size={14} />
                <span>Export Excel</span>
                {isExporting && <ApexButtonSpinner size={14} />}
              </button>
            </div>
          )}

          {!isUserMode && (
            <>
              <button
                onClick={handleAddRow}
                className="px-3 h-[30px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-xs font-medium flex items-center space-x-1 hover:bg-gray-100 dark:hover:bg-[#3A3A3A]"
              >
                <Plus size={14} />
                <span>Add Row</span>
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-3 h-[30px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] text-xs font-medium flex items-center space-x-1.5 hover:bg-gray-100 dark:hover:bg-[#3A3A3A] disabled:opacity-40"
              >
                <Save size={14} />
                <span>Save</span>
                {isSaving && <ApexButtonSpinner size={14} />}
              </button>
              <button
                onClick={handleSendTimesheet}
                disabled={isSaving}
                className="px-4 h-[30px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] rounded-[4px] text-xs font-medium flex items-center space-x-1.5 transition-colors disabled:opacity-40"
              >
                <Send size={13} />
                <span>Send</span>
                {isSaving && <ApexButtonSpinner size={14} />}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Table Content */}
      <div className="flex-1 overflow-auto p-4">
        {!isUserMode ? (
          <table className="w-full text-left border-collapse text-xs border border-gray-200 dark:border-[#4E4E4E]">
            <thead>
              <tr className="bg-[#F7F7F7] dark:bg-[#242424] border-b border-gray-200 dark:border-[#4E4E4E] text-[11px] text-gray-600 dark:text-gray-300">
                <th className="py-2 px-3 w-[260px]">Project</th>
                <th className="py-2 px-3 w-[140px]">Type</th>
                {weekDates.map((d) => (
                  <th key={d.label} className="py-2 px-2 text-center w-[74px]">{d.label}</th>
                ))}
                <th className="py-2 px-2 w-[40px]" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {myRows.map((r) => (
                <tr key={r.id}>
                  <td className="p-2">
                    <ApexSelect
                      value={r.projectId}
                      searchable
                      itemVariant="card"
                      onChange={(val) => updateRowField(r.id, 'projectId', val)}
                      options={timesheetProjects.map((p) => ({
                        value: p.id,
                        label: p.key ? `${p.key} - ${p.name}` : p.name,
                      }))}
                      renderOption={(opt) => {
                        const p = timesheetProjects.find((x) => x.id === opt.value);
                        return (
                          <div className="flex items-center space-x-2 min-w-0">
                            <ApexAvatar
                              src={p?.image}
                              name={p?.name}
                              initials={p?.badge || p?.key?.slice(0, 2)}
                              color={p?.color || '#16A34A'}
                              size={30}
                            />
                            <span className="truncate">{opt.label}</span>
                          </div>
                        );
                      }}
                    />
                  </td>
                  <td className="p-2">
                    {(() => {
                      const isTypeLocked = !canEditAllTsTypes && !isApexSheetProject(r.projectId);
                      const rowTypeOptions = typesList.includes(r.type)
                        ? typesList.map((t) => ({ value: t, label: t }))
                        : [{ value: r.type, label: r.type }, ...typesList.map((t) => ({ value: t, label: t }))];
                      return (
                        <ApexSelect
                          value={r.type}
                          disabled={isTypeLocked}
                          searchable
                          onChange={(val) => updateRowField(r.id, 'type', val)}
                          options={rowTypeOptions}
                        />
                      );
                    })()}
                  </td>
                  {(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((dayKey, dayIdx) => (
                    <td key={dayKey} className="p-1.5">
                      <ApexHoverTooltip
                        enabled={Boolean(r.projectId)}
                        maxWidth={420}
                        maxHeight={340}
                        className="block w-full"
                        content={renderProjectTip(r.projectId, currentUser.id, dayIdx)}
                      >
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="24"
                          value={r[dayKey]}
                          onChange={(e) => updateRowField(r.id, dayKey, e.target.value)}
                          onBlur={() => handleHourBlur(r.id, dayKey)}
                          className="w-full h-[30px] text-center border border-gray-300 dark:border-[#6A6A6A] dark:bg-[#2A2A2A] rounded text-xs"
                        />
                      </ApexHoverTooltip>
                    </td>
                  ))}
                  <td className="p-2 text-center">
                    <button onClick={() => handleDeleteRow(r)} className="p-1 text-red-500 hover:bg-red-50 rounded">
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="bg-[#FAFAFA] dark:bg-[#2A2A2A] font-bold">
                <td className="py-2.5 px-3 text-right">Total</td>
                <td className="py-2.5 px-3 text-blue-600 dark:text-blue-400">
                  WeekTotal : {grandTotal.toFixed(1)}
                </td>
                {dayTotals.map((t, idx) => (
                  <td key={idx} className="py-2.5 px-2 text-center">{t.toFixed(1)}</td>
                ))}
                <td />
              </tr>
            </tbody>
          </table>
        ) : (
          <div className="space-y-4">
            {userModeTeams.map(([teamName, members]) => (
              <div key={teamName} className="border border-[#E5E5E5] dark:border-[#4E4E4E] rounded-[4px] overflow-hidden">
                <div className="px-3 py-1.5 bg-transparent border-b border-[#E5E5E5] dark:border-[#4E4E4E] font-semibold text-[16px]">
                  {teamName} [ {members.length} ]
                </div>
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3] font-semibold h-[30px] bg-white dark:bg-[#2A2A2A]">
                      <th className="py-1.5 px-3 w-[190px]">User</th>
                      <th className="py-1.5 px-3">Project</th>
                      <th className="py-1.5 px-3 w-[120px]">Type</th>
                      {weekDates.map((d) => (
                        <th key={d.label} className="py-1.5 px-2 text-center w-[64px]">{d.label}</th>
                      ))}
                      <th className="py-1.5 px-3 text-center w-[70px]">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#4E4E4E] bg-white dark:bg-[#2A2A2A]">
                    {members.map(({ user, rows }) => {
                      if (rows.length === 0) {
                        return (
                          <tr key={user.id} className="h-[40px] text-[#9A9A9A]">
                            <td className="py-1.5 px-3">
                              <div className="flex items-center space-x-2">
                                <div className="relative shrink-0">
                                  <ApexAvatar src={user.avatar} name={user.name} initials={user.initials} color={user.color} size={30} />
                                  <span className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-white ${user.isOnline ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                                </div>
                                <span className="font-medium text-[#1F1F1F] dark:text-[#F3F3F3] truncate">{user.name}</span>
                              </div>
                            </td>
                            <td colSpan={9} className="py-1.5 px-3 italic">No entries</td>
                          </tr>
                        );
                      }
                      const sumDays = [0, 0, 0, 0, 0, 0, 0];
                      rows.forEach((r) => {
                        sumDays[0] += r.mon || 0;
                        sumDays[1] += r.tue || 0;
                        sumDays[2] += r.wed || 0;
                        sumDays[3] += r.thu || 0;
                        sumDays[4] += r.fri || 0;
                        sumDays[5] += r.sat || 0;
                        sumDays[6] += r.sun || 0;
                      });
                      const uTotal = sumDays.reduce((a, b) => a + b, 0);
                      return (
                        <React.Fragment key={user.id}>
                          {rows.map((r, i) => {
                            const p = projects.find((x) => x.id === r.projectId);
                            const rowTotal =
                              (r.mon || 0) + (r.tue || 0) + (r.wed || 0) + (r.thu || 0) + (r.fri || 0) + (r.sat || 0) + (r.sun || 0);
                            return (
                              <tr key={r.id || i} className="h-[40px]">
                                <td className="py-1.5 px-3">
                                  {i === 0 ? (
                                    <div className="flex items-center space-x-2">
                                      <div className="relative shrink-0">
                                        <ApexAvatar src={user.avatar} name={user.name} initials={user.initials} color={user.color} size={30} />
                                        <span className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-white ${user.isOnline ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                                      </div>
                                      <span className="font-medium truncate">{user.name}</span>
                                    </div>
                                  ) : (
                                    ''
                                  )}
                                </td>
                                <td className="py-1.5 px-3">
                                  <ApexHoverTooltip
                                    enabled={Boolean(r.projectId)}
                                    maxWidth={520}
                                    maxHeight={420}
                                    className="block w-full"
                                    content={renderProjectTip(r.projectId, user.id)}
                                  >
                                    <span>{p ? (p.key ? `${p.key} - ${p.name}` : p.name) : r.projectId}</span>
                                  </ApexHoverTooltip>
                                </td>
                                <td className="py-1.5 px-3">{r.typeName || typesMap.get(r.kind) || r.kind}</td>
                                <td className="py-1.5 px-2 text-center">{r.mon ?? '-'}</td>
                                <td className="py-1.5 px-2 text-center">{r.tue ?? '-'}</td>
                                <td className="py-1.5 px-2 text-center">{r.wed ?? '-'}</td>
                                <td className="py-1.5 px-2 text-center">{r.thu ?? '-'}</td>
                                <td className="py-1.5 px-2 text-center">{r.fri ?? '-'}</td>
                                <td className="py-1.5 px-2 text-center">{r.sat ?? '-'}</td>
                                <td className="py-1.5 px-2 text-center">{r.sun ?? '-'}</td>
                                <td className="py-1.5 px-3 text-center font-semibold">{rowTotal.toFixed(1)}</td>
                              </tr>
                            );
                          })}
                          <tr className="bg-[#FAFAFA] dark:bg-[#2A2A2A] font-bold">
                            <td colSpan={3} className="py-1 px-3 text-right">WeekTotal :</td>
                            {sumDays.map((d, idx) => (
                              <td key={idx} className="py-1 px-2 text-center">{d.toFixed(1)}</td>
                            ))}
                            <td className="py-1 px-3 text-center text-blue-600">{uTotal.toFixed(1)}</td>
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
