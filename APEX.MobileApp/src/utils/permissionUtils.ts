export interface RoleGrant {
  id: string;
  code: string;
  name: string;
  sort_order: number;
  rank: number;
  see_all: boolean;
  see_tasks: boolean;
  interact: boolean;
  can_assign: boolean;
  can_be_borrowed?: boolean;
  can_approve_borrow?: boolean;
  can_write: boolean;
  can_delete: boolean;
  can_edit_task_20m?: boolean;
  can_setup: boolean;
  see_deleted: boolean;
  can_purge: boolean;
  can_manage_admins: boolean;
  can_approve: boolean;
  can_cc: boolean;
  show_approved: boolean;
  show_quota: boolean;
  leave_view_all?: boolean;
  project_add: boolean;
  project_edit: boolean;
  project_delete: boolean;
  project_archive?: boolean;
  project_map?: boolean;
  timesheet_edit_type?: boolean;
  timesheet_view_all?: boolean;
  timesheet_export?: boolean;
  notify_task_edit?: boolean;
  can_view_points?: boolean;
  user_add: boolean;
  user_edit: boolean;
  user_delete: boolean;
}

export type PermissionFlag = keyof Omit<RoleGrant, 'id' | 'code' | 'name' | 'sort_order' | 'rank'>;

function normRole(s: string | undefined): string {
  return (s || '').replace(/[_\s-]+/g, '').toLowerCase();
}

export function isAdminAppRole(
  userId: string,
  userRoleString: string | undefined,
  roles: RoleGrant[],
  userRoles: { user_id: string; role_id: string }[]
): boolean {
  if (normRole(userRoleString) === 'adminapp') return true;
  const grants = getUserGrants(userId, userRoleString, roles, userRoles);
  return grants.some((g) => normRole(g.code) === 'adminapp' || normRole(g.name) === 'adminapp');
}

export function getUserGrants(
  userId: string,
  userRoleString: string | undefined,
  roles: RoleGrant[],
  userRoles: { user_id: string; role_id: string }[]
): RoleGrant[] {
  const assignedIds = new Set(
    userRoles.filter((ur) => ur.user_id === userId).map((ur) => ur.role_id)
  );
  const targetNorm = normRole(userRoleString);
  return roles.filter(
    (r) =>
      assignedIds.has(r.id) ||
      (targetNorm && (normRole(r.code) === targetNorm || normRole(r.name) === targetNorm))
  );
}

export function hasPermission(
  userId: string,
  userRoleString: string | undefined,
  roles: RoleGrant[],
  userRoles: { user_id: string; role_id: string }[],
  flag: PermissionFlag
): boolean {
  const grants = getUserGrants(userId, userRoleString, roles, userRoles);
  if (grants.length > 0) {
    return grants.some((g) => Boolean(g[flag]));
  }

  // Fallback only when APEX_Role isn't populated
  const roleNorm = normRole(userRoleString);
  if (roleNorm === 'adminapp') {
    return flag !== 'see_tasks' && flag !== 'can_be_borrowed';
  }
  if (roleNorm === 'admin') {
    return (
      flag !== 'can_manage_admins' &&
      flag !== 'can_purge' &&
      flag !== 'see_tasks' &&
      flag !== 'can_be_borrowed' &&
      flag !== 'leave_view_all' &&
      flag !== 'timesheet_export' &&
      flag !== 'notify_task_edit'
    );
  }
  if (roleNorm === 'lead' || roleNorm === 'leader') {
    return (
      flag === 'can_assign' ||
      flag === 'can_cc' ||
      flag === 'interact' ||
      flag === 'can_be_borrowed' ||
      flag === 'can_approve_borrow'
    );
  }
  return flag === 'interact' || flag === 'can_be_borrowed';
}

export function isEngineerTeam(team?: string | null): boolean {
  return Boolean(team && team.toLowerCase().includes('engineer'));
}

export function isPtReoTeam(team?: string | null): boolean {
  return Boolean(team && /pt\s*&\s*reo/i.test(team));
}

export function isModelingTeam(team?: string | null): boolean {
  return Boolean(team && /model/i.test(team));
}

export function canExportTimeSheetExcel(userName?: string | null, isAdminApp = false): boolean {
  return Boolean(isAdminApp || (userName && /vu\s*do/i.test(userName)));
}
