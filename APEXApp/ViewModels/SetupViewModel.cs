using System.Collections.ObjectModel;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class SetupViewModel : ObservableObject
{
    private TaskViewModel? _tasks;
    private TaskViewModel? _plan;
    private UserViewModel? _users;
    private List<APEX_TaskTypeDto> _types = [];
    private bool _loaded;
    private bool _syncSettings;

    public SetupViewModel()
    {
        F_AppSetting.Changed += OnAppSettingChanged;
    }
    private string _typeSnapshot = string.Empty;

    [ObservableProperty]
    private APEX_M app = new();

    [ObservableProperty]
    private string setupPage = "Default";

    public bool IsDefault => SetupPage == "Default";

    public bool IsTypes => SetupPage == "Team";

    public bool IsRoles => SetupPage == "Role";

    public bool IsSheet => SetupPage == "Sheet";

    public bool CanEditSheetSetup => F_Permission.IsAdminApp(App.Settings.SelectedRole);

    partial void OnSetupPageChanged(string value)
    {
        OnPropertyChanged(nameof(IsDefault));
        OnPropertyChanged(nameof(IsTypes));
        OnPropertyChanged(nameof(IsRoles));
        OnPropertyChanged(nameof(IsSheet));
        OnPropertyChanged(nameof(IsStatus));
        if (value == "Sheet")
        {
            if (!_sheetLoaded)
            {
                _ = LoadSheetAsync();
            }
        }
        else if (value == "Status")
        {
            if (!_statusLoaded)
            {
                _ = LoadStatusColorsAsync();
            }
        }
    }

    [ObservableProperty]
    private string emailDomain = "@apexscengineering.com";

    [ObservableProperty]
    private bool mailEnabled;

    [ObservableProperty]
    private bool nasEnabled;

    partial void OnMailEnabledChanged(bool value)
    {
        if (!_syncSettings)
        {
            _ = SaveFlagAsync("mail", value);
        }
    }

    partial void OnNasEnabledChanged(bool value)
    {
        if (!_syncSettings)
        {
            _ = SaveFlagAsync("nas", value);
        }
    }

    private void OnAppSettingChanged()
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is null || dispatcher.CheckAccess())
        {
            PullSettings();
            return;
        }

        dispatcher.Invoke(PullSettings);
    }

    private void PullSettings()
    {
        _syncSettings = true;
        MailEnabled = F_AppSetting.MailEnabled;
        NasEnabled = F_AppSetting.NasEnabled;
        EmailDomain = F_AppSetting.EmailDomain;
        _syncSettings = false;
    }

    private async Task SaveFlagAsync(string key, bool value)
    {
        try
        {
            await F_AppSetting.SaveFlagAsync(key, value);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
            PullSettings();
        }
    }

    [ObservableProperty]
    private string newTeamName = string.Empty;

    [ObservableProperty]
    private string teamName = string.Empty;

    [ObservableProperty]
    private string nasPath = string.Empty;

    [ObservableProperty]
    private string typeText = string.Empty;

    [ObservableProperty]
    private APEX_M_TeamEdit? selectedTeam;

    public ObservableCollection<APEX_M_TeamEdit> Teams { get; } = [];

    public ObservableCollection<APEX_M_RoleEdit> Roles { get; } = [];

    [ObservableProperty]
    private string newRoleName = string.Empty;

    [ObservableProperty]
    private int approverRank = 4;

    [ObservableProperty]
    private int ccRank = 3;

    [ObservableProperty]
    private APEX_M_RoleEdit? selectedRole;

    public void Bind(APEX_M model, TaskViewModel tasks, TaskViewModel plan, UserViewModel users)
    {
        App = model;
        _tasks = tasks;
        _plan = plan;
        _users = users;
        model.PropertyChanged += (_, args) =>
        {
            if (args.PropertyName == nameof(APEX_M.NavKey) && model.NavKey == "Setup" && !_loaded)
            {
                _ = LoadAsync(CancellationToken.None);
            }
        };
        model.Settings.PropertyChanged += (_, args) =>
        {
            if (args.PropertyName == nameof(APEX_M_Settings.SelectedRole))
            {
                OnPropertyChanged(nameof(CanEditSheetSetup));
                if (!CanEditSheetSetup && (SetupPage == "Sheet" || SetupPage == "Status"))
                {
                    SetupPage = "Default";
                }
            }
        };
    }

    public void Live(F_LiveHit hit)
    {
        if (!_loaded)
        {
            return;
        }

        if (hit.Table == "APEX_Team")
        {
            ApplyTeam(hit);
            return;
        }

        if (hit.Table == "APEX_Task_Type")
        {
            ApplyType(hit);
            return;
        }

        if (hit.Table is "APEX_Role" or "APEX_User_Role")
        {
            _ = ReloadRolesAsync(CancellationToken.None);
        }
    }

    [RelayCommand]
    private void ShowDefault() => SetupPage = "Default";

    [RelayCommand]
    private void ShowTypes() => SetupPage = "Team";

    [RelayCommand]
    private void ShowRoles() => SetupPage = "Role";

    partial void OnSelectedTeamChanged(APEX_M_TeamEdit? value)
    {
        foreach (var team in Teams)
        {
            team.IsCurrent = team == value;
        }

        FillTeam(value);
    }

    [RelayCommand]
    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        try
        {
            await F_AppSetting.LoadAsync(cancellationToken);
            PullSettings();
            var teams = await F_Supabase.GetTeamsAsync(cancellationToken);
            _types = (await F_Supabase.GetTaskTypesAsync(cancellationToken)).ToList();
            var keep = SelectedTeam?.Id;
            Teams.Clear();
            foreach (var team in teams)
            {
                Teams.Add(new APEX_M_TeamEdit
                {
                    Id = team.Id,
                    Name = team.Name ?? string.Empty,
                    Original = team.Name ?? string.Empty,
                    NasPath = team.NasPath ?? string.Empty
                });
            }

            SelectedTeam = Teams.FirstOrDefault(item => item.Id == keep) ?? Teams.FirstOrDefault();
            FillTeam(SelectedTeam);
            var roles = await F_Supabase.GetRolesAsync(cancellationToken);
            F_Permission.Remember(roles);
            var keepRole = SelectedRole?.Id;
            Roles.Clear();
            foreach (var role in roles.OrderBy(item => item.Name))
            {
                Roles.Add(new APEX_M_RoleEdit
                {
                    Id = role.Id,
                    Code = role.Code ?? string.Empty,
                    Name = string.IsNullOrWhiteSpace(role.Name) ? F_Permission.NormalizeRole(role.Code) : role.Name,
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
                });
            }

            SelectedRole = Roles.FirstOrDefault(item => item.Id == keepRole) ?? Roles.FirstOrDefault();
            ApproverRank = F_AppSetting.LeaveApproverRank;
            CcRank = F_AppSetting.LeaveCcRank;
            if (!string.IsNullOrWhiteSpace(App.Settings.SelectedRole))
            {
                F_Permission.Apply(App, App.Settings.SelectedRole);
            }

            _loaded = true;
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private void SelectTeam(APEX_M_TeamEdit? team) => SelectedTeam = team;

    private void FillTeam(APEX_M_TeamEdit? team)
    {
        TeamName = team?.Name ?? string.Empty;
        NasPath = team?.NasPath ?? string.Empty;
        TypeText = team is null
            ? string.Empty
            : string.Join(
                Environment.NewLine,
                _types.Where(item => item.TeamId == team.Id)
                    .OrderBy(item => item.Sort)
                    .ThenBy(item => item.Name)
                    .Select(item => item.Name?.Trim())
                    .Where(name => !string.IsNullOrWhiteSpace(name)));
        _typeSnapshot = TypeText;
    }

    private void ApplyTeam(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEX_TeamDto>(hit.Record);
        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            var id = dto?.Id ?? Guid.Empty;
            var gone = Teams.FirstOrDefault(item => item.Id == id);
            if (gone is null)
            {
                return;
            }

            Teams.Remove(gone);
            if (SelectedTeam == gone)
            {
                SelectedTeam = Teams.FirstOrDefault();
            }

            return;
        }

        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var name = dto.Name?.Trim() ?? string.Empty;
        var item = Teams.FirstOrDefault(team => team.Id == dto.Id);
        if (item is null)
        {
            item = new APEX_M_TeamEdit { Id = dto.Id, Name = name, Original = name, NasPath = dto.NasPath ?? string.Empty };
            Teams.Add(item);
            SelectedTeam ??= item;
            return;
        }

        var previous = item.Original;
        item.Name = name;
        item.Original = name;
        item.NasPath = dto.NasPath ?? string.Empty;
        if (SelectedTeam == item && string.Equals(TeamName, previous, StringComparison.Ordinal))
        {
            TeamName = name;
            NasPath = item.NasPath;
        }

        RenameUsers(previous, name);
    }

    private void ApplyType(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEX_TaskTypeDto>(hit.Record);
        if (dto is null)
        {
            return;
        }

        _types.RemoveAll(item => item.Id == dto.Id);
        if (!string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            _types.Add(dto);
        }

        if (SelectedTeam is not null && dto.TeamId == SelectedTeam.Id && TypeText == _typeSnapshot)
        {
            FillTeam(SelectedTeam);
        }
    }

    private void RenameUsers(string previous, string name)
    {
        if (_users is null || string.Equals(previous, name, StringComparison.Ordinal) || previous.Length == 0)
        {
            return;
        }

        foreach (var user in _users.Model.Users.Where(user =>
            string.Equals(user.Team, previous, StringComparison.OrdinalIgnoreCase)))
        {
            user.Team = name;
        }

        _users.RefreshGroups();
    }

    [RelayCommand]
    private async Task SaveDefaultAsync(CancellationToken cancellationToken)
    {
        try
        {
            var next = NormalizeDomain(EmailDomain);
            var current = F_AppSetting.EmailDomain;
            if (!string.Equals(next, current, StringComparison.OrdinalIgnoreCase))
            {
                var answer = System.Windows.MessageBox.Show(
                    string.Format(F_Lang.Get("L.ChangeDomain"), current, next),
                    F_Lang.Get("L.EmailDomain"),
                    System.Windows.MessageBoxButton.OKCancel,
                    System.Windows.MessageBoxImage.Warning);
                if (answer != System.Windows.MessageBoxResult.OK)
                {
                    EmailDomain = current;
                    return;
                }

                await RewriteEmailsAsync(current, next, cancellationToken);
            }

            await F_AppSetting.SaveAsync(F_AppSetting.NasPath, next, cancellationToken);
            EmailDomain = F_AppSetting.EmailDomain;
            _users?.RematchAccount();
            F_Toast.Push(App, "Saved");
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private static string NormalizeDomain(string value)
    {
        var domain = value.Trim();
        if (domain.Length > 0 && !domain.StartsWith('@'))
        {
            domain = "@" + domain;
        }

        return domain.Length == 0 ? "@apexscengineering.com" : domain;
    }

    private async Task RewriteEmailsAsync(string fromDomain, string toDomain, CancellationToken cancellationToken)
    {
        if (_users is null)
        {
            return;
        }

        foreach (var user in _users.Model.Users.ToList())
        {
            var email = user.Email?.Trim();
            if (string.IsNullOrWhiteSpace(email)
                || !email.EndsWith(fromDomain, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var local = email[..^fromDomain.Length];
            var next = local + toDomain;
            await F_Supabase.PatchUserAsync(user.Id, new { email = next }, cancellationToken);
            user.Email = next;
            var taskUser = _tasks?.Model.Users.FirstOrDefault(item => item.Id == user.Id);
            if (taskUser is not null)
            {
                taskUser.Email = next;
            }

            var planUser = _plan?.Model.Users.FirstOrDefault(item => item.Id == user.Id);
            if (planUser is not null)
            {
                planUser.Email = next;
            }
        }
    }

    [RelayCommand]
    private async Task AddTeamAsync(CancellationToken cancellationToken)
    {
        var name = NewTeamName.Trim();
        if (name.Length == 0)
        {
            F_Toast.Push(App, "Enter a team name");
            return;
        }

        try
        {
            var id = await F_Supabase.EnsureTeamAsync(name, cancellationToken);
            NewTeamName = string.Empty;
            await LoadAsync(cancellationToken);
            SelectedTeam = Teams.FirstOrDefault(item => item.Id == id) ?? SelectedTeam;
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task SaveTeamAsync(CancellationToken cancellationToken)
    {
        var team = SelectedTeam;
        if (team is null)
        {
            return;
        }

        var name = TeamName.Trim();
        if (name.Length == 0)
        {
            F_Toast.Push(App, "Team name is empty");
            return;
        }

        try
        {
            await F_Supabase.PatchTeamAsync(team.Id, new { name, nas_path = NasPath.Trim() }, cancellationToken);
            RenameUsers(team.Original, name);

            team.Original = name;
            team.Name = name;
            team.NasPath = NasPath.Trim();
            var lines = TypeText
                .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
                .Select(line => line.Trim())
                .Where(line => line.Length > 0)
                .ToList();
            var existing = _types.Where(item => item.TeamId == team.Id).ToList();
            var used = new HashSet<Guid>();
            for (var index = 0; index < lines.Count; index++)
            {
                var match = existing.FirstOrDefault(item =>
                    !used.Contains(item.Id)
                    && string.Equals(item.Name?.Trim(), lines[index], StringComparison.OrdinalIgnoreCase));
                if (match is null)
                {
                    await F_Supabase.InsertTaskTypeAsync(new
                    {
                        name = lines[index],
                        team = name,
                        team_id = team.Id,
                        sort = index + 1
                    }, cancellationToken);
                }
                else
                {
                    used.Add(match.Id);
                    await F_Supabase.PatchTaskTypeAsync(match.Id, new
                    {
                        name = lines[index],
                        team = name,
                        team_id = team.Id,
                        sort = index + 1
                    }, cancellationToken);
                }
            }

            foreach (var extra in existing.Where(item => !used.Contains(item.Id)))
            {
                await F_Supabase.DeleteTaskTypeAsync(extra.Id, cancellationToken);
            }

            await ReloadTypesAsync(cancellationToken);
            await LoadAsync(cancellationToken);
            F_Toast.Push(App, "Team saved");
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [ObservableProperty]
    private bool isDeleteOpen;

    [RelayCommand]
    private void AskDeleteTeam()
    {
        if (SelectedTeam is not null)
        {
            IsDeleteOpen = true;
        }
    }

    [RelayCommand]
    private void CancelDeleteTeam() => IsDeleteOpen = false;

    [RelayCommand]
    private async Task DeleteTeamAsync(CancellationToken cancellationToken)
    {
        var team = SelectedTeam;
        if (team is null)
        {
            IsDeleteOpen = false;
            return;
        }

        try
        {
            foreach (var type in _types.Where(item => item.TeamId == team.Id).ToList())
            {
                await F_Supabase.DeleteTaskTypeAsync(type.Id, cancellationToken);
            }

            if (_users is not null)
            {
                foreach (var user in _users.Model.Users.Where(user =>
                    string.Equals(user.Team, team.Original, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(user.Team, team.Name, StringComparison.OrdinalIgnoreCase)).ToList())
                {
                    user.Team = "-";
                    await F_Supabase.PatchUserAsync(user.Id, new { team = "-", team_id = (Guid?)null }, cancellationToken);
                }

                _users.RefreshGroups();
            }

            await F_Supabase.DeleteTeamAsync(team.Id, cancellationToken);
            Teams.Remove(team);
            SelectedTeam = Teams.FirstOrDefault();
            IsDeleteOpen = false;
            await ReloadTypesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    public ObservableCollection<APEX_M_GrantItem> CommonGrants { get; } = [];

    public ObservableCollection<APEX_M_GrantGroup> GrantGroups { get; } = [];

    partial void OnSelectedRoleChanged(APEX_M_RoleEdit? value)
    {
        foreach (var role in Roles)
        {
            role.IsCurrent = role == value;
        }

        if (value is null)
        {
            CommonGrants.Clear();
            GrantGroups.Clear();
            SelectedGrant = null;
            return;
        }

        var keep = SelectedGrant?.Title;
        BuildGrants(value);
        SelectedGrant = GrantGroups.FirstOrDefault(group => group.Title == keep) ?? GrantGroups.FirstOrDefault();
    }

    [ObservableProperty]
    private APEX_M_GrantGroup? selectedGrant;

    partial void OnSelectedGrantChanged(APEX_M_GrantGroup? value)
    {
        foreach (var group in GrantGroups)
        {
            group.IsCurrent = group == value;
        }
    }

    [RelayCommand]
    private void SelectGrant(APEX_M_GrantGroup? group) => SelectedGrant = group;

    private void BuildGrants(APEX_M_RoleEdit role)
    {
        CommonGrants.Clear();
        GrantGroups.Clear();
        CommonGrants.Add(Item(F_Lang.Get("L.Interact"), role.Interact, value => role.Interact = value));
        GrantGroups.Add(MakeGroup(F_Lang.Get("L.Setup"), [
            Item(F_Lang.Get("L.Setup"), role.CanSetup, value => role.CanSetup = value),
            Item(F_Lang.Get("L.SeeDeleted"), role.SeeDeleted, value => role.SeeDeleted = value),
            Item(F_Lang.Get("L.DeletePermanently"), role.CanPurge, value => role.CanPurge = value),
            Item(F_Lang.Get("L.ManageAdmins"), role.CanManageAdmins, value => role.CanManageAdmins = value)
        ]));
        GrantGroups.Add(MakeGroup(F_Lang.Get("L.Task"), [
            Item(F_Lang.Get("L.SeeAllTasks"), role.SeeTasks, value => role.SeeTasks = value),
            Item(F_Lang.Get("L.Assign"), role.CanAssign, value => role.CanAssign = value)
        ]));
        GrantGroups.Add(MakeGroup(F_Lang.Get("L.Project"), [
            Item(F_Lang.Get("L.Add"), role.ProjectAdd, value => role.ProjectAdd = value),
            Item(F_Lang.Get("L.Edit"), role.ProjectEdit, value => role.ProjectEdit = value),
            Item(F_Lang.Get("L.Delete"), role.ProjectDelete, value => role.ProjectDelete = value)
        ]));
        GrantGroups.Add(MakeGroup(F_Lang.Get("L.User"), [
            Item(F_Lang.Get("L.SeeAllUsers"), role.SeeAll, value => role.SeeAll = value),
            Item(F_Lang.Get("L.Add"), role.UserAdd, value => role.UserAdd = value),
            Item(F_Lang.Get("L.Edit"), role.UserEdit, value => role.UserEdit = value),
            Item(F_Lang.Get("L.Delete"), role.UserDelete, value => role.UserDelete = value)
        ]));
        GrantGroups.Add(MakeGroup(F_Lang.Get("L.Leave"), [
            Item(F_Lang.Get("L.Approver"), role.CanApprove, value => role.CanApprove = value),
            Item(F_Lang.Get("L.Cc"), role.CanCc, value => role.CanCc = value),
            Item(F_Lang.Get("L.ShowApproved"), role.ShowApproved, value => role.ShowApproved = value),
            Item(F_Lang.Get("L.LeaveQuota"), role.ShowQuota, value => role.ShowQuota = value)
        ]));
    }

    private static APEX_M_GrantItem Item(string label, bool on, Action<bool> apply) =>
        new() { Label = label, IsOn = on, Apply = apply };

    private static APEX_M_GrantGroup MakeGroup(string title, APEX_M_GrantItem[] items)
    {
        var group = new APEX_M_GrantGroup { Title = title };
        foreach (var item in items)
        {
            item.Group = group;
            group.Items.Add(item);
        }

        return group;
    }

    [RelayCommand]
    private void SelectRole(APEX_M_RoleEdit? role) => SelectedRole = role;

    [RelayCommand]
    private async Task AddRoleAsync(CancellationToken cancellationToken)
    {
        var name = NewRoleName.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            F_Toast.Push(App, "Enter a role name");
            return;
        }

        var code = name.ToLowerInvariant().Replace(' ', '_');
        if (Roles.Any(role => string.Equals(role.Code, code, StringComparison.OrdinalIgnoreCase)))
        {
            F_Toast.Push(App, "Role already exists");
            return;
        }

        try
        {
            await F_Supabase.InsertRoleAsync(new
            {
                code,
                name,
                sort_order = Roles.Count + 1,
                rank = 1,
                see_all = false,
                see_tasks = false,
                interact = true,
                can_assign = false,
                can_write = false,
                can_delete = false,
                can_setup = false
            }, cancellationToken);
            NewRoleName = string.Empty;
            await ReloadRolesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task SaveRoleAsync(CancellationToken cancellationToken)
    {
        var role = SelectedRole;
        if (role is null)
        {
            return;
        }

        try
        {
            await F_Supabase.PatchRoleAsync(role.Id, new
            {
                name = role.Name.Trim(),
                see_all = role.SeeAll,
                see_tasks = role.SeeTasks,
                interact = role.Interact,
                can_assign = role.CanAssign,
                can_write = role.CanWrite,
                can_delete = role.CanDelete,
                can_setup = role.CanSetup,
                see_deleted = role.SeeDeleted,
                can_purge = role.CanPurge,
                can_manage_admins = role.CanManageAdmins,
                can_approve = role.CanApprove,
                can_cc = role.CanCc,
                show_approved = role.ShowApproved,
                show_quota = role.ShowQuota,
                project_add = role.ProjectAdd,
                project_edit = role.ProjectEdit,
                project_delete = role.ProjectDelete,
                user_add = role.UserAdd,
                user_edit = role.UserEdit,
                user_delete = role.UserDelete
            }, cancellationToken);
            await ReloadRolesAsync(cancellationToken);
            F_Toast.Push(App, "Saved");
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task DeleteRoleAsync(CancellationToken cancellationToken)
    {
        var role = SelectedRole;
        if (role is null)
        {
            return;
        }

        if (string.Equals(role.Code, "admin_app", StringComparison.OrdinalIgnoreCase))
        {
            F_Toast.Push(App, "AdminApp cannot be deleted");
            return;
        }

        var label = F_Permission.NormalizeRole(role.Code);
        if (_users?.Model.Users.Any(user => user.Roles.Contains(label) || string.Equals(user.UserRole, role.Code, StringComparison.OrdinalIgnoreCase)) == true)
        {
            F_Toast.Push(App, "Role is still assigned to a user");
            return;
        }

        try
        {
            await F_Supabase.DeleteRoleAsync(role.Id, cancellationToken);
            await ReloadRolesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task ReloadRolesAsync(CancellationToken cancellationToken)
    {
        var roles = await F_Supabase.GetRolesAsync(cancellationToken);
        F_Permission.Remember(roles);
        var keep = SelectedRole?.Id;
        Roles.Clear();
        foreach (var role in roles.OrderBy(item => item.Name))
        {
            Roles.Add(new APEX_M_RoleEdit
            {
                Id = role.Id,
                Code = role.Code ?? string.Empty,
                Name = string.IsNullOrWhiteSpace(role.Name) ? F_Permission.NormalizeRole(role.Code) : role.Name,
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
            });
        }

        SelectedRole = Roles.FirstOrDefault(item => item.Id == keep) ?? Roles.FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(App.Settings.SelectedRole))
        {
            F_Permission.Apply(App, App.Settings.SelectedRole);
        }
    }

    private async Task ReloadTypesAsync(CancellationToken cancellationToken)
    {
        if (_tasks is not null)
        {
            await _tasks.LoadTaskTypesAsync(cancellationToken);
        }

        if (_plan is not null)
        {
            await _plan.LoadTaskTypesAsync(cancellationToken);
        }
    }
}

public partial class APEX_M_TeamEdit : ObservableObject
{
    public Guid Id { get; set; }

    [ObservableProperty]
    private string name = string.Empty;

    public string Original { get; set; } = string.Empty;

    public string NasPath { get; set; } = string.Empty;

    [ObservableProperty]
    private bool isCurrent;
}

public partial class APEX_M_RoleEdit : ObservableObject
{
    public Guid Id { get; set; }

    public string Code { get; set; } = string.Empty;

    [ObservableProperty]
    private string name = string.Empty;

    [ObservableProperty]
    private int rank = 1;

    [ObservableProperty]
    private bool seeAll;

    [ObservableProperty]
    private bool seeTasks;

    [ObservableProperty]
    private bool interact = true;

    [ObservableProperty]
    private bool canAssign;

    [ObservableProperty]
    private bool canWrite;

    [ObservableProperty]
    private bool canDelete;

    [ObservableProperty]
    private bool canSetup;

    [ObservableProperty]
    private bool seeDeleted;

    [ObservableProperty]
    private bool canPurge;

    [ObservableProperty]
    private bool canManageAdmins;

    [ObservableProperty]
    private bool canApprove;

    [ObservableProperty]
    private bool canCc;

    [ObservableProperty]
    private bool showApproved;

    [ObservableProperty]
    private bool showQuota;

    [ObservableProperty]
    private bool projectAdd;

    [ObservableProperty]
    private bool projectEdit;

    [ObservableProperty]
    private bool projectDelete;

    [ObservableProperty]
    private bool userAdd;

    [ObservableProperty]
    private bool userEdit;

    [ObservableProperty]
    private bool userDelete;

    [ObservableProperty]
    private bool isCurrent;
}

public partial class APEX_M_GrantItem : ObservableObject
{
    public string Label { get; init; } = "";

    public Action<bool>? Apply { get; init; }

    public APEX_M_GrantGroup? Group { get; set; }

    [ObservableProperty]
    private bool isOn;

    partial void OnIsOnChanged(bool value)
    {
        Apply?.Invoke(value);
        Group?.Refresh();
    }
}

public partial class APEX_M_GrantGroup : ObservableObject
{
    private bool _sync;

    public string Title { get; init; } = "";

    public ObservableCollection<APEX_M_GrantItem> Items { get; } = [];

    [ObservableProperty]
    private bool isCurrent;

    [ObservableProperty]
    private bool isOn;

    partial void OnIsOnChanged(bool value)
    {
        if (_sync)
        {
            return;
        }

        _sync = true;
        foreach (var item in Items)
        {
            if (item.IsOn != value)
            {
                item.IsOn = value;
            }
        }

        _sync = false;
    }

    public void Refresh()
    {
        if (_sync)
        {
            return;
        }

        _sync = true;
        IsOn = Items.Count > 0 && Items.All(item => item.IsOn);
        _sync = false;
    }
}
