import React, { useState, useMemo } from 'react';
import { RotateCw, Search, Table as TableIcon, LayoutGrid, Network } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { UserTable } from './UserTable';
import { UserGrid } from './UserGrid';
import { UserMindmap } from './UserMindmap';
import { EditUserModal } from './EditUserModal';
import { ApexActionButton, ApexTextBox } from '@/components/ui/ApexControls';
import { User } from '@/types';

export const UserView: React.FC = () => {
  const { users, currentUser, initData, isLoadingData, userViewMode, setUserViewMode, can, isAdminApp, deleteUser, purgeUser, appSettings } = useAppStore();

  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const canSeeDeleted = isAdminApp();
  const canPurge = can('can_purge');

  const filteredUsers = useMemo(() => {
    const canSeeAll = can('see_all');
    const query = userSearch.trim().toLowerCase();

    return users
      .filter((u) => {
        if (!canSeeDeleted && (u.layout || '').toLowerCase() === 'delete') return false;
        if ((u.location || '').toLowerCase().startsWith('aus')) return false;
        if (!canSeeAll && currentUser.team && u.team !== currentUser.team) {
          return false;
        }
        if (!query) return true;
        return (
          u.name.toLowerCase().includes(query) ||
          u.email.toLowerCase().includes(query) ||
          (u.team && u.team.toLowerCase().includes(query)) ||
          (u.position && u.position.toLowerCase().includes(query)) ||
          (u.location && u.location.toLowerCase().includes(query)) ||
          (u.role && u.role.toLowerCase().includes(query))
        );
      })
      .sort(
        (a, b) =>
          (a.team || '').localeCompare(b.team || '') ||
          (a.position || '').localeCompare(b.position || '') ||
          a.name.localeCompare(b.name)
      );
  }, [users, userSearch, can, canSeeDeleted, currentUser.team]);

  const handleOpenEdit = (user: User) => {
    setSelectedUser(user);
    setIsEditModalOpen(true);
  };

  const handleAddUser = () => {
    const domain = appSettings.email_domain || '@apexscengineering.com';
    const newUserTemplate: User = {
      id: '',
      name: '',
      email: domain.startsWith('@') ? domain : `@${domain}`,
      role: 'User',
      team: 'ENGINEER',
      position: 'Engineer',
      isOnline: true,
      projectCount: 0,
      projectIds: [],
    };
    setSelectedUser(newUserTemplate);
    setIsEditModalOpen(true);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#F3F3F3] dark:bg-[#3A3A3A] select-none text-[#1F1F1F] dark:text-[#F3F3F3]">
      <div className="flex items-center justify-between px-3 py-2 bg-[#F3F3F3] dark:bg-[#3A3A3A] border-b border-[#E5E5E5] dark:border-[#4E4E4E] text-[12px]">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => initData()}
            className="apex-icon-btn"
            title="Refresh"
          >
            <RotateCw size={17} className={isLoadingData ? 'animate-spin' : ''} />
          </button>

          <ApexTextBox
            value={userSearch}
            onChange={setUserSearch}
            hint="Search"
            isSearch
            className="w-[260px]"
          />
        </div>

        <div className="flex items-center space-x-2.5">
          {can('user_add') && (
            <button
              onClick={handleAddUser}
              className="w-[100px] h-[30px] bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)] text-[12px] font-medium rounded-[4px] flex items-center justify-center transition-colors"
            >
              Add User
            </button>
          )}

          <button
            onClick={() =>
              setUserViewMode(userViewMode === 'table' ? 'grid' : userViewMode === 'grid' ? 'mindmap' : 'table')
            }
            className="apex-icon-btn"
            title={`Switch View (${userViewMode})`}
          >
            {userViewMode === 'table' ? (
              <LayoutGrid size={18} />
            ) : userViewMode === 'grid' ? (
              <Network size={18} />
            ) : (
              <TableIcon size={18} />
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-hidden relative flex flex-col">
        {userViewMode === 'grid' ? (
          <UserGrid users={filteredUsers} onEditUser={handleOpenEdit} onDeleteUser={setDeleteTarget} />
        ) : userViewMode === 'mindmap' ? (
          <UserMindmap users={filteredUsers} onEditUser={handleOpenEdit} />
        ) : (
          <UserTable users={filteredUsers} onEditUser={handleOpenEdit} onDeleteUser={setDeleteTarget} />
        )}
      </div>

      <EditUserModal
        user={selectedUser}
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
      />

      {/* DialogUserDelete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-[#2A2A2A] border border-[#D4D4D4] dark:border-[#6A6A6A] rounded-[4px] p-5 w-[380px] space-y-3">
            <h3 className="font-semibold text-sm">
              {(deleteTarget.layout || '').toLowerCase() === 'delete' ? 'Delete Permanently' : 'Delete User'}
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-300">
              Choose how to remove <strong>{deleteTarget.name}</strong>:
            </p>
            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => { if (!isDeleting) setDeleteTarget(null); }}
                className="px-3 py-1.5 border rounded text-xs disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              {(deleteTarget.layout || '').toLowerCase() !== 'delete' && (
                <ApexActionButton
                  type="button"
                  variant="amber"
                  loading={isDeleting}
                  onClick={async () => {
                    if (isDeleting) return;
                    setIsDeleting(true);
                    try {
                      await deleteUser(deleteTarget.id);
                      setDeleteTarget(null);
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs"
                >
                  Delete
                </ApexActionButton>
              )}
              {(deleteTarget.layout || '').toLowerCase() === 'delete' && canPurge && (
                <ApexActionButton
                  type="button"
                  variant="danger"
                  loading={isDeleting}
                  onClick={async () => {
                    if (isDeleting) return;
                    setIsDeleting(true);
                    try {
                      await purgeUser(deleteTarget.id);
                      setDeleteTarget(null);
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs"
                >
                  Delete Permanently
                </ApexActionButton>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
