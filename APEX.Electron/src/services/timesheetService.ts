import { getSupabase } from './supabase';

export interface TimeSheetTypeOption {
  id: string;
  type: string;
  teams: string[];
  showInTask: boolean;
}

export interface TimeSheetRow {
  id?: string;
  userId: string;
  userName?: string;
  userTeam?: string;
  projectId: string;
  projectName?: string;
  kind: string; // APEX_TimeSheetType.id UUID
  typeName?: string;
  week: number;
  year: number;
  mon: number | null;
  tue: number | null;
  wed: number | null;
  thu: number | null;
  fri: number | null;
  sat: number | null;
  sun: number | null;
}

export const isLeaveTimeSheetType = (typeName?: string): boolean =>
  /leave|holiday/i.test((typeName || '').trim());

export const sortTimeSheetTypes = (items: TimeSheetTypeOption[]): TimeSheetTypeOption[] =>
  [...items].sort((a, b) => {
    const aLeave = isLeaveTimeSheetType(a.type) ? 1 : 0;
    const bLeave = isLeaveTimeSheetType(b.type) ? 1 : 0;
    if (aLeave !== bLeave) return aLeave - bLeave;
    return a.type.localeCompare(b.type, undefined, { sensitivity: 'base' });
  });

export const timesheetService = {
  async fetchTimeSheetTypes(): Promise<TimeSheetTypeOption[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_TimeSheetType')
      .select('id, type, teams, show_in_task')
      .order('type', { ascending: true });

    if (error || !data) return [];
    return sortTimeSheetTypes(
      data.map((d: any) => ({
        id: d.id,
        type: d.type,
        teams: Array.isArray(d.teams) ? d.teams.filter(Boolean) : [],
        showInTask: d.show_in_task !== undefined && d.show_in_task !== null ? Boolean(d.show_in_task) : !isLeaveTimeSheetType(d.type),
      }))
    );
  },

  async fetchTimeSheets(
    week?: number,
    year?: number,
    userId?: string,
    typesMap?: Map<string, string>
  ): Promise<TimeSheetRow[]> {
    const supabase = getSupabase();
    let query = supabase
      .from('APEX_TimeSheet')
      .select('id, user_id, project_id, year, week, mon, tue, wed, thu, fri, sat, sun, kind');

    if (week !== undefined) query = query.eq('week', week);
    if (year !== undefined) query = query.eq('year', year);
    if (userId) query = query.eq('user_id', userId);

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching timesheets:', error);
      throw error;
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      projectId: row.project_id,
      kind: row.kind || '',
      typeName: (typesMap && row.kind ? typesMap.get(row.kind) : undefined) || row.kind || 'LEARNING',
      week: row.week,
      year: row.year,
      mon: row.mon !== null && row.mon !== undefined ? Number(row.mon) : null,
      tue: row.tue !== null && row.tue !== undefined ? Number(row.tue) : null,
      wed: row.wed !== null && row.wed !== undefined ? Number(row.wed) : null,
      thu: row.thu !== null && row.thu !== undefined ? Number(row.thu) : null,
      fri: row.fri !== null && row.fri !== undefined ? Number(row.fri) : null,
      sat: row.sat !== null && row.sat !== undefined ? Number(row.sat) : null,
      sun: row.sun !== null && row.sun !== undefined ? Number(row.sun) : null,
    }));
  },

  async upsertTimeSheet(entry: TimeSheetRow): Promise<void> {
    const supabase = getSupabase();
    const payload: Record<string, any> = {
      id: entry.id || crypto.randomUUID(),
      user_id: entry.userId,
      project_id: entry.projectId,
      kind: entry.kind,
      week: entry.week,
      year: entry.year,
      mon: entry.mon,
      tue: entry.tue,
      wed: entry.wed,
      thu: entry.thu,
      fri: entry.fri,
      sat: entry.sat,
      sun: entry.sun,
    };

    const { error } = await supabase
      .from('APEX_TimeSheet')
      .upsert([payload], { onConflict: 'id' });

    if (error) {
      console.error('Error upserting timesheet:', error);
      throw error;
    }
  },

  async deleteTimeSheet(id: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase.from('APEX_TimeSheet').delete().eq('id', id);
    if (error) {
      console.error('Error deleting timesheet:', error);
    }
  },
};
