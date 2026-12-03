using APEXApp.Models;
using APEXApp.Supabase.Models;

namespace APEXApp.Functions;

public static class F_Permission
{
    public sealed class RoleGrant
    {
        public Guid Id { get; init; }

        public string Code { get; init; } = "";

        public string Name { get; init; } = "";

        public int SortOrder { get; init; }

        public int Rank { get; init; }

        public bool SeeAll { get; init; }

        public bool SeeTasks { get; init; }

        public bool Interact { get; init; }

        public bool CanAssign { get; init; }

        public bool CanWrite { get; init; }

        public bool CanDelete { get; init; }

        public bool CanSetup { get; init; }

        public bool SeeDeleted { get; init; }

        public bool CanPurge { get; init; }

        public bool CanManageAdmins { get; init; }

        public bool CanApprove { get; init; }

        public bool CanCc { get; init; }

        public bool ShowApproved { get; init; }

        public bool ShowQuota { get; init; }

        public bool ProjectAdd { get; init; }

        public bool ProjectEdit { get; init; }

        public bool ProjectDelete { get; init; }

        public bool UserAdd { get; init; }

        public bool UserEdit { get; init; }

        public bool UserDelete { get; init; }
    }

    private static readonly Dictionary<string, RoleGrant> Grants = new(StringComparer.OrdinalIgnoreCase);

    public static IReadOnlyList<RoleGrant> Roles =>
        Grants.Values.OrderBy(role => role.SortOrder).ThenBy(role => role.Name).ToArray();

    public static void Remember(IEnumerable<APEX_RoleDto> roles)
    {
        Grants.Clear();
        foreach (var role in roles)
        {
            if (string.IsNullOrWhiteSpace(role.Code))
            {
                continue;
            }

            Grants[role.Code] = new RoleGrant
            {
                Id = role.Id,
                Code = role.Code,
                Name = string.IsNullOrWhiteSpace(role.Name) ? NormalizeRole(role.Code) : role.Name,
                SortOrder = role.SortOrder,
                Rank = role.Rank,
                SeeAll = role.SeeAll,
                SeeTasks = role.SeeTasks,
                Interact = role.Interact,
                CanAssign = role.CanAssign,
                CanWrite = role.CanWrite,
                CanDelete = role.CanDelete,
                CanSetup = role.CanSetup,
                SeeDeleted = role.SeeDeleted,
                CanPurge = role.CanPurge,
                CanManageAdmins = role.CanManageAdmins,
                CanApprove = role.CanApprove,
                CanCc = role.CanCc,
                ShowApproved = role.ShowApproved,
                ShowQuota = role.ShowQuota,
                ProjectAdd = role.ProjectAdd,
                ProjectEdit = role.ProjectEdit,
                ProjectDelete = role.ProjectDelete,
                UserAdd = role.UserAdd,
                UserEdit = role.UserEdit,
                UserDelete = role.UserDelete
            };
        }
    }

    public static RoleGrant? Find(string? roleCode)
    {
        var key = NormalizeKey(roleCode);
        return Grants.Values.FirstOrDefault(role => NormalizeKey(role.Code) == key || NormalizeKey(role.Name) == key);
    }

