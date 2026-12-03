import { getSupabase } from './supabase';
import { Project } from '@/types';

export interface SupabaseProjectRow {
  id: string;
  name: string;
  key: string;
  color?: string;
  revit_version?: string;
  description?: string;
  number?: string;
  image?: string;
  layout?: string;
  create_by_id?: string;
  update_by_id?: string;
  created_at?: string;
  update_at?: string;
}

export const projectService = {
  async fetchProjects(includeDeleted = false): Promise<Project[]> {
    const supabase = getSupabase();
    let q = supabase.from('APEX_Project').select('*').order('name', { ascending: true });

    if (!includeDeleted) {
      q = q.or('layout.is.null,layout.neq.delete');
    }

    const { data, error } = await q;
    if (error) {
      console.error('Error fetching projects:', error);
      throw error;
    }

    const { data: members } = await supabase
      .from('APEX_Project_User')
      .select('project_id, user_id');

    const memberMap = new Map<string, string[]>();
    (members || []).forEach((m: { project_id: string; user_id: string }) => {
      const list = memberMap.get(m.project_id) || [];
      if (!list.includes(m.user_id)) list.push(m.user_id);
      memberMap.set(m.project_id, list);
    });

    return (data || []).map((row: SupabaseProjectRow) => {
      const userIds = memberMap.get(row.id) || [];
      const revit = (row.revit_version || '').trim();
      return {
        id: row.id,
        name: row.name,
        key: row.key || row.name.slice(0, 4).toUpperCase(),
        code: row.number || '',
        number: row.number || '',
        color: row.color || '#3B82F6',
        badge: (row.key || row.name).slice(0, 2).toUpperCase(),
        revitVersion: revit || '-',
        description: row.description || '',
        image: row.image || undefined,
        layout: row.layout || undefined,
        year: revit || '-',
        createdAt: row.created_at ? row.created_at.split('T')[0] : '-',
        memberCount: userIds.length,
        taskCount: 0,
        memberIds: userIds,
      };
    });
  },

  async createProject(projectData: Partial<SupabaseProjectRow>, memberIds?: string[]): Promise<string> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Project')
      .insert([
        {
          ...projectData,
          created_at: new Date().toISOString(),
        },
      ])
      .select('id')
      .single();

    if (error) {
      console.error('Error creating project:', error);
      throw error;
    }

    if (memberIds && memberIds.length > 0) {
      const uniqueIds = Array.from(new Set(memberIds));
      await supabase
        .from('APEX_Project_User')
        .insert(uniqueIds.map((uId) => ({ id: crypto.randomUUID(), project_id: data.id, user_id: uId })));
    }

    return data.id;
  },

  async updateProject(
    projectId: string,
    updates: Partial<SupabaseProjectRow>,
    memberIds?: string[]
  ): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Project')
      .update({
        ...updates,
        update_at: new Date().toISOString(),
      })
      .eq('id', projectId);

    if (error) {
      console.error('Error updating project:', error);
      throw error;
    }

    if (memberIds) {
      await supabase.from('APEX_Project_User').delete().eq('project_id', projectId);
      const uniqueIds = Array.from(new Set(memberIds));
      if (uniqueIds.length > 0) {
        await supabase
          .from('APEX_Project_User')
          .insert(uniqueIds.map((uId) => ({ id: crypto.randomUUID(), project_id: projectId, user_id: uId })));
      }
    }
  },

  async purgeProject(projectId: string): Promise<void> {
    const supabase = getSupabase();
    await supabase.from('APEX_Project_User').delete().eq('project_id', projectId);
    const { error } = await supabase.from('APEX_Project').delete().eq('id', projectId);
    if (error) throw error;
  },
};
