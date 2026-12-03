import { create } from 'zustand';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, onEndpointChange } from '@/services/supabase';
import { APEXTask, TaskFilterOptions } from '@/types/database';
import { useAuthStore } from './authStore';

interface TaskState {
  tasks: APEXTask[];
  selectedTask: APEXTask | null;
  activeFilter: TaskFilterOptions;
  isLoading: boolean;
  error: string | null;
  isRealtimeSubscribed: boolean;

  // Actions
  fetchTasks: () => Promise<void>;
  setSelectedTask: (task: APEXTask | null) => void;
  setActiveFilter: (filter: Partial<TaskFilterOptions>) => void;
  resetFilters: () => void;
  createTask: (task: Partial<APEXTask>) => Promise<APEXTask | null>;
  updateTask: (taskId: string, updates: Partial<APEXTask>) => Promise<boolean>;
  updateTaskStatus: (taskId: string, status: number) => Promise<boolean>;
  deleteTask: (taskId: string, softDelete?: boolean) => Promise<boolean>;

  // Realtime management
  subscribeToRealtime: () => void;
  unsubscribeRealtime: () => void;
  
  // Computed helper
  getFilteredTasks: () => APEXTask[];
}

const DEFAULT_FILTER: TaskFilterOptions = {
  status: 'all',
  projectId: 'all',
  search: '',
  assignedToMe: false,
  assignedByMe: false
};

let realtimeChannel: RealtimeChannel | null = null;