    public static void Apply(APEX_M app, string? roleCode)
    {
        var isAdminApp = IsAdminApp(roleCode);
        if (isAdminApp)
        {
            app.OperatorIsAdminApp = true;
        }

        var grant = Find(roleCode);
        var isAdmin = grant?.CanWrite ?? IsAdmin(roleCode);
        var openSetup = grant?.CanSetup ?? isAdminApp;
        app.CanRead = true;
        app.CanWrite = grant?.CanWrite ?? isAdmin;
        app.CanDelete = grant?.CanDelete ?? isAdmin;
        app.CanAddProject = grant?.ProjectAdd ?? isAdmin;
        app.CanEditProject = grant?.ProjectEdit ?? isAdmin;
        app.CanDeleteProject = grant?.ProjectDelete ?? isAdmin;
        app.CanProjectMenu = app.CanEditProject || app.CanDeleteProject;
        app.CanAddUser = grant?.UserAdd ?? isAdmin;
        app.CanEditUser = grant?.UserEdit ?? isAdmin;
        app.CanDeleteUser = grant?.UserDelete ?? isAdmin;
        app.CanUserMenu = app.CanEditUser || app.CanDeleteUser;
        app.CanSeeAllUsers = grant?.SeeAll ?? isAdmin;
        app.CanSeeAllTasks = grant?.SeeTasks ?? false;
        app.CanInteract = grant?.Interact ?? true;
        app.CanOpenSetup = openSetup;
        app.CanSeeDeletedUsers = grant?.SeeDeleted ?? openSetup;
        app.CanPurge = grant?.CanPurge ?? openSetup;
        app.CanManageAdmins = grant?.CanManageAdmins ?? openSetup;
        if (!openSetup && string.Equals(app.NavKey, "Setup", StringComparison.OrdinalIgnoreCase))
        {
            app.NavKey = "Task";
        }

        F_ThemeColors.SyncThemes(app.Settings.Themes, app.OperatorIsAdminApp);
    }

    public static bool CanEditUser(string? actorRole, APEX_M_UserItem? user)
    {
        if (user is null || !(Find(actorRole)?.UserEdit ?? IsAdmin(actorRole)))
        {
            return false;
        }

        if (IsAdminApp(actorRole))
        {
            return true;
        }

        return !user.IsAdminGroup;
    }

    public static bool CanDeleteUser(string? actorRole, APEX_M_UserItem? user)
    {
        if (user is null || user.IsDeleted || user.IsAdminApp || !(Find(actorRole)?.UserDelete ?? IsAdmin(actorRole)))
        {
            return false;
        }

        if (IsAdminApp(actorRole))
        {
            return true;
        }

        return !user.IsAdminGroup;
    }

    public static bool CanPurgeUser(string? actorRole, APEX_M_UserItem? user)
    {
        if (user is null || !user.IsDeleted || user.IsAdminApp || !(Find(actorRole)?.CanPurge ?? IsAdminApp(actorRole)))
        {
            return false;
        }

        return true;
    }

    public static bool HasUserMenu(string? actorRole, APEX_M_UserItem? user) =>
        CanEditUser(actorRole, user) || CanDeleteUser(actorRole, user) || CanPurgeUser(actorRole, user);

    public static bool IsAdmin(string? roleCode)
    {
        var role = NormalizeKey(roleCode);
        return role is "admin" or "adminapp";
    }

    public static bool IsAdminApp(string? roleCode) => NormalizeKey(roleCode) is "adminapp";

    public static bool IsUser(string? roleCode) => NormalizeRole(roleCode) == "User";

    public static bool CanAssignTask(string? roleCode) =>
        Find(roleCode)?.CanAssign ?? (IsAdmin(roleCode) || NormalizeRole(roleCode) == "Leader");

    public static bool CanDuplicateTask(string? roleCode) =>
        Find(roleCode) is { } grant
            ? grant.Interact && grant.CanAssign
            : !IsUser(roleCode) && (IsAdmin(roleCode) || NormalizeRole(roleCode) == "Leader");

    public static bool CanDeleteTask(
        string? roleCode,
        Guid? currentUserId,
        Guid? assignedById,
        Guid? createById = null,
        bool operatorIsAdminApp = false)
    {
        if (operatorIsAdminApp || IsAdminApp(roleCode) || IsAdmin(roleCode))
        {
            return true;
        }

        if (currentUserId is Guid user && (assignedById == user || createById == user))
        {
            return true;
        }

        return false;
    }

