import React, { useState } from 'react';
import { MoreVertical, Edit2, Trash2 } from 'lucide-react';
import { User } from '@/types';
import { USER_STATUS_COLORS } from '@/utils/statusConstants';
import { useAppStore } from '@/store/useAppStore';
import { ApexAvatar, ApexHoverTooltip, ApexProjectCard, ApexUserCard } from '@/components/ui/ApexControls';

interface UserTableProps {
  users: User[];
  onEditUser: (user: User) => void;
  onDeleteUser?: (user: User) => void;
}

export const UserTable: React.FC<UserTableProps> = ({ users, onEditUser, onDeleteUser }) => {
  const { can, isAdminApp, tasks, statusColors, roles, userRoles, projects } = useAppStore();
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
    <div className="flex-1 w-full overflow-y-auto bg-[#F3F3F3] dark:bg-[#3A3A3A] select-none">
      <table className="w-full text-left border-collapse border border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px] text-[#1F1F1F] dark:text-[#F3F3F3]">
        <thead>
          <tr className="border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[#1F1F1F] dark:text-[#F3F3F3] font-semibold h-[30px] bg-white dark:bg-[#2A2A2A]">
            <th className="pl-4 py-1.5 font-semibold w-[260px]">Name</th>
            <th className="px-3 py-1.5 font-semibold w-[280px]">Email</th>
            <th className="px-3 py-1.5 font-semibold w-[150px]">Team</th>
            <th className="px-3 py-1.5 font-semibold w-[90px]">Projects</th>
            <th className="px-3 py-1.5 font-semibold w-[200px]">Position</th>
            <th className="px-3 py-1.5 font-semibold w-[100px]">Created</th>
            <th className="px-4 py-1.5 font-semibold text-left w-[60px]"></th>
          </tr>
        </thead>
        <tbody>
          {groupedUsers.map(([teamName, teamMembers]) => (
            <React.Fragment key={teamName}>
              <tr className="bg-transparent border-b border-[#E5E5E5] dark:border-[#4E4E4E] h-[30px]">
                <td colSpan={7} className="pl-2 py-1 font-semibold text-[16px] text-[#1F1F1F] dark:text-[#F3F3F3]">
                  {teamName} [ {teamMembers.length} ]
                </td>
              </tr>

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
                  <tr
                    key={member.id}
                    className={`border-b border-[#E5E5E5] dark:border-[#4E4E4E] bg-white dark:bg-[#2A2A2A] h-[40px] ${
                      isDel ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="pl-4 py-1.5">
                      <ApexUserCard
                        size="sm"
                        avatar={member.avatar}
                        name={member.name}
                        initials={member.initials}
                        color={member.color || '#16A34A'}
                      />
                    </td>

                    <td className="px-3 py-1.5">
                      <div className="flex items-center space-x-2" title={st.label}>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                        <span className="text-gray-700 dark:text-gray-300 truncate">{member.email}</span>
                      </div>
                    </td>

                    <td className="px-3 py-1.5 text-gray-800 dark:text-gray-200 font-medium">{member.team || '-'}</td>

                    <td className="px-3 py-1.5 text-gray-800 dark:text-gray-200">
                      {(() => {
                        const memberProjects = (member.projectIds || [])
                          .map((pid) => projects.find((pr) => pr.id === pid))
                          .filter((p): p is NonNullable<typeof p> => Boolean(p));
                        return (
                          <ApexHoverTooltip
                            enabled={memberProjects.length > 0}
                            content={
                              <div className="space-y-1">
                                {memberProjects.map((p) => (
                                  <div key={p.id} className="py-0.5">
                                    <ApexProjectCard
                                      size="sm"
                                      image={p.image}
                                      name={p.name}
                                      projectKey={p.key}
                                      initials={p.badge}
                                      color={p.color || '#16A34A'}
                                    />
                                  </div>
                                ))}
                              </div>
                            }
                          >
                            <span>{member.projectCount ?? 0}</span>
                          </ApexHoverTooltip>
                        );
                      })()}
                    </td>

                    <td className="px-3 py-1.5 text-gray-700 dark:text-gray-300">{member.position || '-'}</td>

                    <td className="px-3 py-1.5 text-gray-700 dark:text-gray-300">
                      {member.createdAt ? member.createdAt.slice(0, 10) : '-'}
                    </td>

                    <td className="px-4 py-1.5 relative">
                      {(allowEdit || allowDelete) && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId(openMenuId === member.id ? null : member.id);
                            }}
                            className="text-gray-500 hover:text-black dark:hover:text-white transition-colors"
                          >
                            <MoreVertical size={16} />
                          </button>
                          {openMenuId === member.id && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setOpenMenuId(null)} />
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-6 top-8 z-30 min-w-[120px] bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-1 text-xs"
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
                    </td>
                  </tr>
                );
              })}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};
