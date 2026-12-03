import React, { useState } from 'react';
import { MoreVertical, Edit2, Trash2 } from 'lucide-react';
import { User } from '@/types';
import { USER_STATUS_COLORS } from '@/utils/statusConstants';
import { useAppStore } from '@/store/useAppStore';

interface UserGridProps {
  users: User[];
  onEditUser: (user: User) => void;
  onDeleteUser?: (user: User) => void;
}

export const UserGrid: React.FC<UserGridProps> = ({ users, onEditUser, onDeleteUser }) => {
  const { can, isAdminApp, tasks, statusColors, roles, userRoles } = useAppStore();
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const canManageAdmins = isAdminApp() || can('can_manage_admins');
  const canPurge = can('can_purge');

  const getTargetRoleFlags = (member: User) => {
    const assignedRoleCodes = userRoles
      .filter((ur) => ur.user_id === member.id)
      .map((ur) => {
        const r = roles.find((ro) => ro.id === ur.role_id);
        return (r?.code || r?.name || '').toLowerCase();
      });
    const allCodes = [...assignedRoleCodes, (member.role || '').toLowerCase()];
    const isTargetAdminApp = allCodes.some((c) => c === 'admin_app' || c === 'adminapp');
    const isTargetAdmin = isTargetAdminApp || allCodes.some((c) => c === 'admin');
    return { isTargetAdminApp, isTargetAdmin };
  };

  const groupedUsers = React.useMemo(() => {
    const groups: Record<string, User[]> = {};
    users.forEach((u) => {
      const team = u.team || 'OTHER';
      if (!groups[team]) groups[team] = [];
      groups[team].push(u);
    });
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [users]);

  const getUserStatusInfo = (u: User) => {
    const isDel = (u.layout || '').toLowerCase() === 'delete';
    const isBusy = u.isOnline && tasks.some((t) => t.assignedToId === u.id && (t.status === 2 || t.status === 4));
    const key = isDel ? 'Delete' : !u.isOnline ? 'Offline' : isBusy ? 'Busy' : 'Free';
    const custom = statusColors.find((c) => c.category === 'user' && c.status.toLowerCase() === key.toLowerCase());
    return { label: key, color: custom?.hex || USER_STATUS_COLORS[key] || '#607D8B' };
  };

  return (
    <div className="flex-1 w-full h-full overflow-x-auto overflow-y-hidden bg-[#F3F3F3] dark:bg-[#3A3A3A] p-4 select-none">
      <div className="flex space-x-6 h-full items-start">
        {groupedUsers.map(([teamName, teamMembers]) => (
          <div key={teamName} className="w-[382px] shrink-0 flex flex-col max-h-full">
            <div className="pb-3 px-1">
              <h2 className="font-semibold text-[16px] text-[#1F1F1F] dark:text-[#F3F3F3] tracking-tight">
                {teamName} [ {teamMembers.length} ]
              </h2>
            </div>

            <div className="flex flex-col space-y-3 overflow-y-auto pr-1">
              {teamMembers.map((member) => {
                const st = getUserStatusInfo(member);
                const isDel = (member.layout || '').toLowerCase() === 'delete';
                const { isTargetAdminApp, isTargetAdmin } = getTargetRoleFlags(member);
                const allowEdit = can('user_edit') && (!isTargetAdmin || canManageAdmins);
                const allowDelete =
                  !isTargetAdminApp &&
                  (!isTargetAdmin || isAdminApp()) &&
                  ((isDel && canPurge) || (!isDel && can('user_delete')));

                return (
                  <div
                    key={member.id}
                    className={`w-[370px] min-h-[96px] bg-white dark:bg-[#2A2A2A] rounded-[4px] border border-[#E5E5E5] dark:border-[#4E4E4E] p-3 pr-4 hover:border-[#A8A8A8] dark:hover:border-[#6E6E6E] transition-colors flex items-start justify-between relative ${
                      isDel ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center space-x-3.5 truncate">
                      {member.avatar ? (
                        <img src={member.avatar} alt={member.name} className="w-16 h-16 rounded-full object-cover shrink-0" />
                      ) : (
                        <div
                          className="w-16 h-16 rounded-full flex items-center justify-center text-white text-lg font-bold shrink-0"
                          style={{ backgroundColor: member.color || '#16A34A' }}
                        >
                          {member.initials || member.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="flex flex-col truncate">
                        <span className="font-bold text-[13px] text-[#1F1F1F] dark:text-[#F3F3F3] truncate">{member.name}</span>
                        <span className="text-[11px] text-[#9A9A9A] truncate">{member.position || '-'}</span>
                        <div className="flex items-center space-x-1.5 text-[11px] text-[#9A9A9A] mt-0.5" title={st.label}>
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                          <span className="truncate">{member.email}</span>
                        </div>
                        <span className="text-[10px] text-[#9A9A9A] font-medium mt-0.5">
                          {member.team} · {member.createdAt ? member.createdAt.slice(0, 10) : '-'}
                        </span>
                      </div>
                    </div>

                    {(allowEdit || allowDelete) && (
                      <>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(openMenuId === member.id ? null : member.id);
                          }}
                          className="text-[#9A9A9A] hover:text-[#1F1F1F] dark:hover:text-white transition-colors p-1"
                        >
                          <MoreVertical size={16} />
                        </button>
                        {openMenuId === member.id && (
                          <>
                            <div className="fixed inset-0 z-20" onClick={() => setOpenMenuId(null)} />
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-4 top-10 z-30 min-w-[120px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-1 text-xs"
                            >
                              {allowEdit && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onEditUser(member);
                                  }}
                                  className="w-full px-3 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center space-x-1.5"
                                >
                                  <Edit2 size={12} />
                                  <span>Edit</span>
                                </button>
                              )}
                              {allowDelete && onDeleteUser && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onDeleteUser(member);
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center space-x-1.5"
                                >
                                  <Trash2 size={12} />
                                  <span>{isDel ? 'Delete Permanently' : 'Delete'}</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
