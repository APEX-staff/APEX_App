using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Windows.Data;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class UserViewModel : ObservableObject
{
    private Dictionary<string, Guid> _roleIdByCode = new(StringComparer.OrdinalIgnoreCase);

    private List<string> _teamNames = [];

    [ObservableProperty]
    private APEX_M_User model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public ListCollectionView UsersView { get; private set; }

    public ListCollectionView UsersGridView { get; private set; }

    public ObservableCollection<APEX_M_ProjectPick> ProjectPicks { get; } = [];

    [ObservableProperty]
    private bool? allChecked;

    public ListCollectionView ProjectPickView { get; }

    [ObservableProperty]
    private string projectSearch = "";

    public Action? ProjectsChanged { get; set; }

    public Action<APEX_M_UserItem>? UserChanged { get; set; }

    private readonly Dictionary<Guid, HashSet<Guid>> _userProjects = [];

    public UserViewModel()
    {
        UsersView = CreateUsersView(Model);
        UsersGridView = CreateUsersView(Model);
        ProjectPickView = CreateProjectPickView();
        HookModel(null, Model);
        HookApp(null, App);
        F_Presence.Changed += ApplyDots;
    }

    public void Bind(APEX_M app, APEX_M_User model)
    {
        App = app;
        Model = model;
    }

    partial void OnModelChanged(APEX_M_User? oldValue, APEX_M_User newValue)
    {
        HookModel(oldValue, newValue);
        UsersView = CreateUsersView(newValue);
        UsersGridView = CreateUsersView(newValue);
        OnPropertyChanged(nameof(UsersView));
        OnPropertyChanged(nameof(UsersGridView));
        SaveUserCommand.NotifyCanExecuteChanged();
    }

    partial void OnAppChanged(APEX_M? oldValue, APEX_M newValue) => HookApp(oldValue, newValue);

    private bool _forceRefresh;

    [RelayCommand]
    private async Task RefreshAsync(CancellationToken cancellationToken)
    {
        _forceRefresh = true;
        await LoadAsync(cancellationToken);
    }

    [RelayCommand]
    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        if (!_forceRefresh && Model.Users.Count > 0 && App.Settings.Accounts.Count > 0)
        {
            return;
        }

        _forceRefresh = false;
        Model.IsBusy = true;
        Model.Error = null;
        try
        {
            var usersTask = F_Supabase.GetUsersAsync(cancellationToken);
            var rolesTask = F_Supabase.GetRolesAsync(cancellationToken);
            var userRolesTask = F_Supabase.GetUserRolesAsync(cancellationToken);
            var teamsTask = F_Supabase.GetTeamsAsync(cancellationToken);
            var activeTasksTask = F_Supabase.GetActiveTasksAsync(cancellationToken);
            await Task.WhenAll(usersTask, rolesTask, userRolesTask, teamsTask, activeTasksTask);
            foreach (var at in activeTasksTask.Result)
            {
                F_Presence.TrackTask(at.Id, at.AssignedToId ?? Guid.Empty, at.Status, string.Equals(at.Layout, "delete", StringComparison.OrdinalIgnoreCase));
            }
            _teamNames = teamsTask.Result
                .Select(team => team.Name?.Trim())
                .Where(name => !string.IsNullOrWhiteSpace(name))
                .Select(name => name!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(name => name)
                .ToList();

            var roleById = rolesTask.Result
                .GroupBy(role => role.Id)
                .ToDictionary(group => group.Key, group => group.First().Code ?? string.Empty);
            _roleIdByCode = rolesTask.Result
                .Where(role => !string.IsNullOrWhiteSpace(role.Code))
                .GroupBy(role => role.Code!, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(group => group.Key, group => group.First().Id, StringComparer.OrdinalIgnoreCase);
            F_Permission.Remember(rolesTask.Result);
            if (!string.IsNullOrWhiteSpace(App.Settings.SelectedRole))
            {
                F_Permission.Apply(App, App.Settings.SelectedRole);
            }
            var rolesByUser = userRolesTask.Result
                .GroupBy(link => link.UserId)
                .ToDictionary(
                    group => group.Key,
                    group => group
                        .Select(link => roleById.GetValueOrDefault(link.RoleId))
                        .ToArray());

            var items = new List<APEX_M_UserItem>();
            var mapped = new List<APEX_M_UserItem>();
            var white = App.BackgroundsWhiteText;
            foreach (var dto in usersTask.Result)
            {
                var index = dto.Id.GetHashCode();
                var item = new APEX_M_UserItem
                {
                    Id = dto.Id,
                    Name = dto.Name,
                    Email = dto.Email?.Trim(),
                    Team = string.IsNullOrWhiteSpace(dto.Team) ? "-" : dto.Team.Trim(),
                    Position = dto.Position,
                    Location = dto.Location,
                    UserRole = dto.UserRole,
                    Layout = dto.Layout,
                    CreatedAt = dto.CreatedAt,
                    Image = dto.Image,
                    HasImage = F_Image.HasContent(dto.Image),
                    Initials = F_NameKey.FromName(dto.Name),
                    AvatarBackground = F_Color.PickWhite(white, index),
                    AvatarForeground = System.Windows.Media.Brushes.White,
                    Status = F_Presence.Resolve(
                        dto.Id,
                        false,
                        false,
                        dto.Layout)
                };
                foreach (var role in F_Permission.DistinctRoles(
                    (rolesByUser.GetValueOrDefault(dto.Id) ?? []).Append(dto.UserRole)))
                {
                    item.Roles.Add(role);
                }

                ApplyRoleFlags(item);
                mapped.Add(item);
                if (!IsAustralia(dto.Location))
                {
                    items.Add(item);
                }
            }

            FillSwitchAccounts(mapped);
            Model.Users.Clear();
            foreach (var item in items)
            {
                Model.Users.Add(item);
            }

            ApplyDots();
            RefreshUserMenus();
            NotifyPermissionCommands();
            RefreshUsers();
            await LoadProjectUsersAsync(cancellationToken);
            _ = BindWeekTimesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.GetBaseException().Message);
        }
        finally
        {
            Model.IsBusy = false;
        }
    }

    private async Task BindWeekTimesAsync(CancellationToken cancellationToken)
    {
        var today = DateTime.Today;
        var start = today.AddDays(-(int)today.DayOfWeek + (int)DayOfWeek.Monday);
        if (today.DayOfWeek == DayOfWeek.Sunday)
        {
            start = today.AddDays(-6);
        }

        IReadOnlyList<APEXApp.Supabase.Models.APEX_UserTimeDto> rows;
        try
        {
            rows = await F_Supabase.GetUserTimesAsync(start, start.AddDays(7), cancellationToken);
        }
        catch
        {
            return;
        }

        var byUser = rows.GroupBy(row => row.UserId).ToDictionary(group => group.Key, group => group.ToList());
        foreach (var user in Model.Users)
        {
            if (!byUser.TryGetValue(user.Id, out var days) || days.Count == 0)
            {
                user.WeekTimeTip = null;
                continue;
            }

            user.WeekTimeTip = string.Join(Environment.NewLine, days
                .OrderBy(day => day.Day)
                .Select(day =>
                    day.Day.ToString("dd/MM/yyyy")
                    + " Start: " + (day.FirstOn?.LocalDateTime.ToString("HH:mm") ?? "-")
                    + " - End: " + (day.LastOff?.LocalDateTime.ToString("HH:mm") ?? "-")));
        }
    }

    [RelayCommand(CanExecute = nameof(CanAdd))]
    private void AddUser()
    {
        OpenForm(null);
    }

    [RelayCommand(CanExecute = nameof(CanExecuteEdit))]
    private void EditUser(APEX_M_UserItem? user)
    {
        if (!CanExecuteEdit(user) || user is null)
        {
            return;
        }

        OpenForm(user);
    }

    [RelayCommand(CanExecute = nameof(CanSave))]
    private async Task SaveUserAsync(CancellationToken cancellationToken)
    {
        var form = Model.Dialog.Form;
        var name = form.Name?.Trim() ?? string.Empty;
        var email = form.Email?.Trim() ?? string.Empty;
        form.Name = name;
        form.Email = email;
        form.Team = string.IsNullOrWhiteSpace(form.Team) ? "-" : form.Team.Trim();
        form.Initials = F_NameKey.FromName(form.Name);
        ApplySelectedRoles(form);

        var editId = Model.Dialog.IsEdit && Model.Dialog.EditTarget is { } editTarget ? editTarget.Id : Guid.Empty;


        var existingUsers = Model.Users
            .Where(u => !string.Equals(u.Layout, "delete", StringComparison.OrdinalIgnoreCase)
                     && (!Model.Dialog.IsEdit || u.Id != editId))
            .ToList();

        if (existingUsers.Any(u => string.Equals(u.Email?.Trim(), email, StringComparison.OrdinalIgnoreCase)))
        {
            F_Toast.Push(App, $"Email '{email}' already exists.");
            return;
        }

        if (existingUsers.Any(u => string.Equals(u.Name?.Trim(), name, StringComparison.OrdinalIgnoreCase)))
        {
            F_Toast.Push(App, $"User Name '{name}' already exists.");
            return;
        }

        try
        {
            if (form.Id == Guid.Empty)
            {
                form.Id = Guid.NewGuid();
            }

            form.Image = await F_Supabase.PutStorageAsync(
                F_Supabase.BucketUser,
                form.Id.ToString("N") + "/avatar.png",
                form.Image,
                cancellationToken);
            form.HasImage = F_Image.HasContent(form.Image);
            if (Model.Dialog.IsEdit && Model.Dialog.EditTarget is { } target)
            {
                target.IsRowBusy = true;
                try
                {
                    ApplyForm(form, target);
                    var teamId = await F_Supabase.EnsureTeamAsync(target.Team, cancellationToken);
                    await F_Supabase.PatchUserAsync(target.Id, UserPayload(target, false, teamId), cancellationToken);
                    await SaveRoleAsync(target, cancellationToken);
                    UserChanged?.Invoke(target);
                }
                finally
                {
                    target.IsRowBusy = false;
                }
            }
            else
            {
                form.CreatedAt = DateTimeOffset.Now;
                form.AvatarBackground = F_Color.PickWhite(App.BackgroundsWhiteText, form.Id.GetHashCode());
                form.AvatarForeground = System.Windows.Media.Brushes.White;
                var teamId = await F_Supabase.EnsureTeamAsync(form.Team, cancellationToken);
                await F_Supabase.InsertUserAsync(UserPayload(form, true, teamId), cancellationToken);
                await SaveRoleAsync(form, cancellationToken);
                Model.Users.Add(form);
                UserChanged?.Invoke(form);
            }

            var chosenProjects = ProjectPicks.Where(pick => pick.IsChecked).Select(pick => pick.Project.Id).ToArray();
            await F_Supabase.ReplaceUserProjectsAsync(form.Id, chosenProjects, cancellationToken);
            var projectIdsSet = chosenProjects.ToHashSet();
            _userProjects[form.Id] = projectIdsSet;
            var projectCards = ProjectCards(form.Id).ToArray();
            form.SetProjects(projectCards);
            if (Model.Dialog.EditTarget is { } edited)
            {
                edited.SetProjects(projectCards);
            }

            ProjectsChanged?.Invoke();
            CloseForm();
            RefreshUsers();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private void CloseForm()
    {
        Model.Dialog.IsFormOpen = false;
        Model.Dialog.EditTarget = null;
        foreach (var option in Model.Dialog.RoleOptions)
        {
            option.PropertyChanged -= OnRoleOptionChanged;
        }
    }

    [RelayCommand(CanExecute = nameof(CanExecuteDelete))]
    private void DeleteUser(APEX_M_UserItem? user)
    {
        if (!CanExecuteDelete(user) || user is null)
        {
            return;
        }

        Model.Dialog.IsFormOpen = false;
        Model.Dialog.DeleteTarget = user;
        Model.Dialog.IsDeleteOpen = true;
        ConfirmDeleteCommand.NotifyCanExecuteChanged();
    }

    [RelayCommand(CanExecute = nameof(CanExecutePurge))]
    private void PurgeUser(APEX_M_UserItem? user)
    {
        if (!CanExecutePurge(user) || user is null)
        {
            return;
        }

        Model.Dialog.IsFormOpen = false;
        Model.Dialog.DeleteTarget = user;
        Model.Dialog.IsDeleteOpen = true;
        ConfirmDeleteCommand.NotifyCanExecuteChanged();
    }

    [RelayCommand(CanExecute = nameof(CanConfirmDelete))]
    private async Task ConfirmDeleteAsync(CancellationToken cancellationToken)
    {
        if (Model.Dialog.DeleteTarget is not { } user)
        {
            return;
        }

        try
        {
            user.IsRowBusy = true;
            if (user.IsDeleted)
            {
                if (!F_Permission.CanPurgeUser(App.Settings.SelectedRole, user))
                {
                    return;
                }

                await F_Supabase.DeleteUserAsync(user.Id, cancellationToken);
                Model.Users.Remove(user);
            }
            else
            {
                if (!F_Permission.CanDeleteUser(App.Settings.SelectedRole, user))
                {
                    return;
                }

                user.Layout = "delete";
                user.Status = APEX_M_UserStatus.Delete;
                await F_Supabase.PatchUserAsync(user.Id, new Dictionary<string, object?>
                {
                    ["layout"] = "delete",
                    ["update_by_id"] = App.CurrentUser?.Id
                }, cancellationToken);
            }

            CloseDelete();
            RefreshUsers();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            user.IsRowBusy = false;
        }
    }

    [RelayCommand]
    private void CloseDelete()
    {
        Model.Dialog.IsDeleteOpen = false;
        Model.Dialog.DeleteTarget = null;
    }

    private bool CanAdd() => App.CanAddUser;

    private bool CanExecuteEdit(APEX_M_UserItem? user) =>
        F_Permission.CanEditUser(App.Settings.SelectedRole, user);

    private bool CanExecuteDelete(APEX_M_UserItem? user) =>
        F_Permission.CanDeleteUser(App.Settings.SelectedRole, user);

    private bool CanExecutePurge(APEX_M_UserItem? user) =>
        F_Permission.CanPurgeUser(App.Settings.SelectedRole, user);

    private bool CanSave() =>
        (Model.Dialog.IsEdit ? App.CanEditUser : App.CanAddUser)
        && !string.IsNullOrWhiteSpace(Model.Dialog.Form.Name)
        && !string.IsNullOrWhiteSpace(Model.Dialog.Form.Email);

    private bool CanConfirmDelete()
    {
        var user = Model.Dialog.DeleteTarget;
        if (user is null)
        {
            return false;
        }

        return user.IsDeleted
            ? F_Permission.CanPurgeUser(App.Settings.SelectedRole, user)
            : F_Permission.CanDeleteUser(App.Settings.SelectedRole, user);
    }

    private void OpenForm(APEX_M_UserItem? user)
    {
        RefreshLookups();
        Model.Dialog.IsDeleteOpen = false;
        Model.Dialog.IsEdit = user is not null;
        Model.Dialog.FormTitle = user is null ? F_Lang.Get("L.AddUser") : F_Lang.Get("L.EditUser");
        Model.Dialog.EditTarget = user;
        Model.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;
        Model.Dialog.Form = user is null
            ? new APEX_M_UserItem { UserRole = Model.AssignableRoles.FirstOrDefault() ?? "User" }
            : CopyUser(user);
        Model.Dialog.Form.Email = LocalEmail(Model.Dialog.Form.Email);
        Model.Dialog.Form.PropertyChanged += OnFormPropertyChanged;
        FillRoleOptions(Model.Dialog.Form);

        var selectedProjects = user is not null && _userProjects.TryGetValue(user.Id, out var pids) ? pids : [];
        foreach (var pick in ProjectPicks)
        {
            pick.PropertyChanged -= OnProjectPickChanged;
        }

        ProjectPicks.Clear();
        foreach (var project in App.Project.Projects.Where(item => !item.IsDeleted))
        {
            var pick = new APEX_M_ProjectPick
            {
                Project = project,
                Name = project.Name ?? "",
                Key = project.Key ?? "",
                Title = project.Title,
                IsChecked = selectedProjects.Contains(project.Id)
            };
            pick.PropertyChanged += OnProjectPickChanged;
            ProjectPicks.Add(pick);
        }

        ProjectSearch = "";
        ProjectPickView.Refresh();
        SyncAllProjects();

        Model.Dialog.IsFormOpen = true;
        SaveUserCommand.NotifyCanExecuteChanged();
    }

    private void RefreshLookups()
    {
        ReplaceList(Model.Teams, _teamNames.Count > 0 ? _teamNames : Model.Users.Select(user => user.Team));
        ReplaceList(Model.Positions, Model.Users.Select(user => user.Position));
        Model.AssignableRoles.Clear();
        foreach (var role in F_Permission.AssignableRoles(App.Settings.SelectedRole))
        {
            Model.AssignableRoles.Add(role);
        }
    }

    private static void ReplaceList(System.Collections.ObjectModel.ObservableCollection<string> target, IEnumerable<string?> values)
    {
        target.Clear();
        foreach (var value in values
            .Where(static item => !string.IsNullOrWhiteSpace(item) && item != "-")
            .Select(static item => item!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(static item => item, StringComparer.OrdinalIgnoreCase))
        {
            target.Add(value);
        }
    }

    private void FillRoleOptions(APEX_M_UserItem user)
    {
        foreach (var option in Model.Dialog.RoleOptions)
        {
            option.PropertyChanged -= OnRoleOptionChanged;
        }

        Model.Dialog.RoleOptions.Clear();
        var current = F_Permission.DistinctRoles(user.Roles.Append(user.UserRole));
        var assignable = F_Permission.AssignableRoles(App.Settings.SelectedRole);
        foreach (var role in assignable.Concat(current).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var option = new APEX_M_RoleOption(
                role,
                current.Contains(role, StringComparer.OrdinalIgnoreCase),
                assignable.Contains(role, StringComparer.OrdinalIgnoreCase));
            option.PropertyChanged += OnRoleOptionChanged;
            Model.Dialog.RoleOptions.Add(option);
        }

        if (Model.Dialog.RoleOptions.Count == 0)
        {
            var option = new APEX_M_RoleOption("User", true, true);
            option.PropertyChanged += OnRoleOptionChanged;
            Model.Dialog.RoleOptions.Add(option);
        }

        ApplySelectedRoles(user);
    }

    private void OnRoleOptionChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_RoleOption.IsChecked))
        {
            ApplySelectedRoles(Model.Dialog.Form);
        }
    }

    private void ApplySelectedRoles(APEX_M_UserItem user)
    {
        var selected = Model.Dialog.RoleOptions
            .Where(static option => option.IsChecked)
            .Select(static option => option.Name)
            .ToArray();
        if (selected.Length == 0)
        {
            selected = ["User"];
        }

        user.Roles.Clear();
        foreach (var role in selected)
        {
            user.Roles.Add(role);
        }

        user.UserRole = F_Permission.PrimaryRole(selected);
        ApplyRoleFlags(user);
        user.HasMenu = F_Permission.HasUserMenu(App.Settings.SelectedRole, user);
        Model.Dialog.RoleText = string.Join(", ", selected);
    }

    private async Task SaveRoleAsync(APEX_M_UserItem user, CancellationToken cancellationToken)
    {
        var ids = user.Roles
            .Select(F_Permission.ToRoleCode)
            .Select(code => _roleIdByCode.TryGetValue(code, out var id) ? id : Guid.Empty)
            .Where(static id => id != Guid.Empty)
            .Distinct()
            .ToArray();
        await F_Supabase.ReplaceUserRolesAsync(user.Id, ids, cancellationToken);
    }

    private object UserPayload(APEX_M_UserItem user, bool isNew, Guid? teamId = null)
    {
        var payload = new Dictionary<string, object?>
        {
            ["name"] = user.Name,
            ["full_name"] = user.Name,
            ["email"] = user.Email,
            ["team"] = user.Team,
            ["team_id"] = teamId,
            ["position"] = user.Position,
            ["image"] = user.Image,
            ["user_role"] = user.UserRole,
            ["layout"] = user.Layout,
            ["update_by_id"] = App.CurrentUser?.Id
        };
        if (isNew)
        {
            payload["id"] = user.Id;
            payload["create_by_id"] = App.CurrentUser?.Id;
        }

        return payload;
    }

    private static APEX_M_UserItem CopyUser(APEX_M_UserItem source)
    {
        var copy = new APEX_M_UserItem
        {
            Id = source.Id,
            Name = source.Name,
            Email = source.Email,
            Team = source.Team,
            Position = source.Position,
            Location = source.Location,
            UserRole = source.UserRole,
            Layout = source.Layout,
            CreatedAt = source.CreatedAt,
            Image = source.Image,
            Initials = source.Initials,
            HasImage = source.HasImage,
            AvatarBackground = source.AvatarBackground,
            AvatarForeground = source.AvatarForeground,
            Status = source.Status,
            IsAdminGroup = source.IsAdminGroup,
            IsAdminApp = source.IsAdminApp
        };
        foreach (var role in source.Roles)
        {
            copy.Roles.Add(role);
        }

        copy.HasImage = F_Image.HasContent(copy.Image);
        return copy;
    }

    private static void ApplyForm(APEX_M_UserItem form, APEX_M_UserItem target)
    {
        target.Name = form.Name;
        target.Email = StoreEmail(form.Email);
        target.Team = form.Team;
        target.Position = form.Position;
        target.UserRole = form.UserRole;
        target.Image = form.Image;
        target.Initials = form.Initials;
        target.HasImage = form.HasImage;
        target.Status = form.Status;
        target.IsAdminGroup = form.IsAdminGroup;
        target.IsAdminApp = form.IsAdminApp;
        target.Roles.Clear();
        foreach (var role in form.Roles)
        {
            target.Roles.Add(role);
        }
    }

    private void FillSwitchAccounts(IReadOnlyList<APEX_M_UserItem> users)
    {
        var keepId = App.Settings.SelectedAccount?.Id ?? App.CurrentUser?.Id;
        App.Settings.Accounts.Clear();
        foreach (var user in users.Where(item => !item.IsDeleted))
        {
            App.Settings.Accounts.Add(user);
        }

        var email = F_Machine.OutlookEmail();
        var matched = !string.IsNullOrWhiteSpace(email)
            ? users.FirstOrDefault(user => string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase))
            : null;
        matched ??= keepId is Guid id ? users.FirstOrDefault(user => user.Id == id) : null;
        App.Settings.SelectedAccount = null;
        App.Settings.SelectedAccount = matched;
        if (matched is null && !string.IsNullOrWhiteSpace(email))
        {
            F_Toast.Push(App, "No APEX user for " + email);
        }
    }

    public void RematchAccount() => FillSwitchAccounts(Model.Users.ToList());

    private void RefreshUserMenus()
    {
        var role = App.Settings.SelectedRole;
        foreach (var user in Model.Users)
        {
            user.HasMenu = F_Permission.HasUserMenu(role, user);
        }
    }

    private static void ApplyRoleFlags(APEX_M_UserItem user)
    {
        var roles = user.Roles.Append(user.UserRole);
        user.IsAdminGroup = F_Permission.IsAdminGroup(roles);
        user.IsAdminApp = F_Permission.IsAdminApp(roles);
    }

    private void NotifyPermissionCommands()
    {
        AddUserCommand.NotifyCanExecuteChanged();
        EditUserCommand.NotifyCanExecuteChanged();
        DeleteUserCommand.NotifyCanExecuteChanged();
        PurgeUserCommand.NotifyCanExecuteChanged();
        SaveUserCommand.NotifyCanExecuteChanged();
        ConfirmDeleteCommand.NotifyCanExecuteChanged();
    }

    private void HookModel(APEX_M_User? oldValue, APEX_M_User newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnModelPropertyChanged;
            oldValue.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;
        }

        newValue.PropertyChanged += OnModelPropertyChanged;
        newValue.Dialog.Form.PropertyChanged += OnFormPropertyChanged;
    }

    private void HookApp(APEX_M? oldValue, APEX_M newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnAppPropertyChanged;
            oldValue.Settings.PropertyChanged -= OnSettingsPropertyChanged;
        }

        newValue.PropertyChanged += OnAppPropertyChanged;
        newValue.Settings.PropertyChanged += OnSettingsPropertyChanged;
    }

    private void OnSettingsPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_Settings.SelectedRole))
        {
            RefreshUserMenus();
            NotifyPermissionCommands();
        }
    }

    public void ApplyDots()
    {
        foreach (var user in Model.Users)
        {
            var live = App.Task.Users.FirstOrDefault(item => item.Id == user.Id);
            if (live is not null)
            {
                user.Status = live.Status;
                continue;
            }

            user.Status = F_Presence.Resolve(user.Id, App.Leave.IsAway(user.Id, DateTimeOffset.Now), false, user.Layout);
        }
    }

    private void OnModelPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_User.SearchText))
        {
            RefreshUsers();
        }
    }

    private void OnFormPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M_UserItem.Name) or nameof(APEX_M_UserItem.Email))
        {
            SaveUserCommand.NotifyCanExecuteChanged();
        }
    }

    private void OnAppPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M.CanAddUser) or nameof(APEX_M.CanEditUser) or nameof(APEX_M.CanDeleteUser) or nameof(APEX_M.CanPurge) or nameof(APEX_M.CanManageAdmins))
        {
            RefreshUserMenus();
            NotifyPermissionCommands();
        }

        if (e.PropertyName is nameof(APEX_M.CanSeeAllUsers) or nameof(APEX_M.CurrentUser) or nameof(APEX_M.CanSeeDeletedUsers))
        {
            RefreshUsers();
        }
    }

    public void RefreshGroups() => RefreshUsers();

    private void RefreshUsers()
    {
        UsersView.Refresh();
        UsersGridView.Refresh();
    }

    private ListCollectionView CreateUsersView(APEX_M_User model)
    {
        var view = new ListCollectionView(model.Users)
        {
            Filter = FilterUser
        };
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_UserItem.Team)));
        view.IsLiveGrouping = true;
        view.LiveGroupingProperties.Add(nameof(APEX_M_UserItem.Team));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_UserItem.Team), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_UserItem.Position), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_UserItem.Name), ListSortDirection.Ascending));
        return view;
    }

    private bool FilterUser(object item)
    {
        if (item is not APEX_M_UserItem user)
        {
            return false;
        }

        if (user.IsDeleted && !App.CanSeeDeletedUsers)
        {
            return false;
        }

        if (!CanSeeUser(user))
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(Model.SearchText))
        {
            return true;
        }

        var q = Model.SearchText.Trim();
        return Contains(user.Name, q)
            || Contains(user.Email, q)
            || Contains(user.Team, q)
            || Contains(user.Position, q)
            || Contains(user.Location, q)
            || user.Roles.Any(role => Contains(role, q));
    }

    private bool CanSeeUser(APEX_M_UserItem user)
    {
        if (App.CanSeeAllUsers || App.CurrentUser is null)
        {
            return true;
        }

        return string.Equals(user.Team, App.CurrentUser?.Team, StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsAustralia(string? location) =>
        !string.IsNullOrWhiteSpace(location)
        && location.StartsWith("Aus", StringComparison.OrdinalIgnoreCase);

    private static string EmailDomain => F_AppSetting.EmailDomain;

    private static string LocalEmail(string? email)
    {
        var value = email?.Trim() ?? string.Empty;
        var domain = EmailDomain;
        return value.EndsWith(domain, StringComparison.OrdinalIgnoreCase)
            ? value[..^domain.Length]
            : value;
    }

    private static string StoreEmail(string? email)
    {
        var value = email?.Trim() ?? string.Empty;
        if (value.Length == 0 || value.Contains('@'))
        {
            return value;
        }

        return value + EmailDomain;
    }

    private static bool Contains(string? value, string query) =>
        !string.IsNullOrWhiteSpace(value)
        && value.Contains(query, StringComparison.OrdinalIgnoreCase);

    public void Live(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_UserDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var have = Model.Users.FirstOrDefault(item => item.Id == dto.Id);
        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            if (have is not null)
            {
                have.Layout = "delete";
                have.Status = APEX_M_UserStatus.Delete;
                RefreshUsers();
            }

            return;
        }

        if (have is null)
        {
            var white = App.BackgroundsWhiteText;
            var index = dto.Id.GetHashCode();
            have = new APEX_M_UserItem
            {
                Id = dto.Id,
                Name = dto.Name ?? dto.Email ?? "-",
                Email = dto.Email?.Trim(),
                Team = string.IsNullOrWhiteSpace(dto.Team) ? "-" : dto.Team.Trim(),
                Position = dto.Position,
                Location = dto.Location,
                UserRole = dto.UserRole,
                Initials = F_NameKey.FromName(dto.Name),
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                AvatarBackground = F_Color.PickWhite(white, index),
                AvatarForeground = System.Windows.Media.Brushes.White,
                Layout = dto.Layout,
                Status = F_Presence.Resolve(dto.Id, false, false, dto.Layout)
            };
            Model.Users.Add(have);
            RefreshUsers();
            UserChanged?.Invoke(have);
            return;
        }

        have.Name = dto.Name;
        have.Email = dto.Email?.Trim();
        have.Team = string.IsNullOrWhiteSpace(dto.Team) ? have.Team : dto.Team.Trim();
        have.Position = dto.Position ?? have.Position;
        have.Location = dto.Location ?? have.Location;
        have.Layout = dto.Layout;
        have.UserRole = dto.UserRole ?? have.UserRole;
        if (F_Image.HasContent(dto.Image) && have.Image != dto.Image)
        {
            have.Image = dto.Image;
            have.HasImage = true;
        }
        RefreshUsers();
        UserChanged?.Invoke(have);
    }

    public void LiveProjects(F_LiveHit hit)
    {
        _ = hit;
        _ = LoadProjectUsersAsync(CancellationToken.None);
    }

    public async Task LoadProjectUsersAsync(CancellationToken cancellationToken)
    {
        try
        {
            if (App.Project.Projects.Count == 0 && F_Supabase.IsPrimary)
            {
                var projectRows = await F_Supabase.GetProjectsAsync(cancellationToken);
                var white = App.BackgroundsWhiteText;
                App.Project.Projects.Clear();
                foreach (var dto in projectRows)
                {
                    var index = dto.Id.GetHashCode();
                    App.Project.Projects.Add(new APEX_M_ProjectItem
                    {
                        Id = dto.Id,
                        Name = dto.Name,
                        Key = dto.Key?.Trim(),
                        Number = dto.Number,
                        Description = dto.Description,
                        RevitVersion = dto.RevitVersion?.Trim(),
                        CreatedAt = dto.CreatedAt,
                        Image = dto.Image,
                        HasImage = F_Image.HasContent(dto.Image),
                        Initials = F_NameKey.FromKey(dto.Key),
                        AvatarBackground = F_Color.PickWhite(white, index),
                        AvatarForeground = System.Windows.Media.Brushes.White,
                        Layout = dto.Layout
                    });
                }
            }

            var rows = await F_Supabase.GetProjectUsersAsync(cancellationToken);
            _userProjects.Clear();
            foreach (var row in rows)
            {
                if (!_userProjects.TryGetValue(row.UserId, out var set))
                {
                    set = [];
                    _userProjects[row.UserId] = set;
                }

                set.Add(row.ProjectId);
            }

            foreach (var user in Model.Users)
            {
                user.SetProjects(ProjectCards(user.Id));
            }
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    public IEnumerable<APEX_M_ProjectItem> ProjectCards(Guid userId)
    {
        if (!_userProjects.TryGetValue(userId, out var ids))
        {
            return [];
        }

        return ids
            .Select(id => App.Project.Projects.FirstOrDefault(project => project.Id == id))
            .Where(project => project is not null)
            .Cast<APEX_M_ProjectItem>()
            .OrderBy(project => project.Key)
            .ThenBy(project => project.Name);
    }

    partial void OnProjectSearchChanged(string value)
    {
        ProjectPickView.Refresh();
    }

    private ListCollectionView CreateProjectPickView()
    {
        var view = new ListCollectionView(ProjectPicks)
        {
            Filter = value =>
            {
                if (value is not APEX_M_ProjectPick pick)
                {
                    return false;
                }

                var text = ProjectSearch?.Trim();
                return string.IsNullOrWhiteSpace(text)
                    || pick.Name.Contains(text, StringComparison.OrdinalIgnoreCase)
                    || pick.Key.Contains(text, StringComparison.OrdinalIgnoreCase)
                    || pick.Title.Contains(text, StringComparison.OrdinalIgnoreCase);
            }
        };
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_ProjectPick.Key), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_ProjectPick.Name), ListSortDirection.Ascending));
        return view;
    }

    private bool _quietAllProjects;

    partial void OnAllCheckedChanged(bool? value)
    {
        if (_quietAllProjects)
        {
            return;
        }

        var on = value == true;
        _quietAllProjects = true;
        foreach (var pick in ProjectPicks)
        {
            pick.IsChecked = on;
        }

        if (value is null)
        {
            AllChecked = false;
        }

        _quietAllProjects = false;
    }

    private void OnProjectPickChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (_quietAllProjects || e.PropertyName != nameof(APEX_M_ProjectPick.IsChecked))
        {
            return;
        }

        SyncAllProjects();
    }

    private void SyncAllProjects()
    {
        var on = ProjectPicks.Count > 0 && ProjectPicks.All(pick => pick.IsChecked);
        var off = ProjectPicks.All(pick => !pick.IsChecked);
        bool? state = on ? true : off ? false : null;
        if (AllChecked == state)
        {
            return;
        }

        _quietAllProjects = true;
        AllChecked = state;
        _quietAllProjects = false;
    }
}

public partial class APEX_M_ProjectPick : ObservableObject
{
    public APEX_M_ProjectItem Project { get; init; } = new();

    public string Key { get; init; } = "";

    public string Name { get; init; } = "";

    public string Title { get; init; } = "";

    [ObservableProperty]
    private bool isChecked;
}
