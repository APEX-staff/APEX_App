import { getSupabase } from './supabase';

export type QaMissLevel = 'none' | 'minor' | 'major';

export interface TaskPointRecord {
  taskId: string;
  userId?: string;
  team?: string;
  planHours: number;
  actualHours: number;
  timelineDeltaPct: number;
  timelinePoint: number;
  otApproved: boolean;
  otPoint: number;
  qaLevel: QaMissLevel;
  qaPoint: number;
  totalPoint: number;
  isScored: boolean;
  scoredById?: string;
  scoredAt?: string;
  updatedAt?: string;
}

export const isModelingTeam = (team?: string | null): boolean =>
  /model+ing/i.test((team || '').trim());

/**
 * Auto timeline point calculation:
 * - Faster than plan by >= 20%  => +2
 * - Slower than plan by >= 20%  => -2
 * - Otherwise                   =>  0
 */
export function computeTimelinePoint(
  planHours?: number | null,
  actualHours?: number | null
): { deltaPct: number; point: number } {
  const plan = Number(planHours || 0);
  const actual = Number(actualHours || 0);
  if (plan <= 0 || actual <= 0) return { deltaPct: 0, point: 0 };
  const deltaPct = Math.round(((plan - actual) / plan) * 10000) / 100;
  if (deltaPct >= 20) return { deltaPct, point: 2 };
  if (deltaPct <= -20) return { deltaPct, point: -2 };
  return { deltaPct, point: 0 };
}

export function qaLevelToPoint(level: QaMissLevel): number {
  if (level === 'major') return -2;
  if (level === 'minor') return -1;
  return 0;
}

const mapRow = (r: any): TaskPointRecord => ({
  taskId: r.task_id,
  userId: r.user_id || undefined,
  team: r.team || undefined,
  planHours: Number(r.plan_hours || 0),
  actualHours: Number(r.actual_hours || 0),
  timelineDeltaPct: Number(r.timeline_delta_pct || 0),
  timelinePoint: Number(r.timeline_point || 0),
  otApproved: Boolean(r.ot_approved),
  otPoint: Number(r.ot_point || 0),
  qaLevel: (r.qa_level === 'minor' || r.qa_level === 'major' ? r.qa_level : 'none') as QaMissLevel,
  qaPoint: Number(r.qa_point || 0),
  totalPoint: Number(r.total_point || 0),
  isScored: Boolean(r.is_scored),
  scoredById: r.scored_by_id || undefined,
  scoredAt: r.scored_at || undefined,
  updatedAt: r.updated_at || undefined,
});

export const taskPointService = {
  async fetchAllPoints(): Promise<TaskPointRecord[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task_Point')
      .select('*')
      .order('scored_at', { ascending: false, nullsFirst: false });
    if (error || !data) return [];
    return data.map(mapRow);
  },

  async fetchPoint(taskId: string): Promise<TaskPointRecord | null> {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task_Point')
      .select('*')
      .eq('task_id', taskId)
      .maybeSingle();
    if (error || !data) return null;
    return mapRow(data);
  },

  async savePoint(input: {
    taskId: string;
    userId?: string;
    team?: string;
    planHours: number;
    actualHours: number;
    otApproved: boolean;
    qaLevel: QaMissLevel;
    scoredById: string;
  }): Promise<TaskPointRecord> {
    const { deltaPct, point: timelinePoint } = computeTimelinePoint(input.planHours, input.actualHours);
    const otPoint = input.otApproved ? 3 : 0;
    const qaPoint = qaLevelToPoint(input.qaLevel);
    const totalPoint = timelinePoint + otPoint + qaPoint;
    const now = new Date().toISOString();

    const payload = {
      task_id: input.taskId,
      user_id: input.userId || null,
      team: input.team || null,
      plan_hours: Number(input.planHours || 0),
      actual_hours: Number(input.actualHours || 0),
      timeline_delta_pct: deltaPct,
      timeline_point: timelinePoint,
      ot_approved: input.otApproved,
      ot_point: otPoint,
      qa_level: input.qaLevel,
      qa_point: qaPoint,
      total_point: totalPoint,
      is_scored: true,
      scored_by_id: input.scoredById,
      scored_at: now,
      updated_at: now,
    };

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('APEX_Task_Point')
      .upsert([payload], { onConflict: 'task_id' })
      .select('*')
      .single();
    if (error) throw error;
    return mapRow(data);
  },
};