export const useTaskStore = create<TaskState>((set, get) => {
  // Listen to Supabase endpoint switch to re-subscribe Realtime
  onEndpointChange(() => {
    if (get().isRealtimeSubscribed) {
      get().unsubscribeRealtime();
      get().subscribeToRealtime();
      get().fetchTasks();
    }
  });

  return {
    tasks: [],
    selectedTask: null,
    activeFilter: { ...DEFAULT_FILTER },
    isLoading: false,
    error: null,
    isRealtimeSubscribed: false,

    fetchTasks: async () => {
      set({ isLoading: true, error: null });
      try {
        const { data, error } = await supabase
          .from('APEX_Task')
          .select('*')
          .order('planned_start', { ascending: false, nullsFirst: false });

        if (error) {
          throw new Error(error.message);
        }

        const tasks: APEXTask[] = (data || []).map((t: any) => ({
          ...t,
          is_deleted: t.is_deleted === true || t.status === -1
        }));

        set({ tasks, isLoading: false, error: null });

        // Ensure Realtime is subscribed
        if (!get().isRealtimeSubscribed) {
          get().subscribeToRealtime();
        }
      } catch (err: any) {
        console.error('Failed to fetch tasks:', err);
        set({
          isLoading: false,
          error: err?.message || 'Failed to fetch tasks'
        });
      }
    },

    setSelectedTask: (task) => {
      set({ selectedTask: task });
    },

    setActiveFilter: (filterUpdates) => {
      set((state) => ({
        activeFilter: {
          ...state.activeFilter,
          ...filterUpdates
        }
      }));
    },

    resetFilters: () => {
      set({ activeFilter: { ...DEFAULT_FILTER } });
    },

    createTask: async (taskData) => {
      try {
        const currentUser = useAuthStore.getState().currentUser;
        const now = new Date().toISOString();

        const payload = {
          ...taskData,
          create_by_id: currentUser?.id || taskData.create_by_id,
          created_at: now,
          update_at: now
        };

        const { data, error } = await supabase
          .from('APEX_Task')
          .insert([payload])
          .select()
          .single();

        if (error) {
          throw new Error(error.message);
        }

        const newTask = data as APEXTask;

        // Local state update in case realtime event hasn't fired yet
        set((state) => {
          const exists = state.tasks.some((t) => t.id === newTask.id);
          return {
            tasks: exists ? state.tasks : [newTask, ...state.tasks]
          };
        });

        return newTask;
      } catch (err: any) {
        console.error('Failed to create task:', err);
        set({ error: err?.message || 'Failed to create task' });
        return null;
      }
    },

    updateTask: async (taskId, updates) => {
      const now = new Date().toISOString();
      const currentUser = useAuthStore.getState().currentUser;

      // Optimistic local update
      set((state) => {
        const updatedTasks = state.tasks.map((t) =>
          t.id === taskId ? { ...t, ...updates, update_at: now } : t
        );
        const updatedSelected =
          state.selectedTask?.id === taskId
            ? { ...state.selectedTask, ...updates, update_at: now }
            : state.selectedTask;

        return { tasks: updatedTasks, selectedTask: updatedSelected };
      });

      try {
        const payload = {
          ...updates,
          update_by_id: currentUser?.id,
          update_at: now
        };

        const { error } = await supabase
          .from('APEX_Task')
          .update(payload)
          .eq('id', taskId);

        if (error) {
          throw new Error(error.message);
        }

        return true;
      } catch (err: any) {
        console.error('Failed to update task:', err);
        // Rollback on failure by refetching
        get().fetchTasks();
        return false;
      }
    },

    updateTaskStatus: async (taskId, status) => {
      const now = new Date().toISOString();
      const updates: Partial<APEXTask> = {
        status,
        update_at: now
      };

      if (status === 1) {
        // Started / In progress
        updates.started_at = now;
      } else if (status === 2) {
        // Checking / In Review
        updates.checked_at = now;
      } else if (status === 3) {
        // Completed
        updates.completed_at = now;
        updates.progress = 100;
      }

      return get().updateTask(taskId, updates);
    },

    deleteTask: async (taskId, softDelete = true) => {
      // Optimistic remove
      set((state) => ({
        tasks: state.tasks.filter((t) => t.id !== taskId),
        selectedTask: state.selectedTask?.id === taskId ? null : state.selectedTask
      }));

      try {
        if (softDelete) {
          const { error } = await supabase
            .from('APEX_Task')
            .update({ is_deleted: true, update_at: new Date().toISOString() })
            .eq('id', taskId);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await supabase
            .from('APEX_Task')
            .delete()
            .eq('id', taskId);
          if (error) throw new Error(error.message);
        }
        return true;
      } catch (err: any) {
        console.error('Failed to delete task:', err);
        get().fetchTasks();
        return false;
      }
    },

    subscribeToRealtime: () => {
      if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }

      realtimeChannel = supabase
        .channel('apex-tasks-channel')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'APEX_Task' },
          (payload) => {
            const { eventType, new: newRecord, old: oldRecord } = payload;

            set((state) => {
              let updatedTasks = [...state.tasks];
              let updatedSelected = state.selectedTask;

              if (eventType === 'INSERT') {
                const newTask = newRecord as APEXTask;
                const idx = updatedTasks.findIndex((t) => t.id === newTask.id);
                if (idx === -1) {
                  updatedTasks = [newTask, ...updatedTasks];
                } else {
                  updatedTasks[idx] = newTask;
                }
              } else if (eventType === 'UPDATE') {
                const updatedTask = newRecord as APEXTask;
                const idx = updatedTasks.findIndex((t) => t.id === updatedTask.id);
                if (idx !== -1) {
                  // If soft deleted, remove from list
                  if (updatedTask.is_deleted) {
                    updatedTasks = updatedTasks.filter((t) => t.id !== updatedTask.id);
                  } else {
                    updatedTasks[idx] = { ...updatedTasks[idx], ...updatedTask };
                  }
                } else if (!updatedTask.is_deleted) {
                  updatedTasks = [updatedTask, ...updatedTasks];
                }

                if (updatedSelected?.id === updatedTask.id) {
                  updatedSelected = updatedTask.is_deleted ? null : { ...updatedSelected, ...updatedTask };
                }
              } else if (eventType === 'DELETE') {
                const deletedId = oldRecord?.id;
                if (deletedId) {
                  updatedTasks = updatedTasks.filter((t) => t.id !== deletedId);
                  if (updatedSelected?.id === deletedId) {
                    updatedSelected = null;
                  }
                }
              }

              return {
                tasks: updatedTasks,
                selectedTask: updatedSelected
              };
            });
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            set({ isRealtimeSubscribed: true });
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            set({ isRealtimeSubscribed: false });
          }
        });
    },

    unsubscribeRealtime: () => {
      if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }
      set({ isRealtimeSubscribed: false });
    },

    getFilteredTasks: () => {
      const { tasks, activeFilter } = get();
      const currentUser = useAuthStore.getState().currentUser;

      return tasks.filter((task) => {
        // Exclude soft-deleted
        if (task.is_deleted) return false;

        // Status filter
        if (activeFilter.status !== undefined && activeFilter.status !== 'all') {
          if (task.status !== activeFilter.status) return false;
        }

        // Project filter
        if (activeFilter.projectId && activeFilter.projectId !== 'all') {
          if (task.project_id !== activeFilter.projectId) return false;
        }

        // Assigned to me
        if (activeFilter.assignedToMe && currentUser?.id) {
          if (task.assigned_to_id !== currentUser.id) return false;
        }

        // Assigned by me
        if (activeFilter.assignedByMe && currentUser?.id) {
          if (task.assigned_by_id !== currentUser.id) return false;
        }

        // Search text
        if (activeFilter.search && activeFilter.search.trim() !== '') {
          const q = activeFilter.search.toLowerCase().trim();
          const nameMatch = task.name?.toLowerCase().includes(q);
          const detailMatch = task.detail?.toLowerCase().includes(q);
          const folderMatch = task.folder?.toLowerCase().includes(q);
          if (!nameMatch && !detailMatch && !folderMatch) return false;
        }

        return true;
      });
    }
  };
});
