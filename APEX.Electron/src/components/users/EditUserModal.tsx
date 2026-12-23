import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X, Upload } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { User } from '@/types';
import { setupService } from '@/services/setupService';
import { storageService, BUCKETS } from '@/services/storageService';
import { USER_STATUS_COLORS } from '@/utils/statusConstants';
import { ApexActionButton, ApexAvatar, ApexMultiSelect, ApexProjectCard, ApexSelect, ApexTextBox, ApexUserCard } from '@/components/ui/ApexControls';

interface EditUserModalProps {
  user: User | null;
  isOpen: boolean;
  onClose: () => void;
}

export const EditUserModal: React.FC<EditUserModalProps> = ({ user, isOpen, onClose }) => {
  const { projects, users, roles, userRoles, appSettings, updateUser, addUser, can, isAdminApp, pushToast } =
    useAppStore();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [team, setTeam] = useState('ENGINEER');
  const [position, setPosition] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [projectSearch, setProjectSearch] = useState('');
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [teams, setTeams] = useState<{ id?: string; name: string }[]>([
    { name: 'ENGINEER' },
    { name: 'ETABS' },
    { name: 'MANAGER' },
    { name: 'MODELLING' },
  ]);
  const [isSaving, setIsSaving] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const allProjectsCheckRef = useRef<HTMLInputElement>(null);

  const emailSuffix = useMemo(() => {
    const domain = appSettings.email_domain || '@apexscengineering.com';
    return domain.startsWith('@') ? domain : `@${domain}`;
  }, [appSettings.email_domain]);

  const positionOptions = useMemo(() => {
    const set = new Set<string>();
    users.forEach((u) => {
      const p = (u.position || '').trim();
      if (p && p !== '-') set.add(p);
    });
    return Array.from(set)
      .sort((a, b) => a.localeCompare(b))
      .map((p) => ({ value: p, label: p }));
  }, [users]);

  useEffect(() => {
    setupService
      .fetchTeams()
      .then((list) => {
        if (list.length > 0) setTeams(list.map((t) => ({ id: t.id, name: t.name })));
      })
      .catch(() => {});
  }, []);

  const initKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user) {
      initKeyRef.current = null;
      return;
    }
    const key = `${user.id || 'new'}|${isOpen}`;
    if (initKeyRef.current === key) return;
    initKeyRef.current = key;

    setName(user.name);
    const rawEmail = (user.email || '').trim();
    const localEmail = rawEmail.toLowerCase().endsWith(emailSuffix.toLowerCase())
      ? rawEmail.slice(0, rawEmail.length - emailSuffix.length)
      : rawEmail;
    setEmail(localEmail);
    const rawTeam = (user.team || 'ENGINEER').trim();
    const matched = teams.find((t) => t.name.toLowerCase() === rawTeam.toLowerCase());
    setTeam(matched ? matched.name : rawTeam.toUpperCase());
    setPosition(user.position || '');
    setAvatarUrl(user.avatar || '');
    setSelectedProjectIds(user.projectIds || []);
    setProjectSearch('');
    if (user.id) {
      const assigned = userRoles.filter((ur) => ur.user_id === user.id).map((ur) => ur.role_id);
      setSelectedRoleIds(assigned);
    } else {
      const defaultRole = roles.find((r) => (r.code || r.name).toLowerCase() === 'user');
      setSelectedRoleIds(defaultRole ? [defaultRole.id] : []);
    }
  }, [isOpen, user, userRoles, roles, emailSuffix, teams]);

  // Keep team value synced with exact casing from fetched teams list without resetting other fields
  useEffect(() => {
    if (!isOpen || !team || teams.length === 0) return;
    const matched = teams.find((t) => t.name.toLowerCase() === team.toLowerCase());
    if (matched && matched.name !== team) {
      setTeam(matched.name);
    }
  }, [isOpen, teams, team]);

  const selectableProjects = useMemo(
    () =>
      projects
        .filter((p) => p.layout !== 'timesheet' && (p.layout || '').toLowerCase() !== 'delete')
        .filter(
          (p) =>
            !projectSearch.trim() ||
            p.name.toLowerCase().includes(projectSearch.toLowerCase()) ||
            (p.key && p.key.toLowerCase().includes(projectSearch.toLowerCase()))
        ),
    [projects, projectSearch]
  );

  const allVisibleSelected =
    selectableProjects.length > 0 && selectableProjects.every((p) => selectedProjectIds.includes(p.id));
  const someVisibleSelected =
    selectableProjects.some((p) => selectedProjectIds.includes(p.id)) && !allVisibleSelected;

  useEffect(() => {
    if (allProjectsCheckRef.current) {
      allProjectsCheckRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  if (!isOpen || !user) return null;

  const toggleProject = (projectId: string) => {
    setSelectedProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const handleSelectAllProjects = () => {
    const visibleIds = selectableProjects.map((p) => p.id);
    const allSelected = visibleIds.every((id) => selectedProjectIds.includes(id));
    if (allSelected) {
      setSelectedProjectIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedProjectIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await storageService.uploadFile(BUCKETS.USER, `avatars/${user.id || 'new'}/${Date.now()}_${file.name}`, file);
      setAvatarUrl(url);
    } catch (err) {
      console.error('Upload avatar failed:', err);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || isSaving) return;
    setIsSaving(true);
    try {
      const normalizedEmail = email.includes('@') ? email.trim() : `${email.trim()}${emailSuffix}`;

      const dupName = users.some(
        (u) => (u.layout || '').toLowerCase() !== 'delete' && u.id !== user.id && u.name.trim().toLowerCase() === name.trim().toLowerCase()
      );
      const dupEmail = users.some(
        (u) => (u.layout || '').toLowerCase() !== 'delete' && u.id !== user.id && u.email.trim().toLowerCase() === normalizedEmail.toLowerCase()
      );
      if (dupName || dupEmail) {
        pushToast('Duplicate', dupEmail ? 'Email already exists.' : 'Name already exists.', 'error');
        setIsSaving(false);
        return;
      }

      const selectedRoleObjs = roles.filter((r) => selectedRoleIds.includes(r.id)).sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
      const primaryRoleName = selectedRoleObjs[0]?.name || user.role || 'User';
      const matchedTeam = teams.find((t) => t.name.toLowerCase() === team.toLowerCase());

      if (!user.id) {
        await addUser(
          {
            name: name.trim(),
            email: normalizedEmail,
            team: matchedTeam?.name || team,
            teamId: matchedTeam?.id,
            position,
            role: primaryRoleName,
            avatar: avatarUrl || undefined,
            projectCount: selectedProjectIds.length,
            projectIds: selectedProjectIds,
            isOnline: false,
          },
          selectedRoleIds
        );
      } else {
        await updateUser(
          user.id,
          {
            name: name.trim(),
            email: normalizedEmail,
            team: matchedTeam?.name || team,
            teamId: matchedTeam?.id,
            position,
            role: primaryRoleName,
            avatar: avatarUrl || undefined,
            projectCount: selectedProjectIds.length,
            projectIds: selectedProjectIds,
          },
          selectedRoleIds
        );
      }
      onClose();
    } catch {
      // Keep dialog open on error; toast already displayed by store
    } finally {
      setIsSaving(false);
    }
  };

  const statusColor = user.isOnline ? USER_STATUS_COLORS.Free : USER_STATUS_COLORS.Offline;
  const displayEmail = email.trim()
    ? email.includes('@')
      ? email.trim()
      : `${email.trim()}${emailSuffix}`
    : '-';
  const createdDateStr = user.createdAt ? user.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm select-none">
      <div className="bg-white dark:bg-[#2A2A2A] dark:text-[#F3F3F3] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] p-6 w-[792px] max-w-[95vw] max-h-[92vh] overflow-y-auto relative">
        <button
          type="button"
          disabled={isSaving}
          onClick={() => { if (!isSaving) onClose(); }}
          className="absolute top-3 right-3 text-gray-500 hover:text-black dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <X size={18} />
        </button>

        <div className="grid grid-cols-[360px,360px] gap-6 items-stretch">
          <form onSubmit={handleSave} className="flex flex-col space-y-3">
            <h2 className="text-[16px] font-semibold text-[#1F1F1F] dark:text-[#F3F3F3] mb-1">
              {user.id ? 'Edit User' : 'Add User'}
            </h2>

            <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            <ApexUserCard
              size="lg"
              avatar={avatarUrl}
              name={name || '-'}
              initials={user.initials}
              color={user.color || '#16A34A'}
              position={position}
              email={displayEmail}
              team={team}
              createdAt={createdDateStr}
              statusColor={statusColor}
              statusLabel={user.isOnline ? 'Online' : 'Offline'}
              onAvatarClick={() => avatarInputRef.current?.click()}
              avatarOverlay={
                <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Upload size={11} />
                </span>
              }
            />

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Name</label>
              <ApexTextBox
                value={name}
                onChange={setName}
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Email</label>
              <ApexTextBox
                value={email}
                onChange={setEmail}
                hintSuffix={emailSuffix}
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Team</label>
              <ApexSelect
                value={team}
                onChange={setTeam}
                options={
                  teams.some((t) => t.name === team) || !team
                    ? teams.map((t) => ({ value: t.name, label: t.name }))
                    : [{ value: team, label: team }, ...teams.map((t) => ({ value: t.name, label: t.name }))]
                }
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Position</label>
              <ApexSelect
                value={position}
                onChange={setPosition}
                editable
                options={positionOptions}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#9A9A9A] mb-1">Permission</label>
              <ApexMultiSelect
                values={selectedRoleIds}
                onChange={setSelectedRoleIds}
                placeholder="Select permission..."
                options={roles
                  .filter((r) => {
                    const code = (r.code || r.name).toLowerCase();
                    const isAssignable = isAdminApp()
                      ? true
                      : can('can_manage_admins')
                      ? code !== 'admin_app' && code !== 'adminapp'
                      : code !== 'admin_app' && code !== 'adminapp' && code !== 'admin';
                    return isAssignable || selectedRoleIds.includes(r.id);
                  })
                  .map((r) => {
                    const code = (r.code || r.name).toLowerCase();
                    const isAssignable = isAdminApp()
                      ? true
                      : can('can_manage_admins')
                      ? code !== 'admin_app' && code !== 'adminapp'
                      : code !== 'admin_app' && code !== 'adminapp' && code !== 'admin';
                    return { value: r.id, label: r.name, disabled: !isAssignable };
                  })}
              />
            </div>

            <div className="flex items-center justify-end space-x-2 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => { if (!isSaving) onClose(); }}
                className="px-4 h-[30px] rounded-[4px] border border-[#D4D4D4] dark:border-[#6A6A6A] text-[12px] hover:bg-[#EAEAEA] dark:hover:bg-[#3A3A3A] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <ApexActionButton
                type="submit"
                loading={isSaving}
                disabled={!name.trim() || !email.trim()}
                className="px-4 h-[30px] text-[12px]"
              >
                Save
              </ApexActionButton>
            </div>
          </form>

          {/* Right Column: Projects checklist */}
          <div className="flex flex-col h-full min-h-0">
            <label className="flex items-center space-x-2 mb-2 cursor-pointer">
              <input
                ref={allProjectsCheckRef}
                type="checkbox"
                checked={allVisibleSelected}
                onChange={handleSelectAllProjects}
                className="w-4 h-4 rounded border-gray-400 cursor-pointer"
              />
              <span className="text-[11px] font-medium text-[#9A9A9A]">Projects</span>
            </label>
            <div className="mb-2">
              <ApexTextBox
                value={projectSearch}
                onChange={setProjectSearch}
                isSearch
                hint="Search"
                className="w-full"
              />
            </div>
            <div className="flex-1 overflow-y-auto max-h-[430px] space-y-1">
              {selectableProjects.map((p) => (
                <label key={p.id} className="flex items-center space-x-2.5 text-[12px] py-1 px-1.5 rounded-[4px] hover:bg-[#D0D0D0]/40 dark:hover:bg-[#4E4E4E]/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedProjectIds.includes(p.id)}
                    onChange={() => toggleProject(p.id)}
                    className="w-4 h-4 shrink-0"
                  />
                  <ApexProjectCard
                    size="sm"
                    image={p.image}
                    name={p.name}
                    projectKey={p.key}
                    initials={p.badge}
                    color={p.color || '#16A34A'}
                    className="flex-1"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
