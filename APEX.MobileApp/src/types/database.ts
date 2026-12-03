/**
 * APEX Database Types & Schema Definitions
 * Supporting Supabase Realtime and Stores for APEX Electron / Web
 */

export interface APEXUser {
  id: string;
  name: string;
  full_name?: string | null;
  email?: string | null;
  initials?: string;
  avatar?: string | null;
  image?: string | null;
  role?: string;
  user_role?: string | null;
  team?: string | null;
  color?: string | null;
  location?: string | null;
  position?: string | null;
  manager_id?: string | null;
  level?: number;
  layout?: string | null;
  is_active?: boolean;
  created_at?: string | null;
  update_at?: string | null;
}

export interface APEXProject {
  id: string;
  name: string;
  key: string;
  code?: string | null;
  number?: string | null;
  status?: string | number;
  description?: string | null;
  color?: string | null;
  image?: string | null;
  revit_version?: string | null;
  layout?: string | null;
  create_by?: string | null;
  update_by?: string | null;
  create_by_id?: string | null;
  update_by_id?: string | null;
  created_at?: string | null;
  update_at?: string | null;
}

export interface APEXTask {
  id: string;
  name: string;
  detail?: string | null;
  status: number;
  project_id?: string | null;
  project_name?: string | null;
  project_key?: string | null;
  parent_id?: string | null;
  root_id?: string | null;
  assigned_to_id?: string | null;
  assigned_to_name?: string | null;
  assigned_by_id?: string | null;
  assigned_by_name?: string | null;
  create_by_id?: string | null;
  update_by_id?: string | null;
  planned_start?: string | null;
  planned_end?: string | null;
  started_at?: string | null;
  checked_at?: string | null;
  completed_at?: string | null;
  seen_at?: string | null;
  hours_planned?: number | null;
  hours_complete?: number | null;
  hours_report?: number | null;
  hours_ot?: number | null;
  ot_note?: string | null;
  borrow_info?: string | null;
  progress?: number | null;
  review_comment?: string | null;
  is_deleted?: boolean;
  check_only?: boolean;
  folder?: string | null;
  area?: number | null;
  layout?: string | null;
  created_at?: string | null;
  update_at?: string | null;
}

export type NotificationKind =
  | 'Task'
  | 'TimeSheet'
  | 'Leave'
  | 'Message'
  | 'Other'
  | 'task'
  | 'timesheet'
  | 'leave'
  | 'message'
  | 'other'
  | (string & {})
  | undefined;
export type NotificationTabFilter =
  | 'All'
  | 'Task'
  | 'TimeSheet'
  | 'Leave'
  | 'Message'
  | 'Other'
  | 'all'
  | 'task'
  | 'timesheet'
  | 'leave'
  | 'message'
  | 'other';

export interface APEXNotify {
  id: string;
  created_at: string;
  update_at?: string | null;
  send_to_id: string;
  create_by_id?: string | null;
  kind?: string | null;
  title?: string | null;
  body?: string | null;
  is_read: boolean;
  task_id?: string | null;
  room_id?: string | null;
  line_id?: string | null;
  borrow_id?: string | null;
}

export interface APEXMessageLine {
  id: string;
  room_id: string;
  user_id?: string | null;
  user_name?: string | null;
  text?: string | null;
  body?: string | null;
  image?: string | null;
  kind?: string | null;
  is_pinned?: boolean;
  reply_to_id?: string | null;
  created_at: string;
  edited_at?: string | null;
}

export interface APEXLeave {
  id: string;
  user_id: string;
  approver_id?: string | null;
  cc_id?: string | null;
  kind?: string | null;
  status?: string | null;
  reason?: string | null;
  reply?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface APEXTimeSheet {
  id: string;
  user_id: string;
  project_id: string;
  year: number;
  week: number;
  mon?: number | null;
  tue?: number | null;
  wed?: number | null;
  thu?: number | null;
  fri?: number | null;
  sat?: number | null;
  sun?: number | null;
  kind?: string | null;
}

export interface APEXStatusColor {
  id: string;
  category: string;
  code: string;
  name: string;
  color: string;
  order_num: number;
}

export interface APEXRole {
  id: string;
  code: string;
  name: string;
  sort_order: number;
  rank: number;
  see_all: boolean;
  see_tasks: boolean;
  interact: boolean;
  can_assign: boolean;
  can_write: boolean;
  can_delete: boolean;
  can_setup: boolean;
  see_deleted: boolean;
  can_purge: boolean;
  can_manage_admins: boolean;
  can_approve: boolean;
  can_cc: boolean;
  show_approved: boolean;
  show_quota: boolean;
  project_add: boolean;
  project_edit: boolean;
  project_delete: boolean;
  user_add: boolean;
  user_edit: boolean;
  user_delete: boolean;
}

export interface TaskFilterOptions {
  status?: number | 'all';
  projectId?: string | 'all';
  search?: string;
  assignedToMe?: boolean;
  assignedByMe?: boolean;
}
