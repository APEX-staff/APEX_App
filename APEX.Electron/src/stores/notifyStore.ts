import { create } from 'zustand';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, onEndpointChange } from '@/services/supabase';
import { APEXNotify, NotificationTabFilter } from '@/types/database';
import { useAuthStore } from './authStore';
import { notifyAlert } from '@/utils/alert';

interface NotifyState {
  notifications: APEXNotify[];
  activeTabFilter: NotificationTabFilter;
  unreadCount: number;
  isRealtimeConnected: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchNotifications: () => Promise<void>;
  markAsRead: (notifyId: string) => Promise<boolean>;
  markAllAsRead: () => Promise<boolean>;
  setFilterTab: (tab: NotificationTabFilter) => void;
  subscribeToNotifications: () => void;
  unsubscribe: () => void;
  getFilteredNotifications: () => APEXNotify[];
}

let realtimeChannel: RealtimeChannel | null = null;

function computeUnread(list: APEXNotify[]): number {
  return list.filter((n) => !n.is_read).length;
}

export const useNotifyStore = create<NotifyState>((set, get) => {
  // Listen for user changes in auth store to resubscribe correctly for the active user
  useAuthStore.subscribe((state, prevState) => {
    if (state.currentUser?.id !== prevState.currentUser?.id) {
      if (get().isRealtimeConnected) {
        get().unsubscribe();
      }
      get().fetchNotifications();
    }
  });

  // Listen for Supabase endpoint switch
  onEndpointChange(() => {
    if (get().isRealtimeConnected) {
      get().unsubscribe();
      get().subscribeToNotifications();
      get().fetchNotifications();
    }
  });

  return {
    notifications: [],
    activeTabFilter: 'All',
    unreadCount: 0,
    isRealtimeConnected: false,
    isLoading: false,
    error: null,

    fetchNotifications: async () => {
      const currentUser = useAuthStore.getState().currentUser;
      if (!currentUser?.id) {
        set({ notifications: [], unreadCount: 0 });
        return;
      }

      set({ isLoading: true, error: null });
      try {
        const { data, error } = await supabase
          .from('APEX_Notify')
          .select('*')
          .eq('send_to_id', currentUser.id)
          .order('created_at', { ascending: false })
          .limit(100);

        if (error) {
          throw new Error(error.message);
        }

        const notifications: APEXNotify[] = data || [];
        set({
          notifications,
          unreadCount: computeUnread(notifications),
          isLoading: false,
          error: null
        });

        // Ensure Realtime listener is connected for current user
        get().subscribeToNotifications();
      } catch (err: any) {
        console.error('Failed to fetch notifications:', err);
        set({
          isLoading: false,
          error: err?.message || 'Failed to fetch notifications'
        });
      }
    },

    setFilterTab: (tab: NotificationTabFilter) => {
      set({ activeTabFilter: tab });
    },

    markAsRead: async (notifyId: string) => {
      const now = new Date().toISOString();

      // Optimistic update
      set((state) => {
        const nextList = state.notifications.map((n) =>
          n.id === notifyId ? { ...n, is_read: true, update_at: now } : n
        );
        return {
          notifications: nextList,
          unreadCount: computeUnread(nextList)
        };
      });

      try {
        const { error } = await supabase
          .from('APEX_Notify')
          .update({ is_read: true, update_at: now })
          .eq('id', notifyId);

        if (error) throw new Error(error.message);
        return true;
      } catch (err: any) {
        console.error('Failed to mark notification as read:', err);
        get().fetchNotifications();
        return false;
      }
    },

    markAllAsRead: async () => {
      const currentUser = useAuthStore.getState().currentUser;
      if (!currentUser?.id) return false;

      const now = new Date().toISOString();

      // Optimistic update
      set((state) => {
        const nextList = state.notifications.map((n) => ({
          ...n,
          is_read: true,
          update_at: now
        }));
        return {
          notifications: nextList,
          unreadCount: 0
        };
      });

      try {
        const { error } = await supabase
          .from('APEX_Notify')
          .update({ is_read: true, update_at: now })
          .eq('send_to_id', currentUser.id)
          .eq('is_read', false);

        if (error) throw new Error(error.message);
        return true;
      } catch (err: any) {
        console.error('Failed to mark all notifications as read:', err);
        get().fetchNotifications();
        return false;
      }
    },

    subscribeToNotifications: () => {
      const currentUser = useAuthStore.getState().currentUser;
      if (!currentUser?.id) return;

      if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }

      const channelName = `apex-notify-${currentUser.id}`;

      realtimeChannel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'APEX_Notify',
            filter: `send_to_id=eq.${currentUser.id}`
          },
          (payload) => {
            const { eventType, new: newRecord, old: oldRecord } = payload;

            set((state) => {
              let updatedList = [...state.notifications];

              if (eventType === 'INSERT') {
                const newNotify = newRecord as APEXNotify;
                // Prepend to list if not existing
                if (!updatedList.some((n) => n.id === newNotify.id)) {
                  updatedList = [newNotify, ...updatedList];
                }

                // Trigger Desktop and Audio alert
                notifyAlert(
                  newNotify.title || 'APEX Notification',
                  newNotify.body || undefined
                );
              } else if (eventType === 'UPDATE') {
                const updatedNotify = newRecord as APEXNotify;
                const idx = updatedList.findIndex((n) => n.id === updatedNotify.id);
                if (idx !== -1) {
                  updatedList[idx] = { ...updatedList[idx], ...updatedNotify };
                } else {
                  updatedList = [updatedNotify, ...updatedList];
                }
              } else if (eventType === 'DELETE') {
                const deletedId = oldRecord?.id;
                if (deletedId) {
                  updatedList = updatedList.filter((n) => n.id !== deletedId);
                }
              }

              return {
                notifications: updatedList,
                unreadCount: computeUnread(updatedList)
              };
            });
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            set({ isRealtimeConnected: true });
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            set({ isRealtimeConnected: false });
          }
        });
    },

    unsubscribe: () => {
      if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }
      set({ isRealtimeConnected: false });
    },

    getFilteredNotifications: () => {
      const { notifications, activeTabFilter } = get();
      if (activeTabFilter === 'All') {
        return notifications;
      }
      return notifications.filter((n) => {
        const kind = (n.kind || '').toLowerCase();
        const tab = activeTabFilter.toLowerCase();
        if (tab === 'other') {
          return !['task', 'timesheet', 'leave', 'message'].includes(kind);
        }
        return kind === tab;
      });
    }
  };
});