    public static IReadOnlyList<string> AssignableRoles(string? actorRole)
    {
        var names = Roles.Count == 0
            ? ["User", "Assistant", "Leader", "Admin", "AdminApp"]
            : Roles.Select(role => NormalizeRole(role.Code)).ToArray();
        if (IsAdminApp(actorRole))
        {
            return names;
        }

        if (IsAdmin(actorRole))
        {
            return names.Where(role => role != "AdminApp").ToArray();
        }

        return [];
    }

    public static string ToRoleCode(string? role)
    {
        var match = Find(role);
        if (match is not null)
        {
            return match.Code;
        }

        return NormalizeRole(role) switch
        {
            "AdminApp" => "admin_app",
            "Admin" => "admin",
            "Leader" => "leader",
            "Assistant" => "assistant",
            _ => "user"
        };
    }

    public static string NormalizeRole(string? role)
    {
        var value = (role ?? string.Empty).Trim().Replace("_", string.Empty);
        if (value.Equals("adminapp", StringComparison.OrdinalIgnoreCase))
        {
            return "AdminApp";
        }

        if (value.Equals("admin", StringComparison.OrdinalIgnoreCase))
        {
            return "Admin";
        }

        if (value.Equals("leader", StringComparison.OrdinalIgnoreCase))
        {
            return "Leader";
        }

        if (value.Equals("assistant", StringComparison.OrdinalIgnoreCase))
        {
            return "Assistant";
        }

        if (value.Equals("user", StringComparison.OrdinalIgnoreCase))
        {
            return "User";
        }

        return string.IsNullOrWhiteSpace(value) ? "User" : char.ToUpperInvariant(value[0]) + value[1..].ToLowerInvariant();
    }

    public static bool IsAdminGroup(IEnumerable<string?> roles) =>
        DistinctRoles(roles).Any(static role => role is "Admin" or "AdminApp");

    public static bool IsAdminApp(IEnumerable<string?> roles) =>
        DistinctRoles(roles).Any(static role => role is "AdminApp");

    public static int RankOf(string? roleCode)
    {
        var grant = Find(roleCode);
        if (grant is not null && grant.Rank > 0)
        {
            return grant.Rank;
        }

        return NormalizeKey(roleCode) switch
        {
            "adminapp" => 5,
            "admin" => 4,
            "leader" => 3,
            "assistant" => 2,
            _ => 1
        };
    }

    public static int RankOf(IEnumerable<string?> roles) =>
        roles.Select(RankOf).DefaultIfEmpty(1).Max();

    public static bool CanApproveLeave(string? roleCode) =>
        Find(roleCode)?.CanApprove ?? IsAdmin(roleCode);

    public static bool CanCcLeave(string? roleCode) =>
        Find(roleCode)?.CanCc ?? (IsAdmin(roleCode) || NormalizeKey(roleCode) == "leader");

    public static bool CanShowApproved(string? roleCode) =>
        Find(roleCode)?.ShowApproved ?? IsAdmin(roleCode);

    public static bool CanShowQuota(string? roleCode) =>
        Find(roleCode)?.ShowQuota ?? IsAdmin(roleCode);

    public static bool Any(IEnumerable<string?> roles, Func<string?, bool> allow) =>
        roles.Any(role => !string.IsNullOrWhiteSpace(role) && allow(role));

    public static string PrimaryRole(IEnumerable<string?> roles)
    {
        string? best = null;
        var rank = int.MinValue;
        foreach (var role in roles)
        {
            if (string.IsNullOrWhiteSpace(role))
            {
                continue;
            }

            var level = RankOf(role);
            if (level <= rank)
            {
                continue;
            }

            rank = level;
            best = Find(role)?.Code ?? role;
        }

        return string.IsNullOrWhiteSpace(best) ? "user" : best;
    }

    public static IReadOnlyList<string> DistinctRoles(IEnumerable<string?> codes)
    {
        return codes
            .Select(NormalizeRole)
            .Where(static role => !string.IsNullOrWhiteSpace(role))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    private static string NormalizeKey(string? roleCode) =>
        (roleCode ?? string.Empty).Trim().ToLowerInvariant().Replace("_", string.Empty);
}
