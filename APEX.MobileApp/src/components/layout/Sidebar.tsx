import React, { useState } from 'react';
import {
  LayoutGrid,
  CheckSquare,
  Calendar,
  User as UserIcon,
  MessageSquare,
  Briefcase,
  FlaskConical,
  Video,
  Award,
  Bell,
  Palmtree,
  Settings,
  Clock,
  LucideIcon,
  ChevronDown,
  X,
  PictureInPicture2,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { NavTab } from '@/types';
import { t } from '@/utils/i18n';
import { getCurrentEndpoint, switchEndpoint, SupabaseEndpoint } from '@/services/supabase';
import { storageService, BUCKETS } from '@/services/storageService';
import { USER_STATUS_COLORS } from '@/utils/statusConstants';
import { APP_VERSION } from '@/config/version';
import { ApexAvatar, ApexSelect } from '@/components/ui/ApexControls';

export const Sidebar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    currentUser,
    users,
    tasks,
    setCurrentUser,
    unreadNotifyCount,
    themeName,
    setThemeName,
    isDarkMode,
    toggleDarkMode,
    language,
    setLanguage,
    initData,
    can,
    operatorIsAdminApp,
    isAssignedToMe,
    pendingLeaveReviewCount,
    myUpcomingMeetings,
    myOpenRdCount,
    roles,
    userRoles,
    statusColors,
    updateUser,
    selectedRoleOverride,
    setSelectedRoleOverride,
    pushToast,
  } = useAppStore();

  const currentUserRoles = React.useMemo(() => {
    const ids = new Set(userRoles.filter((ur) => ur.user_id === currentUser.id).map((ur) => ur.role_id));
    return roles.filter((r) => ids.has(r.id) || r.name === currentUser.role);
  }, [roles, userRoles, currentUser.id, currentUser.role]);

  const [showSettingsPopup, setShowSettingsPopup] = useState(false);
  const [endpoint, setEndpoint] = useState<SupabaseEndpoint>(() => getCurrentEndpoint());
  const themeImportRef = React.useRef<HTMLInputElement>(null);
  const avatarUploadRef = React.useRef<HTMLInputElement>(null);

  const userStatusColor = React.useMemo(() => {
    const isDel = (currentUser.layout || '').toLowerCase() === 'delete';
    const isBusy = currentUser.isOnline && tasks.some((tk) => tk.assignedToId === currentUser.id && (tk.status === 2 || tk.status === 4));
    const key = isDel ? 'Delete' : !currentUser.isOnline ? 'Offline' : isBusy ? 'Busy' : 'Free';
    const custom = statusColors.find((c) => c.category === 'user' && c.status.toLowerCase() === key.toLowerCase());
    return custom?.hex || USER_STATUS_COLORS[key] || '#10B981';
  }, [currentUser, tasks, statusColors]);

  React.useEffect(() => {
    if (activeTab === 'Setup' && !can('can_setup')) {
      setActiveTab('Task');
    }
    if (activeTab === 'Points' && !can('can_view_points')) {
      setActiveTab('Task');
    }
  }, [activeTab, can, setActiveTab]);

  const openTaskCount = tasks.filter((tk) => {
    if (tk.isDeleted || tk.status === 0) return false;
    const isSelf = tk.assignedToId === currentUser.id && tk.assignedById === currentUser.id;
    if (isSelf) return false;
    return isAssignedToMe ? tk.assignedToId === currentUser.id : tk.assignedById === currentUser.id;
  }).length;
  const openPlanCount = tasks.filter(
    (tk) => !tk.isDeleted && tk.assignedToId === currentUser.id && tk.assignedById === tk.assignedToId && tk.status !== 0
  ).length;

  const topItems: { id: NavTab; label: string; icon: LucideIcon; badge?: number | null }[] = [
    { id: 'Dashboard', label: t(language, 'Dashboard'), icon: LayoutGrid },
    { id: 'Task', label: t(language, 'Task'), icon: CheckSquare, badge: openTaskCount > 0 ? openTaskCount : null },
    { id: 'Plan', label: t(language, 'Plan'), icon: Calendar, badge: openPlanCount > 0 ? openPlanCount : null },
  ];

  const middleItems1: { id: NavTab; label: string; icon: LucideIcon }[] = [
    { id: 'User', label: t(language, 'User'), icon: UserIcon },
    { id: 'Message', label: t(language, 'Message'), icon: MessageSquare },
  ];

  const [clockTick, setClockTick] = useState(() => Date.now());
  React.useEffect(() => {
    const tmr = window.setInterval(() => setClockTick(Date.now()), 60_000);
    return () => window.clearInterval(tmr);
  }, []);

  const openMeetingCount = React.useMemo(
    () =>
      myUpcomingMeetings.filter((m) => {
        if (m.status !== 'scheduled' || (m.layout || '').toLowerCase() === 'delete') return false;
        const isMine = m.organizerId === currentUser.id || m.attendeeIds.includes(currentUser.id);
        return isMine && new Date(m.endAt).getTime() > clockTick;
      }).length,
    [myUpcomingMeetings, currentUser.id, clockTick]
  );

  const middleItems2: { id: NavTab; label: string; icon: LucideIcon; badge?: number | null }[] = [
    { id: 'Project', label: t(language, 'Project'), icon: Briefcase },
    { id: 'Meeting', label: 'Meeting', icon: Video, badge: openMeetingCount > 0 ? openMeetingCount : null },
    { id: 'RD', label: 'R&D', icon: FlaskConical, badge: myOpenRdCount > 0 ? myOpenRdCount : null },
  ];

  const bottomItems: { id: NavTab; label: string; icon: LucideIcon; badge?: number | null }[] = [
    ...(can('can_view_points') ? [{ id: 'Points' as NavTab, label: 'Points', icon: Award }] : []),
    { id: 'Notify', label: t(language, 'Notify'), icon: Bell, badge: unreadNotifyCount > 0 ? unreadNotifyCount : null },
    { id: 'Leave', label: t(language, 'Leave'), icon: Palmtree, badge: pendingLeaveReviewCount > 0 ? pendingLeaveReviewCount : null },
    ...(can('can_setup') ? [{ id: 'Setup' as NavTab, label: t(language, 'Setup'), icon: Settings }] : []),
    { id: 'TimeSheet', label: t(language, 'TimeSheet'), icon: Clock },
  ];

  const renderNavButton = (
    id: NavTab,
    label: string,
    Icon: LucideIcon,
    badge?: number | null
  ) => {
    const isChecked = activeTab === id;

    return (
      <button
        key={id}
        onClick={() => setActiveTab(id)}
        className={`w-full h-[60px] flex flex-col items-center justify-center relative cursor-pointer select-none transition-colors duration-100 ${
          isChecked
            ? 'bg-[#D6D6D6] dark:bg-[#4A4A4A] text-[#1F1F1F] dark:text-[#F3F3F3] font-semibold'
            : 'bg-white dark:bg-[#2A2A2A] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3]'
        }`}
        title={label}
      >
        <div className="relative">
          <Icon size={22} className="stroke-[1.75]" />
          {badge !== null && badge !== undefined && badge > 0 && (
            <span className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 bg-[#ED1C24] text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-sm">
              {badge}
            </span>
          )}
        </div>
        <span className="text-[11px] mt-1 leading-tight tracking-tight">
          {label}
        </span>
      </button>
    );
  };

  return (
    <aside className="w-[70px] min-w-[70px] max-w-[70px] h-screen flex flex-col justify-between bg-white dark:bg-[#2A2A2A] border-r border-[#E5E5E5] dark:border-[#4E4E4E] select-none z-30 relative">
      {/* Top StackPanel */}
      <div className="flex flex-col w-full">
        {topItems.map((item) => renderNavButton(item.id, item.label, item.icon, item.badge))}

        <div className="h-[1px] bg-[#E5E5E5] dark:bg-[#4E4E4E] mx-1.5 my-1" />

        {middleItems1.map((item) => renderNavButton(item.id, item.label, item.icon))}

        <div className="h-[1px] bg-[#E5E5E5] dark:bg-[#4E4E4E] mx-1.5 my-1" />

        {middleItems2.map((item) => renderNavButton(item.id, item.label, item.icon, item.badge))}
      </div>

      {/* Bottom StackPanel */}
      <div className="flex flex-col w-full">
        {renderNavButton(
          bottomItems[0].id,
          bottomItems[0].label,
          bottomItems[0].icon,
          bottomItems[0].badge
        )}

        <div className="h-[1px] bg-[#E5E5E5] mx-1.5 my-1" />

        {bottomItems.slice(1).map((item) => renderNavButton(item.id, item.label, item.icon, item.badge))}

        {typeof window !== 'undefined' && window.electronAPI?.openQuickReview && (
          <button
            type="button"
            onClick={() => window.electronAPI?.openQuickReview?.()}
            className="w-full py-1.5 flex flex-col items-center justify-center text-[#6B7280] hover:bg-[#D0D0D0] dark:hover:bg-[#4E4E4E] hover:text-[#1F1F1F] dark:hover:text-white transition-colors"
            title="Open Quick Review (300px Desktop Widget)"
          >
            <PictureInPicture2 size={16} />
            <span className="text-[9px] mt-0.5 leading-none">Quick</span>
          </button>
        )}

        <div className="h-[1px] bg-[#E5E5E5] mx-1.5 my-1" />

        {/* User Profile Avatar Toggle Button */}
        <div className="relative p-2 flex flex-col justify-center items-center">
          <button
            onClick={() => setShowSettingsPopup(!showSettingsPopup)}
            className="w-10 h-10 rounded-full border-2 border-slate-300 relative overflow-hidden focus:outline-none hover:ring-2 hover:ring-blue-500 transition-all"
            title={`${currentUser.name} (${currentUser.role})`}
          >
            {currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center text-white font-bold text-xs"
                style={{ backgroundColor: currentUser.color || '#1E3A8A' }}
              >
                {currentUser.initials || currentUser.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <span
              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border border-white ${
                currentUser.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
          </button>
          <div className="text-[9px] text-[#9A9A9A] mt-1 tabular-nums select-none" title={`APEX v${APP_VERSION}`}>
            v{APP_VERSION}
          </div>
        </div>
      </div>

      {showSettingsPopup && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowSettingsPopup(false)} />
          <div className="fixed left-[78px] bottom-3 min-w-[260px] max-w-[420px] w-[300px] bg-[#F3F3F3] dark:bg-[#3A3A3A] text-[#1F1F1F] dark:text-[#F3F3F3] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-4 z-50">
          <button
            onClick={() => setShowSettingsPopup(false)}
            className="absolute top-3 right-3 text-[#9A9A9A] hover:text-[#1F1F1F] dark:hover:text-white"
          >
            <X size={15} />
          </button>

          {/* Profile Card Header */}
          <input
            ref={avatarUploadRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file || !currentUser.id) return;
              try {
                const url = await storageService.uploadFile(
                  BUCKETS.USER,
                  `avatars/${currentUser.id}_${Date.now()}_${file.name}`,
                  file
                );
                await updateUser(currentUser.id, { avatar: url });
                pushToast('Avatar Updated', 'Profile photo updated.', 'success');
              } catch (err) {
                console.error('Avatar upload failed:', err);
                pushToast('Error', 'Could not update avatar.', 'error');
              }
            }}
          />
          <div
            onClick={() => avatarUploadRef.current?.click()}
            title="Click to change avatar"
            className="flex items-center space-x-3 pb-3 border-b border-[#E5E5E5] dark:border-[#4E4E4E] cursor-pointer hover:bg-[#D0D0D0]/40 dark:hover:bg-[#4E4E4E]/40 rounded-[4px] p-1 -m-1 transition-colors"
          >
            <div className="w-24 h-24 rounded-full overflow-hidden shrink-0 border border-[#E5E5E5] dark:border-[#4E4E4E] flex items-center justify-center bg-white dark:bg-[#2A2A2A]">
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center text-white text-2xl font-bold"
                  style={{ backgroundColor: currentUser.color || '#047857' }}
                >
                  {currentUser.initials || 'KN'}
                </div>
              )}
            </div>
            <div className="truncate">
              <div className="font-bold text-[13px] text-black dark:text-white truncate">{currentUser.name}</div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400">{currentUser.position || '-'}</div>
              <div className="flex items-center space-x-1.5 text-[10px] text-gray-400 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: userStatusColor }} />
                <span className="truncate">{currentUser.email}</span>
              </div>
              <div className="text-[9px] text-gray-400 mt-0.5">
                {currentUser.team || '-'} · {currentUser.createdAt ? currentUser.createdAt.slice(0, 10) : '-'}
              </div>
            </div>
          </div>

          {/* Settings Fields */}
          <div className="py-3 space-y-2.5 text-xs">
            {/* Theme */}
            <div>
              <span className="block text-[10px] text-[#9A9A9A] font-medium mb-1">{t(language, 'Theme')}</span>
              <ApexSelect
                value={themeName}
                onChange={setThemeName}
                options={[
                  { value: 'Light', label: 'Light' },
                  { value: 'Dark', label: 'Dark' },
                  { value: 'Spring', label: 'Spring' },
                  { value: 'Summer', label: 'Summer' },
                  { value: 'Autumn', label: 'Autumn' },
                  { value: 'Winter', label: 'Winter' },
                ]}
              />
            </div>

            {operatorIsAdminApp && (
              <>
                {/* User Switcher */}
                <div>
                  <span className="block text-[10px] text-[#9A9A9A] font-medium mb-1">{t(language, 'User')}</span>
                  <ApexSelect
                    value={currentUser.id}
                    searchable
                    itemVariant="card"
                    onChange={(uid) => {
                      const found = users.find((u) => u.id === uid);
                      if (found) {
                        setSelectedRoleOverride(null);
                        setCurrentUser(found);
                      }
                    }}
                    options={users
                      .filter((u) => (u.layout || '').toLowerCase() !== 'delete')
                      .map((u) => ({ value: u.id, label: u.name }))}
                    renderOption={(opt) => {
                      const u = users.find((x) => x.id === opt.value);
                      return (
                        <div className="flex items-center space-x-2 min-w-0">
                          <ApexAvatar src={u?.avatar} name={u?.name} initials={u?.initials} color={u?.color} size={30} />
                          <span className="truncate">{opt.label}</span>
                        </div>
                      );
                    }}
                  />
                </div>

                {/* Permission (only show when user has > 1 role) */}
                {currentUserRoles.length > 1 && (
                  <div>
                    <span className="block text-[10px] text-[#9A9A9A] font-medium mb-1">{t(language, 'Permission')}</span>
                    <ApexSelect
                      value={selectedRoleOverride || currentUser.role || ''}
                      onChange={(val) => setSelectedRoleOverride(val || null)}
                      options={currentUserRoles.map((r) => ({ value: r.name, label: r.name }))}
                    />
                  </div>
                )}
              </>
            )}

            {/* Language */}
            <div>
              <span className="block text-[10px] text-[#9A9A9A] font-medium mb-1">{t(language, 'Language')}</span>
              <ApexSelect
                value={language}
                onChange={(val) => setLanguage(val as 'en' | 'vi' | 'ja')}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'vi', label: 'Tiếng Việt' },
                  { value: 'ja', label: '日本語' },
                ]}
              />
            </div>

            {operatorIsAdminApp && (
              <div>
                <span className="block text-[10px] text-[#9A9A9A] font-medium mb-1">Database</span>
                <ApexSelect
                  value={endpoint}
                  onChange={(next) => {
                    const ep = next as SupabaseEndpoint;
                    setEndpoint(ep);
                    switchEndpoint(ep);
                    initData();
                  }}
                  options={[
                    { value: 'primary', label: 'Primary (cvecppl...)' },
                    { value: 'secondary', label: 'Secondary (enmhmvl...)' },
                  ]}
                />
              </div>
            )}
          </div>

          <input
            ref={themeImportRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const parsed = JSON.parse(await file.text());
                if (typeof parsed.themeName === 'string' && parsed.themeName) {
                  setThemeName(parsed.themeName);
                } else if (typeof parsed.isDarkMode === 'boolean' && parsed.isDarkMode !== isDarkMode) {
                  toggleDarkMode();
                }
                if (parsed.language === 'en' || parsed.language === 'vi' || parsed.language === 'ja') {
                  setLanguage(parsed.language);
                }
                pushToast('Theme Imported', 'Theme settings applied.', 'success');
              } catch {
                pushToast('Import Error', 'Invalid theme JSON file.', 'error');
              }
            }}
          />

          <div className="flex items-center space-x-2 pt-2 border-t border-gray-100 dark:border-[#4E4E4E]">
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify({ themeName, isDarkMode, language }, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'apex-theme.json';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="flex-1 h-[30px] rounded border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A] text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {t(language, 'ExportTheme')}
            </button>
            <button
              type="button"
              onClick={() => themeImportRef.current?.click()}
              className="flex-1 h-[30px] rounded border border-gray-300 dark:border-[#6A6A6A] bg-white dark:bg-[#2A2A2A] text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {t(language, 'ImportTheme')}
            </button>
          </div>
          {typeof window !== 'undefined' && !window.electronAPI?.getSystemUser && (
            <button
              type="button"
              onClick={() => {
                setShowSettingsPopup(false);
                useAppStore.getState().signOutWeb();
              }}
              className="mt-2.5 w-full h-[30px] rounded border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50"
            >
              Sign out (Switch Outlook)
            </button>
          )}
        </div>
        </>
      )}
    </aside>
  );
};
