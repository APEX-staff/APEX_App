import { getSupabase } from './supabase';
import { User } from '@/types';

export interface SupabaseUserRow {
  id: string;
  name: string;
  email: string;
  team?: string;
  team_id?: string | null;
  position?: string;
  user_role?: string;
  image?: string;
  color?: string;
  location?: string;
  full_name?: string;
  manager_id?: string;
  level?: string;
  layout?: string;
  create_by_id?: string;
  update_by_id?: string;
  created_at: string;
}

const WHITE_PALETTE = [
  '#16A34A', '#2563EB', '#7C3AED', '#DC2626', '#059669',
  '#D97706', '#0284C7', '#4338CA', '#9333EA', '#BE123C',
  '#0F766E', '#1E3A8A', '#854D0E', '#047857', '#6D28D9',
];

function deterministicColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return WHITE_PALETTE[Math.abs(hash) % WHITE_PALETTE.length];
}

export const userService = {
  async fetchUsers(includeDeleted = false): Promise<User[]> {
    const supabase = getSupabase();
    let q = supabase
      .from('APEX_User')
      .select('id, created_at, update_at, name, team, team_id, color, email, user_role, location, image, full_name, position, manager_id, level, layout')
      .order('name', { ascending: true });

    if (!includeDeleted) {
      q = q.or('layout.is.null,layout.neq.delete');
    }

    const { data, error } = await q;
    if (error) {
      console.error('Error fetching users:', error);
      throw error;
    }

    const { data: projectUsers } = await supabase
      .from('APEX_Project_User')
      .select('user_id, project_id');

    const projectMap = new Map<string, string[]>();
    (projectUsers || []).forEach((pu: { user_id: string; project_id: string }) => {
      const list = projectMap.get(pu.user_id) || [];
      if (!list.includes(pu.project_id)) list.push(pu.project_id);
      projectMap.set(pu.user_id, list);
    });

    return (data || []).map((row: SupabaseUserRow) => {
      const pIds = projectMap.get(row.id) || [];
      const parts = (row.name || '').trim().split(/\s+/);
      const initials =
        parts.length > 1
          ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
          : (row.name || 'AP').slice(0, 2).toUpperCase();

      return {
        id: row.id,
        name: row.name || 'Unknown',
        email: row.email || '',
        role: row.user_role || 'User',
        team: row.team || '-',
        teamId: row.team_id || undefined,
        position: row.position || '-',
        initials,
        avatar: row.image || undefined,
        color: row.color || deterministicColor(row.id),
        location: row.location || '',
        fullName: row.full_name || row.name || '',
        managerId: row.manager_id || undefined,
        level: row.level || undefined,
        layout: row.layout || undefined,
        projectCount: pIds.length,
        projectIds: pIds,
        createdAt: row.created_at ? row.created_at.split('T')[0] : '-',
        isOnline: false,
      };
    });
  },

  async updateUser(
    userId: string,
    updates: Partial<SupabaseUserRow>,
    projectIds?: string[]
  ): Promise<void> {
    const supabase = getSupabase();
    const cleanPayload: Record<string, any> = {
      update_at: new Date().toISOString(),
    };
    Object.entries(updates).forEach(([k, v]) => {
      if (v !== undefined) cleanPayload[k] = v;
    });
    if (updates.name) {
      cleanPayload.full_name = updates.name;
    }

    const { error } = await supabase
      .from('APEX_User')
      .update(cleanPayload)
      .eq('id', userId);

    if (error) {
      console.error('Error updating user:', error);
      throw error;
    }

    if (projectIds) {
      const { error: delErr } = await supabase.from('APEX_Project_User').delete().eq('user_id', userId);
      if (delErr) {
        console.error('Error clearing APEX_Project_User:', delErr);
        throw delErr;
      }
      const uniqueIds = Array.from(new Set(projectIds));
      if (uniqueIds.length > 0) {
        const { error: insErr } = await supabase
          .from('APEX_Project_User')
          .insert(uniqueIds.map((pId) => ({ id: crypto.randomUUID(), user_id: userId, project_id: pId })));
        if (insErr) {
          console.error('Error inserting APEX_Project_User:', insErr);
          throw insErr;
        }
      }
    }
  },

  async createUser(userData: Partial<SupabaseUserRow>, projectIds?: string[]): Promise<string> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_User')
      .insert([
        {
          ...userData,
          full_name: userData.full_name || userData.name,
          created_at: new Date().toISOString(),
        },
      ])
      .select('id')
      .single();

    if (error) {
      console.error('Error creating user:', error);
      throw error;
    }

    if (projectIds && projectIds.length > 0) {
      const uniqueIds = Array.from(new Set(projectIds));
      await supabase
        .from('APEX_Project_User')
        .insert(uniqueIds.map((pId) => ({ id: crypto.randomUUID(), user_id: data.id, project_id: pId })));
    }

    return data.id;
  },

  async purgeUser(userId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Project_User').delete().eq('user_id', userId);
    await supabase.from('APEX_User_Role').delete().eq('user_id', userId);
    const { error } = await supabase.from('APEX_User').delete().eq('id', userId);
    if (error) throw error;
  },
};
