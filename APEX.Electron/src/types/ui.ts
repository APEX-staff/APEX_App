export type NavTab =
  | 'Dashboard'
  | 'Task'
  | 'Plan'
  | 'User'
  | 'Message'
  | 'Project'
  | 'Meeting'
  | 'RD'
  | 'Points'
  | 'Notify'
  | 'Leave'
  | 'Setup'
  | 'TimeSheet'
  // Lowercase aliases for backward compatibility
  | 'dashboard'
  | 'tasks'
  | 'mindmap'
  | 'messages'
  | 'meeting'
  | 'rd'
  | 'points'
  | 'timesheet'
  | 'leave'
  | 'notifications'
  | 'settings';

export type ViewMode = 'table' | 'grid' | 'mindmap';

export type TaskStatus = 0 | 1 | 2 | 3 | 4 | 5 | number;

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  team?: string;
  teamId?: string;
  department?: string;
  position?: string;
  isOnline?: boolean;
  avatar?: string;
  initials?: string;
  color?: string;
  location?: string;
  fullName?: string;
  managerId?: string;
  level?: string;
  layout?: string;
  createdAt?: string;
  projectCount?: number;
  projectIds?: string[];
}

export type ProjectStatus = 'active' | 'deactivate' | 'archive';
export type ProjectOptionType = 'new_design' | 'variation';

export interface ProjectOption {
  id: string;
  projectId: string;
  optionType: ProjectOptionType;
  status: 'active' | 'deactivate';
  budgetHours: number;
  remainingHours: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Project {
  id: string;
  name: string;
  key: string;
  code?: string;
  number?: string;
  color: string;
  badge?: string;
  description?: string;
  year?: string;
  revitVersion?: string;
  image?: string;
  layout?: string;
  status?: ProjectStatus;
  options?: ProjectOption[];
  createdAt?: string;
  memberCount?: number;
  memberIds?: string[];
  taskCount?: number;
}

export interface TaskItem {
  id: string;
  name: string;
  detail?: string;
  projectId: string;
  projectName: string;
  projectKey: string;
  parentId?: string | null;
  assignedToId?: string;
  assignedToName: string;
  assignedToAvatar?: string;
  assignedToInitials?: string;
  assignedToColor?: string;
  assignedById?: string;
  assignedByName?: string;
  assignedByAvatar?: string;
  createById?: string;
  status: TaskStatus;
  statusName?: string;
  checkOnly?: boolean;
  area?: number;
  folder?: string;
  zoneBuilding?: string;
  level?: string;
  eta?: string;
  optionId?: string | null;
  timesheetTypeId?: string | null;
  rdRequestId?: string | null;
  reviewComment?: string;
  borrowInfo?: string;
  layout?: string;
  holdHoursTotal?: number;
  isSharedWithMe?: boolean;
  shareReadOnly?: boolean;
  hoursPlanned?: number;
  hoursComplete?: number;
  hoursReport?: number;
  hoursOt?: number;
  otNote?: string;
  plannedStart?: string;
  plannedEnd?: string;
  startedAt?: string;
  checkedAt?: string;
  completedAt?: string;
  seenAt?: string;
  createdAt?: string;
  deadlineText?: string;
  progress: number;
  performance?: number;
  fileCount?: number;
  chatCount?: number;
  hasLike?: boolean;
  isHeld?: boolean;
  depth?: number;
  rootId?: string;
  isDeleted?: boolean;
  children?: TaskItem[];
}

export interface NotificationItem {
  id: string;
  createdAt: string;
  updateAt?: string;
  fromName?: string;
  kind?: string;
  title: string;
  body: string;
  isRead: boolean;
  taskId?: string;
  roomId?: string;
  lineId?: string;
  borrowId?: string;
  sendToId?: string;
  createById?: string;
}
