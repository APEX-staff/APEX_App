import { getSupabase } from './supabase';
import { RoleGrant } from '@/utils/permissionUtils';

export interface SetupTeam {
  id?: string;
  name: string;
  nasPath?: string;
  taskTypes: string[];
}

export interface StatusColorSetting {
  category: 'task' | 'user';
  code: string;
  status: string;
  hex: string;
  order_num: number;
}

export interface AppSettingsMap {
  mail: boolean;
  nas: boolean;
  edit_timesheet_type: boolean;
  nas_path: string;
  email_domain: string;
  leave_approver_rank: number;
  leave_cc_rank: number;
}

export const setupService = {
  async fetchAppSettings(): Promise<AppSettingsMap> {
    const supabase = getSupabase();
    const { data } = await supabase.from('APEX_App_Setting').select('key, value');

    const settings: AppSettingsMap = {
      mail: false,
      nas: false,
      edit_timesheet_type: false,
      nas_path: '',
      email_domain: '@apexscengineering.com',
      leave_approver_rank: 4,
      leave_cc_rank: 3,
    };

    (data || []).forEach((row: { key: string; value: string }) => {
      const k = (row.key || '').toLowerCase();
      const v = row.value ?? '';
      if (k === 'mail') settings.mail = v.toLowerCase() === 'true' || v === '1';
      else if (k === 'nas') settings.nas = v.toLowerCase() === 'true' || v === '1';
      else if (k === 'edit_timesheet_type') settings.edit_timesheet_type = v.toLowerCase() === 'true' || v === '1';
      else if (k === 'nas_path') settings.nas_path = v.trim();
      else if (k === 'email_domain' && v.trim()) {
        settings.email_domain = v.trim().startsWith('@') ? v.trim() : `@${v.trim()}`;
      } else if (k === 'leave_approver_rank') settings.leave_approver_rank = parseInt(v, 10) || 4;
      else if (k === 'leave_cc_rank') settings.leave_cc_rank = parseInt(v, 10) || 3;
    });

    return settings;
  },

  async saveAppSetting(key: string, value: string): Promise<void> {
    const supabase = getSupabase();
    let finalVal = value;
    if (key === 'email_domain') {
      const trimmed = value.trim();
      finalVal = trimmed ? (trimmed.startsWith('@') ? trimmed : `@${trimmed}`) : '@apexscengineering.com';
    }
    await supabase.from('APEX_App_Setting').upsert([{ key, value: finalVal }], { onConflict: 'key' });
  },

  async fetchTeams(): Promise<SetupTeam[]> {
    const supabase = getSupabase();
    const [{ data: teamsData }, { data: typesData }] = await Promise.all([
      supabase.from('APEX_Team').select('id, name, nas_path').order('name', { ascending: true }),
      supabase.from('APEX_Task_Type').select('id, name, team, team_id, sort').order('sort', { ascending: true }),
    ]);

    if (!teamsData) return [];

    const typesByTeamId = new Map<string, string[]>();
    (typesData || []).forEach((t: any) => {
      const key = t.team_id || '';
      if (!key) return;
      const list = typesByTeamId.get(key) || [];
      if (t.name) list.push(t.name);
      typesByTeamId.set(key, list);
    });

    return teamsData.map((t: any) => ({
      id: t.id,
      name: t.name,
      nasPath: t.nas_path || '',
      taskTypes: typesByTeamId.get(t.id) || [],
    }));
  },

  async fetchTaskTypesByTeam(teamNameOrId?: string): Promise<string[]> {
    const supabase = getSupabase();
    let q = supabase.from('APEX_Task_Type').select('id, name, team, team_id, sort').order('sort', { ascending: true });
    if (teamNameOrId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teamNameOrId);
      q = isUuid ? q.eq('team_id', teamNameOrId) : q.ilike('team', teamNameOrId);
    }
    const { data } = await q;
    const list = (data || []).map((t: any) => t.name).filter(Boolean);
    if (list.length > 0) return list;
    const upper = (teamNameOrId || '').toUpperCase();
    if (upper === 'ENGINEER') {
      return ['_PT EXTENSION CHECK', '_CONCEPT', '_COORDINATION', '_VARIATION', '_TENDER - MTO'];
    }
    return ['YYMMDD', '_FULL SET', 'MODEL', 'DRAWING', 'CHECK', 'MTO'];
  },

  async upsertTeam(team: SetupTeam): Promise<string> {
    const supabase = getSupabase();
    const teamId = team.id || crypto.randomUUID();

    // APEX_Team columns are strictly (id, name, nas_path)
    const { error } = await supabase.from('APEX_Team').upsert(
      [
        {
          id: teamId,
          name: team.name.trim(),
          nas_path: team.nasPath || '',
        },
      ],
      { onConflict: 'id' }
    );
    if (error) throw error;

    // Sync APEX_Task_Type rows for this team_id
    await supabase.from('APEX_Task_Type').delete().eq('team_id', teamId);
    if (team.taskTypes.length > 0) {
      await supabase.from('APEX_Task_Type').insert(
        team.taskTypes.map((name, idx) => ({
          id: crypto.randomUUID(),
          name,
          team: team.name.trim(),
          team_id: teamId,
          sort: idx + 1,
        }))
      );
    }

    return teamId;
  },

  async deleteTeam(teamId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Task_Type').delete().eq('team_id', teamId);
    await supabase.from('APEX_User').update({ team: '-', team_id: null }).eq('team_id', teamId);
    await supabase.from('APEX_Team').delete().eq('id', teamId);
  },

  async fetchRoles(): Promise<RoleGrant[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Role')
      .select('*')
      .order('rank', { ascending: false })
      .order('name', { ascending: true });

    if (error || !data) return [];
    return data.map((r: any) => ({
      id: r.id,
      code: r.code || '',
      name: r.name || '',
      sort_order: r.sort_order ?? 0,
      rank: r.rank ?? 0,
      see_all: Boolean(r.see_all),
      see_tasks: Boolean(r.see_tasks),
      interact: Boolean(r.interact),
      can_assign: Boolean(r.can_assign),
      can_be_borrowed: r.can_be_borrowed !== undefined && r.can_be_borrowed !== null ? Boolean(r.can_be_borrowed) : true,
      can_approve_borrow: Boolean(r.can_approve_borrow),
      can_write: Boolean(r.can_write),
      can_delete: Boolean(r.can_delete),
      can_edit_task_20m: Boolean(r.can_edit_task_20m),
      can_setup: Boolean(r.can_setup),
      see_deleted: Boolean(r.see_deleted),
      can_purge: Boolean(r.can_purge),
      can_manage_admins: Boolean(r.can_manage_admins),
      can_approve: Boolean(r.can_approve),
      can_cc: Boolean(r.can_cc),
      show_approved: Boolean(r.show_approved),
      show_quota: Boolean(r.show_quota),
      leave_view_all: Boolean(r.leave_view_all),
      project_add: Boolean(r.project_add),
      project_edit: Boolean(r.project_edit),
      project_delete: Boolean(r.project_delete),
      project_archive: Boolean(r.project_archive),
      project_map: Boolean(r.project_map),
      timesheet_edit_type: Boolean(r.timesheet_edit_type),
      timesheet_view_all: Boolean(r.timesheet_view_all),
      timesheet_export: Boolean(r.timesheet_export),
      notify_task_edit: Boolean(r.notify_task_edit),
      can_view_points: Boolean(r.can_view_points),
      user_add: Boolean(r.user_add),
      user_edit: Boolean(r.user_edit),
      user_delete: Boolean(r.user_delete),
    }));
  },

  async upsertRole(role: Partial<RoleGrant>): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Role').upsert([role], { onConflict: 'id' });
  },

  async deleteRole(id: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_User_Role').delete().eq('role_id', id);
    await supabase.from('APEX_Role').delete().eq('id', id);
  },

  async fetchUserRoles(): Promise<{ user_id: string; role_id: string }[]> {
    const supabase = getSupabase();
    const { data } = await supabase.from('APEX_User_Role').select('user_id, role_id');
    return data || [];
  },

  async replaceUserRoles(userId: string, roleIds: string[]): Promise<void> {
    const supabase = getSupabase();
    const { error: delErr } = await supabase.from('APEX_User_Role').delete().eq('user_id', userId);
    if (delErr) {
      console.error('Error clearing APEX_User_Role:', delErr);
      throw delErr;
    }
    const unique = Array.from(new Set(roleIds));
    if (unique.length > 0) {
      const { error: insErr } = await supabase
        .from('APEX_User_Role')
        .insert(unique.map((role_id) => ({ user_id: userId, role_id })));
      if (insErr) {
        console.error('Error inserting APEX_User_Role:', insErr);
        throw insErr;
      }
    }
  },

  async addUserToRole(userId: string, roleId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_User_Role')
      .upsert([{ user_id: userId, role_id: roleId }], { onConflict: 'user_id,role_id' });
    if (error) {
      // Fallback if composite unique constraint is not named in PostgREST conflict target
      const { error: insErr } = await supabase
        .from('APEX_User_Role')
        .insert([{ user_id: userId, role_id: roleId }]);
      if (insErr && !String(insErr.code || '').includes('23505')) {
        console.error('Error adding user to role:', insErr);
        throw insErr;
      }
    }
  },

  async removeUserFromRole(userId: string, roleId: string): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_User_Role')
      .delete()
      .eq('user_id', userId)
      .eq('role_id', roleId);
    if (error) {
      console.error('Error removing user from role:', error);
      throw error;
    }
  },

  async addTimeSheetType(type: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
      .from('APEX_TimeSheetType')
      .insert([{ id: crypto.randomUUID(), type: type.trim().toUpperCase() }]);
  },

  async deleteTimeSheetType(type: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_TimeSheetType').delete().eq('type', type);
  },

  async fetchStatusColors(): Promise<StatusColorSetting[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Status_Color')
      .select('id, category, code, name, color, order_num')
      .order('order_num', { ascending: true });

    if (error || !data) return [];
    return data.map((c: any) => ({
      category: (c.category || 'task') as 'task' | 'user',
      code: String(c.code ?? ''),
      status: c.name || '',
      hex: c.color || '#6B7280',
      order_num: c.order_num ?? 0,
    }));
  },

  async saveStatusColors(colors: StatusColorSetting[]): Promise<void> {
    const supabase = getSupabase();
    const rows = colors.map((c) => ({
      category: c.category,
      code: c.code,
      name: c.status,
      color: c.hex,
      order_num: c.order_num,
    }));

    const { error } = await supabase
      .from('APEX_Status_Color')
      .upsert(rows, { onConflict: 'category,code' });

    if (error) {
      console.error('Error saving status colors:', error);
      throw error;
    }
  },
};
