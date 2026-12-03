import { create } from 'zustand';
import { supabase } from '@/services/supabase';
import { APEXUser, APEXRole } from '@/types/database';

interface AuthState {
  currentUser: APEXUser | null;
  allUsers: APEXUser[];
  roles: APEXRole[];
  currentRole: APEXRole | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  loadUsers: () => Promise<void>;
  switchUser: (userId: string) => void;
  setCurrentUser: (user: APEXUser | null) => void;
}

const CURRENT_USER_KEY = 'apex_current_user_id';

function generateInitials(name?: string | null, fullName?: string | null): string {
  const source = fullName?.trim() || name?.trim() || '';
  if (!source) return '??';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].substring(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function normalizeUser(raw: any): APEXUser {
  const initials = generateInitials(raw.name, raw.full_name);
  return {
    id: raw.id,
    name: raw.name || '',
    full_name: raw.full_name || raw.name || '',
    email: raw.email || null,
    initials,
    avatar: raw.image || null,
    image: raw.image || null,
    role: raw.user_role || raw.role || 'Member',
    user_role: raw.user_role || raw.role || 'Member',
    team: raw.team || null,
    color: raw.color || null,
    location: raw.location || null,
    position: raw.position || null,
    manager_id: raw.manager_id || null,
    level: typeof raw.level === 'number' ? raw.level : 1,
    layout: raw.layout || null,
    is_active: raw.is_active !== false,
    created_at: raw.created_at || null,
    update_at: raw.update_at || null
  };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  allUsers: [],
  roles: [],
  currentRole: null,
  isLoading: false,
  error: null,

  loadUsers: async () => {
    set({ isLoading: true, error: null });
    try {
      // 1. Fetch Users
      const { data: usersData, error: usersError } = await supabase
        .from('APEX_User')
        .select('*')
        .order('name', { ascending: true });

      if (usersError) {
        throw new Error(usersError.message);
      }

      const users: APEXUser[] = (usersData || []).map(normalizeUser);

      // 2. Fetch Roles (optional/graceful fallback)
      let roles: APEXRole[] = [];
      try {
        const { data: rolesData } = await supabase
          .from('APEX_Role')
          .select('*')
          .order('name', { ascending: true });
        if (rolesData) {
          roles = rolesData as APEXRole[];
        }
      } catch {
        // Role table might not exist or be accessible, keep empty
      }

      // 3. Resolve Current User from localStorage or default to first
      let resolvedUser: APEXUser | null = null;
      const savedUserId = typeof window !== 'undefined' ? localStorage.getItem(CURRENT_USER_KEY) : null;
      if (savedUserId) {
        resolvedUser = users.find((u) => u.id === savedUserId) || null;
      }
      if (!resolvedUser && users.length > 0) {
        resolvedUser = users[0];
      }

      const resolvedRole = resolvedUser
        ? roles.find(
            (r) =>
              r.name.toLowerCase() === (resolvedUser?.role || '').toLowerCase() ||
              r.code.toLowerCase() === (resolvedUser?.role || '').toLowerCase()
          ) || null
        : null;

      if (resolvedUser && typeof window !== 'undefined') {
        localStorage.setItem(CURRENT_USER_KEY, resolvedUser.id);
      }

      set({
        allUsers: users,
        roles,
        currentUser: resolvedUser,
        currentRole: resolvedRole,
        isLoading: false,
        error: null
      });
    } catch (err: any) {
      console.error('Failed to load users:', err);
      set({
        isLoading: false,
        error: err?.message || 'Failed to load users'
      });
    }
  },

  switchUser: (userId: string) => {
    const { allUsers, roles } = get();
    const user = allUsers.find((u) => u.id === userId) || null;
    if (user) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(CURRENT_USER_KEY, user.id);
      }
      const role =
        roles.find(
          (r) =>
            r.name.toLowerCase() === (user.role || '').toLowerCase() ||
            r.code.toLowerCase() === (user.role || '').toLowerCase()
        ) || null;

      set({
        currentUser: user,
        currentRole: role
      });
    }
  },

  setCurrentUser: (user: APEXUser | null) => {
    const { roles } = get();
    if (user && typeof window !== 'undefined') {
      localStorage.setItem(CURRENT_USER_KEY, user.id);
    }
    const role = user
      ? roles.find(
          (r) =>
            r.name.toLowerCase() === (user.role || '').toLowerCase() ||
            r.code.toLowerCase() === (user.role || '').toLowerCase()
        ) || null
      : null;

    set({
      currentUser: user,
      currentRole: role
    });
  }
}));
