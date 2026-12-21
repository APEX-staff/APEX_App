import { getSupabase } from './supabase';
import { Project, ProjectOption, ProjectOptionType, ProjectStatus, TaskItem } from '@/types';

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
  status?: string;
  create_by_id?: string;
  update_by_id?: string;
  created_at?: string;
  update_at?: string;
}

export interface SupabaseProjectOptionRow {
  id: string;
  project_id: string;
  option_type: ProjectOptionType;
  status?: string;
  budget_hours?: number;
  remaining_hours?: number;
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

    // Fetch child APEX_Project_Option rows (safe fallback if migration not yet applied)
    const optionMap = new Map<string, ProjectOption[]>();
    try {
      const { data: optRows, error: optErr } = await supabase
        .from('APEX_Project_Option')
        .select('*');
      if (!optErr && optRows) {
        (optRows as SupabaseProjectOptionRow[]).forEach((o) => {
          const list = optionMap.get(o.project_id) || [];
          list.push({
            id: o.id,
            projectId: o.project_id,
            optionType: o.option_type === 'variation' ? 'variation' : 'new_design',
            status: (o.status || '').toLowerCase() === 'deactivate' ? 'deactivate' : 'active',
            budgetHours: Number(o.budget_hours ?? 0),
            remainingHours: Number(o.remaining_hours ?? 0),
            createdAt: o.created_at,
            updatedAt: o.update_at,
          });
          optionMap.set(o.project_id, list);
        });
      }
    } catch {
      // ignore if table does not exist yet
    }

    return (data || []).map((row: SupabaseProjectRow) => {
      const userIds = memberMap.get(row.id) || [];
      const revit = (row.revit_version || '').trim();
      const rawStatus = (row.status || '').toLowerCase();
      const status: ProjectStatus =
        rawStatus === 'deactivate'
          ? 'deactivate'
          : rawStatus === 'archive'
          ? 'archive'
          : 'active';
      const opts = (optionMap.get(row.id) || []).sort((a, b) =>
        a.optionType === b.optionType ? 0 : a.optionType === 'new_design' ? -1 : 1
      );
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
        status,
        options: opts,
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

    // Automatically create the 2 child options (New Design & Variation)
    try {
      const nowIso = new Date().toISOString();
      await supabase.from('APEX_Project_Option').upsert(
        [
          {
            project_id: data.id,
            option_type: 'new_design',
            status: 'active',
            budget_hours: 0,
            remaining_hours: 0,
            created_at: nowIso,
            update_at: nowIso,
          },
          {
            project_id: data.id,
            option_type: 'variation',
            status: 'active',
            budget_hours: 0,
            remaining_hours: 0,
            created_at: nowIso,
            update_at: nowIso,
          },
        ],
        { onConflict: 'project_id,option_type' }
      );
    } catch {
      // ignore if migration not yet applied
    }

    return data.id;
  },

  async ensureProjectOptions(projectId: string): Promise<ProjectOption[]> {
    const supabase = getSupabase();
    const nowIso = new Date().toISOString();
    await supabase.from('APEX_Project_Option').upsert(
      [
        {
          project_id: projectId,
          option_type: 'new_design',
          status: 'active',
          budget_hours: 0,
          remaining_hours: 0,
          created_at: nowIso,
          update_at: nowIso,
        },
        {
          project_id: projectId,
          option_type: 'variation',
          status: 'active',
          budget_hours: 0,
          remaining_hours: 0,
          created_at: nowIso,
          update_at: nowIso,
        },
      ],
      { onConflict: 'project_id,option_type', ignoreDuplicates: true }
    );
    const { data } = await supabase
      .from('APEX_Project_Option')
      .select('*')
      .eq('project_id', projectId);
    return ((data || []) as SupabaseProjectOptionRow[])
      .map((o) => ({
        id: o.id,
        projectId: o.project_id,
        optionType: (o.option_type === 'variation' ? 'variation' : 'new_design') as ProjectOptionType,
        status: ((o.status || '').toLowerCase() === 'deactivate' ? 'deactivate' : 'active') as 'active' | 'deactivate',
        budgetHours: Number(o.budget_hours ?? 0),
        remainingHours: Number(o.remaining_hours ?? 0),
        createdAt: o.created_at,
        updatedAt: o.update_at,
      }))
      .sort((a, b) => (a.optionType === b.optionType ? 0 : a.optionType === 'new_design' ? -1 : 1));
  },

  async updateProjectOption(
    optionId: string,
    updates: { status?: 'active' | 'deactivate'; budget_hours?: number; remaining_hours?: number }
  ): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Project_Option')
      .update({ ...updates, update_at: new Date().toISOString() })
      .eq('id', optionId);
    if (error) {
      console.error('Error updating APEX_Project_Option:', error);
      throw error;
    }
  },

  async recalcOptionBudget(option: ProjectOption, allTasks: TaskItem[]): Promise<{ budgetHours: number; remainingHours: number }> {
    // Only direct top-level tasks of this option (!parentId && !isDeleted) using hoursPlanned
    const directSum = allTasks
      .filter((t) => !t.isDeleted && !t.parentId && t.optionId === option.id)
      .reduce((acc, t) => acc + (Number(t.hoursPlanned) || 0), 0);
    const roundedSum = Math.round(directSum * 100) / 100;

    if (option.optionType === 'new_design') {
      const remaining = Math.round((option.budgetHours - roundedSum) * 100) / 100;
      await this.updateProjectOption(option.id, { remaining_hours: remaining }).catch(() => {});
      return { budgetHours: option.budgetHours, remainingHours: remaining };
    } else {
      // Variation: budget accumulates from direct top-level tasks' planned hours
      await this.updateProjectOption(option.id, { budget_hours: roundedSum, remaining_hours: 0 }).catch(() => {});
      return { budgetHours: roundedSum, remainingHours: 0 };
    }
  },

  async setProjectStatus(projectId: string, status: ProjectStatus): Promise<void> {
    const supabase = getSupabase();
    const { error } = await supabase
      .from('APEX_Project')
      .update({ status, update_at: new Date().toISOString() })
      .eq('id', projectId);
    if (error) {
      console.error('Error updating project status:', error);
      throw error;
    }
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
