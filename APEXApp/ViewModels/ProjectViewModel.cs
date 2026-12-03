using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Windows.Data;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class ProjectViewModel : ObservableObject
{
    [ObservableProperty]
    private APEX_M_Project model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public ListCollectionView ProjectsView { get; private set; }

    public ListCollectionView ProjectsGridView { get; private set; }

    public ObservableCollection<APEX_M_MemberPick> MemberPicks { get; } = [];

    public ObservableCollection<APEX_M_MemberTeam> TeamGroups { get; } = [];

    [ObservableProperty]
    private bool? allChecked;

    public ListCollectionView MemberPickView { get; }

    [ObservableProperty]
    private string memberSearch = "";

    public Action<APEX_M_ProjectItem>? ProjectChanged { get; set; }

    public Action? MembersChanged { get; set; }

    private readonly Dictionary<Guid, HashSet<Guid>> _members = [];

    [ObservableProperty]
    private APEX_M_UserItem? memberPick;

    public ProjectViewModel()
    {
        ProjectsView = CreateProjectsView(Model);
        ProjectsGridView = CreateProjectsView(Model);
        MemberPickView = CreateMemberView();
        HookModel(null, Model);
        HookApp(null, App);
    }

    public void Bind(APEX_M app, APEX_M_Project model)
    {
        App = app;
        Model = model;
    }

    partial void OnModelChanged(APEX_M_Project? oldValue, APEX_M_Project newValue)
    {
        HookModel(oldValue, newValue);
        ProjectsView = CreateProjectsView(newValue);
        ProjectsGridView = CreateProjectsView(newValue);
        OnPropertyChanged(nameof(ProjectsView));
        OnPropertyChanged(nameof(ProjectsGridView));
        SaveProjectCommand.NotifyCanExecuteChanged();
    }

    partial void OnAppChanged(APEX_M? oldValue, APEX_M newValue) => HookApp(oldValue, newValue);

    [RelayCommand]
    private async Task RefreshAsync(CancellationToken cancellationToken)
    {
        Model.Projects.Clear();
        await LoadAsync(cancellationToken);
    }

    private bool _silentLoad;

    public void LoadSilent()
    {
        _silentLoad = true;
        if (LoadCommand.CanExecute(null))
        {
            _ = LoadCommand.ExecuteAsync(null);
        }
    }

    [RelayCommand]
    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        if (F_Load.ChatOnly)
        {
            _silentLoad = false;
            Model.IsBusy = false;
            return;
        }

        var silent = _silentLoad;
        _silentLoad = false;
        if (!silent)
        {
            Model.IsBusy = true;
        }
        Model.Error = null;
        try
        {
            if (Model.Projects.Count > 0 && !silent)
            {
                RefreshProjectMenus();
                RefreshProjects();
                return;
            }

            if (Model.Projects.Count > 0 && silent)
            {
                return;
            }

            var rows = await F_Supabase.GetProjectsAsync(cancellationToken);
            Model.Projects.Clear();
            var white = App.BackgroundsWhiteText;
            foreach (var dto in rows)
            {
                var index = dto.Id.GetHashCode();
                Model.Projects.Add(new APEX_M_ProjectItem
                {
                    Id = dto.Id,
                    Name = Dash(dto.Name),
                    Key = Dash(dto.Key?.Trim()),
                    Number = dto.Number,
                    Description = dto.Description,
                    RevitVersion = Dash(dto.RevitVersion?.Trim()),
                    CreatedAt = dto.CreatedAt,
                    Image = dto.Image,
                    HasImage = F_Image.HasContent(dto.Image),
                    Initials = F_NameKey.FromKey(dto.Key),
                    AvatarBackground = F_Color.PickWhite(white, index),
                    AvatarForeground = System.Windows.Media.Brushes.White,
                    Layout = dto.Layout
                });
            }

            await LoadMembersAsync(cancellationToken);
            RefreshProjectMenus();
            NotifyPermissionCommands();
            RefreshProjects();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            Model.IsBusy = false;
        }
    }

    [RelayCommand]
    private void AddMember()
    {
        if (MemberPick is null || Model.Dialog.Members.Any(user => user.Id == MemberPick.Id))
        {
            return;
        }

        Model.Dialog.Members.Add(MemberPick);
        MemberPick = null;
    }

    [RelayCommand]
    private void RemoveMember(APEX_M_UserItem? user)
    {
        if (user is not null)
        {
            Model.Dialog.Members.Remove(user);
        }
    }

    private async Task LoadMembersAsync(CancellationToken cancellationToken)
    {
        var rows = await F_Supabase.GetProjectUsersAsync(cancellationToken);
        _members.Clear();
        foreach (var row in rows)
        {
            if (!_members.TryGetValue(row.ProjectId, out var set))
            {
                set = [];
                _members[row.ProjectId] = set;
            }

            set.Add(row.UserId);
        }

        foreach (var project in Model.Projects)
        {
            project.SetMembers(MemberCards(project.Id));
        }
    }

    private IEnumerable<APEX_M_UserItem> MemberCards(Guid projectId)
    {
        if (!_members.TryGetValue(projectId, out var ids))
        {
            return [];
        }

        return ids
            .Select(id => App.User.Users.FirstOrDefault(user => user.Id == id))
            .Where(user => user is not null)
            .Cast<APEX_M_UserItem>()
            .OrderBy(user => user.Team)
            .ThenBy(user => user.Name);
    }

    partial void OnMemberSearchChanged(string value)
    {
        MemberPickView.Refresh();
        foreach (var team in TeamGroups)
        {
            team.Refresh();
        }
    }

    private ListCollectionView CreateMemberView()
    {
        var view = new ListCollectionView(MemberPicks)
        {
            Filter = value =>
            {
                if (value is not APEX_M_MemberPick pick)
                {
                    return false;
                }

                var text = MemberSearch?.Trim();
                return string.IsNullOrWhiteSpace(text)
                    || pick.Name.Contains(text, StringComparison.OrdinalIgnoreCase)
                    || pick.Team.Contains(text, StringComparison.OrdinalIgnoreCase);
            }
        };
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_MemberPick.Team)));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_MemberPick.Team), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_MemberPick.Name), ListSortDirection.Ascending));
        return view;
    }

    [RelayCommand(CanExecute = nameof(CanAdd))]
    private void AddProject() => OpenForm(null);

    [RelayCommand(CanExecute = nameof(CanEdit))]
    private void EditProject(APEX_M_ProjectItem? project)
    {
        if (project is null)
        {
            return;
        }

        OpenForm(project);
    }

    [RelayCommand(CanExecute = nameof(CanSave))]
    private async Task SaveProjectAsync(CancellationToken cancellationToken)
    {
        var form = Model.Dialog.Form;
        var key = Dash(form.Key)?.Trim() ?? string.Empty;
        var name = Dash(form.Name)?.Trim() ?? string.Empty;
        form.Key = key;
        form.Name = name;
        form.RevitVersion = Dash(form.RevitVersion);
        form.Initials = F_NameKey.FromKey(form.Key);

        var editId = Model.Dialog.IsEdit && Model.Dialog.EditTarget is { } editTarget ? editTarget.Id : Guid.Empty;


        var existing = Model.Projects
            .Where(p => !string.Equals(p.Layout, "delete", StringComparison.OrdinalIgnoreCase)
                     && (!Model.Dialog.IsEdit || p.Id != editId))
            .ToList();

        if (existing.Any(p => string.Equals(p.Key?.Trim(), key, StringComparison.OrdinalIgnoreCase)))
        {
            F_Toast.Push(App, $"Project Key '{key}' already exists.");
            return;
        }

        if (existing.Any(p => string.Equals(p.Name?.Trim(), name, StringComparison.OrdinalIgnoreCase)))
        {
            F_Toast.Push(App, $"Project Name '{name}' already exists.");
            return;
        }

        try
        {
            if (form.Id == Guid.Empty)
            {
                form.Id = Guid.NewGuid();
            }

            form.Image = await F_Supabase.PutStorageAsync(
                F_Supabase.BucketProject,
                form.Id.ToString("N") + "/cover.png",
                form.Image,
                cancellationToken);
            form.HasImage = F_Image.HasContent(form.Image);
            if (Model.Dialog.IsEdit && Model.Dialog.EditTarget is { } target)
            {
                target.IsRowBusy = true;
                try
                {
                    ApplyForm(form, target);
                    await F_Supabase.PatchProjectAsync(target.Id, ProjectPayload(target, false), cancellationToken);
                    ProjectChanged?.Invoke(target);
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
                await F_Supabase.InsertProjectAsync(ProjectPayload(form, true), cancellationToken);
                Model.Projects.Add(form);
                ProjectChanged?.Invoke(form);
            }

            await F_Supabase.ReplaceProjectUsersAsync(
                form.Id,
                MemberPicks.Where(pick => pick.IsChecked).Select(pick => pick.User.Id).ToArray(),
                cancellationToken);
            var ids = MemberPicks.Where(pick => pick.IsChecked).Select(pick => pick.User.Id).ToHashSet();
            _members[form.Id] = ids;
            var cards = MemberCards(form.Id).ToArray();
            form.SetMembers(cards);
            if (Model.Dialog.EditTarget is { } edited)
            {
                edited.SetMembers(cards);
            }

            MembersChanged?.Invoke();
            CloseForm();
            RefreshProjectMenus();
            RefreshProjects();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task PickAvatarAsync()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Filter = "Images|*.png;*.jpg;*.jpeg;*.webp;*.bmp"
        };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        try
        {
            var form = Model.Dialog.Form;
            if (form.Id == Guid.Empty)
            {
                form.Id = Guid.NewGuid();
            }

            var bytes = F_Image.ToPngBytes(dialog.FileName);
            if (bytes is null)
            {
                return;
            }

            var url = await F_Supabase.PutBytesAsync(
                F_Supabase.BucketProject,
                form.Id.ToString("N") + "/cover.png",
                bytes,
                "image/png");
            form.Image = url;
            form.HasImage = true;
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
    }

    [RelayCommand(CanExecute = nameof(CanRemove))]
    private void DeleteProject(APEX_M_ProjectItem? project)
    {
        if (project is null || project.IsDeleted)
        {
            return;
        }

        Model.Dialog.IsFormOpen = false;
        Model.Dialog.DeleteTarget = project;
        Model.Dialog.IsDeleteOpen = true;
        ConfirmDeleteCommand.NotifyCanExecuteChanged();
    }

    [RelayCommand(CanExecute = nameof(CanPurgeItem))]
    private void PurgeProject(APEX_M_ProjectItem? project)
    {
        if (project is null || !project.IsDeleted)
        {
            return;
        }

        Model.Dialog.IsFormOpen = false;
        Model.Dialog.DeleteTarget = project;
        Model.Dialog.IsDeleteOpen = true;
        ConfirmDeleteCommand.NotifyCanExecuteChanged();
    }

    [RelayCommand(CanExecute = nameof(CanConfirmDelete))]
    private async Task ConfirmDeleteAsync(CancellationToken cancellationToken)
    {
        if (Model.Dialog.DeleteTarget is not { } project)
        {
            return;
        }

        try
        {
            project.IsRowBusy = true;
            if (project.IsDeleted)
            {
                if (!App.CanPurge)
                {
                    return;
                }

                await F_Supabase.DeleteProjectAsync(project.Id, cancellationToken);
                Model.Projects.Remove(project);
            }
            else
            {
                project.Layout = "delete";
                await F_Supabase.PatchProjectAsync(project.Id, new Dictionary<string, object?>
                {
                    ["layout"] = "delete",
                    ["update_by_id"] = App.CurrentUser?.Id
                }, cancellationToken);
            }

            CloseDelete();
            RefreshProjects();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            project.IsRowBusy = false;
        }
    }

    [RelayCommand]
    private void CloseDelete()
    {
        Model.Dialog.IsDeleteOpen = false;
        Model.Dialog.DeleteTarget = null;
    }

    private bool CanAdd() => App.CanAddProject;

    private bool CanEdit() => App.CanEditProject;

    private bool CanRemove() => App.CanDeleteProject;

    private bool CanPurgeItem() => App.CanPurge;

    private bool CanSave() =>
        (Model.Dialog.IsEdit ? App.CanEditProject : App.CanAddProject)
        && !string.IsNullOrWhiteSpace(Model.Dialog.Form.Name)
        && !string.IsNullOrWhiteSpace(Model.Dialog.Form.Key);

    private bool CanConfirmDelete() =>
        Model.Dialog.DeleteTarget is not null
        && (Model.Dialog.DeleteTarget.IsDeleted ? App.CanPurge : App.CanDeleteProject);

    private void OpenForm(APEX_M_ProjectItem? project)
    {
        RefreshLookups();
        Model.Dialog.IsDeleteOpen = false;
        Model.Dialog.IsEdit = project is not null;
        Model.Dialog.FormTitle = project is null ? F_Lang.Get("L.AddProject") : F_Lang.Get("L.EditProject");
        Model.Dialog.EditTarget = project;
        Model.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;
        Model.Dialog.Form = project is null ? new APEX_M_ProjectItem() : CopyProject(project);
        Model.Dialog.Form.PropertyChanged += OnFormPropertyChanged;
        var selected = project is not null && _members.TryGetValue(project.Id, out var ids) ? ids : [];
        foreach (var pick in MemberPicks)
        {
            pick.PropertyChanged -= OnPickChanged;
        }

        MemberPicks.Clear();
        foreach (var user in App.User.Users.Where(item => !item.IsDeleted))
        {
            var pick = new APEX_M_MemberPick
            {
                User = user,
                Team = string.IsNullOrWhiteSpace(user.Team) ? "-" : user.Team,
                Name = user.Name ?? "",
                IsChecked = selected.Contains(user.Id)
            };
            pick.PropertyChanged += OnPickChanged;
            MemberPicks.Add(pick);
        }

        RebuildTeams();
        MemberSearch = "";
        MemberPickView.Refresh();
        Model.Dialog.IsFormOpen = true;
        SaveProjectCommand.NotifyCanExecuteChanged();
    }

    private bool _quietAll;

    partial void OnAllCheckedChanged(bool? value)
    {
        if (_quietAll)
        {
            return;
        }

        var on = value == true;
        _quietAll = true;
        foreach (var pick in MemberPicks)
        {
            pick.IsChecked = on;
        }

        foreach (var team in TeamGroups)
        {
            team.SyncFromMembers();
        }

        if (value is null)
        {
            AllChecked = false;
        }

        _quietAll = false;
    }

    private void OnPickChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (_quietAll || e.PropertyName != nameof(APEX_M_MemberPick.IsChecked) || sender is not APEX_M_MemberPick pick)
        {
            return;
        }

        TeamGroups.FirstOrDefault(team => team.Name == pick.Team)?.SyncFromMembers();
        SyncAll();
    }

    private void RebuildTeams()
    {
        TeamGroups.Clear();
        foreach (var group in MemberPicks.GroupBy(pick => pick.Team).OrderBy(group => group.Key, StringComparer.OrdinalIgnoreCase))
        {
            var team = new APEX_M_MemberTeam(group.Key, group, () => MemberSearch);
            team.SyncFromMembers();
            TeamGroups.Add(team);
        }

        SyncAll();
    }

    private void SyncAll()
    {
        var on = MemberPicks.Count > 0 && MemberPicks.All(pick => pick.IsChecked);
        var off = MemberPicks.All(pick => !pick.IsChecked);
        bool? state = on ? true : off ? false : null;
        if (AllChecked == state)
        {
            return;
        }

        _quietAll = true;
        AllChecked = state;
        _quietAll = false;
    }

    private void RefreshLookups()
    {
        ReplaceList(Model.RevitVersions, Model.Projects.Select(project => project.RevitVersion));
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

    private object ProjectPayload(APEX_M_ProjectItem project, bool isNew)
    {
        var payload = new Dictionary<string, object?>
        {
            ["name"] = project.Name,
            ["key"] = project.Key,
            ["number"] = string.IsNullOrWhiteSpace(project.Number) ? null : project.Number.Trim(),
            ["description"] = project.Description,
            ["image"] = project.Image,
            ["revit_version"] = project.RevitVersion == "-" ? null : project.RevitVersion,
            ["layout"] = project.Layout,
            ["update_by_id"] = App.CurrentUser?.Id
        };
        if (isNew)
        {
            payload["id"] = project.Id;
            payload["create_by_id"] = App.CurrentUser?.Id;
        }

        return payload;
    }

    private static APEX_M_ProjectItem CopyProject(APEX_M_ProjectItem source) =>
        new()
        {
            Id = source.Id,
            Name = source.Name,
            Key = source.Key,
            Number = source.Number,
            Description = source.Description,
            RevitVersion = source.RevitVersion,
            CreatedAt = source.CreatedAt,
            Image = source.Image,
            Initials = source.Initials,
            HasImage = F_Image.HasContent(source.Image),
            AvatarBackground = source.AvatarBackground,
            AvatarForeground = source.AvatarForeground,
            Layout = source.Layout
        };

    private static void ApplyForm(APEX_M_ProjectItem form, APEX_M_ProjectItem target)
    {
        target.Name = form.Name;
        target.Key = form.Key;
        target.Description = form.Description;
        target.RevitVersion = form.RevitVersion;
        target.Image = form.Image;
        target.Initials = form.Initials;
        target.HasImage = form.HasImage;
        target.Layout = form.Layout;
    }

    private void NotifyPermissionCommands()
    {
        AddProjectCommand.NotifyCanExecuteChanged();
        EditProjectCommand.NotifyCanExecuteChanged();
        DeleteProjectCommand.NotifyCanExecuteChanged();
        PurgeProjectCommand.NotifyCanExecuteChanged();
        SaveProjectCommand.NotifyCanExecuteChanged();
        ConfirmDeleteCommand.NotifyCanExecuteChanged();
    }

    private void HookModel(APEX_M_Project? oldValue, APEX_M_Project newValue)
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
        }

        newValue.PropertyChanged += OnAppPropertyChanged;
    }

    private void OnModelPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_Project.SearchText))
        {
            RefreshProjects();
        }
    }

    private void OnFormPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M_ProjectItem.Name) or nameof(APEX_M_ProjectItem.Key))
        {
            SaveProjectCommand.NotifyCanExecuteChanged();
        }

        if (e.PropertyName is nameof(APEX_M_ProjectItem.Name) or nameof(APEX_M_ProjectItem.Key)
            or nameof(APEX_M_ProjectItem.RevitVersion) or nameof(APEX_M_ProjectItem.Description)
            or nameof(APEX_M_ProjectItem.Image))
        {
            Model.Dialog.Form.Initials = F_NameKey.FromKey(Model.Dialog.Form.Key);
        }
    }

    private void OnAppPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M.CanAddProject) or nameof(APEX_M.CanEditProject) or nameof(APEX_M.CanDeleteProject) or nameof(APEX_M.CanPurge))
        {
            RefreshProjectMenus();
            NotifyPermissionCommands();
        }

        if (e.PropertyName is nameof(APEX_M.CanSeeDeletedUsers))
        {
            RefreshProjects();
        }
    }

    private void RefreshProjects()
    {
        ProjectsView.Refresh();
        ProjectsGridView.Refresh();
    }

    private void RefreshProjectMenus()
    {
        foreach (var project in Model.Projects)
        {
            project.HasMenu = App.CanEditProject
                || (App.CanDeleteProject && !project.IsDeleted)
                || (App.CanPurge && project.IsDeleted);
        }
    }

    private static string Dash(string? value) =>
        string.IsNullOrWhiteSpace(value) ? "-" : value.Trim();

    private ListCollectionView CreateProjectsView(APEX_M_Project model)
    {
        var view = new ListCollectionView(model.Projects)
        {
            Filter = FilterProject
        };
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_ProjectItem.RevitVersion)));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_ProjectItem.RevitVersion), ListSortDirection.Ascending));
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_ProjectItem.Name), ListSortDirection.Ascending));
        return view;
    }

    private bool FilterProject(object item)
    {
        if (item is not APEX_M_ProjectItem project)
        {
            return false;
        }

        if (project.IsTimesheet)
        {
            return false;
        }

        if (project.IsDeleted && !App.CanSeeDeletedUsers)
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(Model.SearchText))
        {
            return true;
        }

        var q = Model.SearchText.Trim();
        return Contains(project.Name, q)
            || Contains(project.Key, q)
            || Contains(project.RevitVersion, q)
            || Contains(project.Description, q);
    }

    private static bool Contains(string? value, string query) =>
        !string.IsNullOrWhiteSpace(value)
        && value.Contains(query, StringComparison.OrdinalIgnoreCase);

    public void Live(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_ProjectDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var have = Model.Projects.FirstOrDefault(item => item.Id == dto.Id);
        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            if (have is not null)
            {
                Model.Projects.Remove(have);
                RefreshProjects();
            }

            return;
        }

        if (have is null)
        {
            var white = App.BackgroundsWhiteText;
            var index = dto.Id.GetHashCode();
            have = new APEX_M_ProjectItem
            {
                Id = dto.Id,
                Name = Dash(dto.Name),
                Key = Dash(dto.Key?.Trim()),
                Number = dto.Number,
                Description = dto.Description,
                RevitVersion = Dash(dto.RevitVersion?.Trim()),
                CreatedAt = dto.CreatedAt,
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                Initials = F_NameKey.FromKey(dto.Key),
                AvatarBackground = F_Color.PickWhite(white, index),
                AvatarForeground = System.Windows.Media.Brushes.White,
                Layout = dto.Layout
            };
            Model.Projects.Add(have);
            RefreshProjects();
            ProjectChanged?.Invoke(have);
            return;
        }

        have.Name = Dash(dto.Name);
        have.Key = Dash(dto.Key?.Trim());
        have.Description = dto.Description;
        have.RevitVersion = Dash(dto.RevitVersion?.Trim());
        have.Layout = dto.Layout;
        RefreshProjects();
        if (F_Image.HasContent(dto.Image) && have.Image != dto.Image)
        {
            have.Image = dto.Image;
            have.HasImage = true;
        }

        have.Number = dto.Number;
        ProjectChanged?.Invoke(have);
    }

    public void LiveMembers(F_LiveHit hit)
    {
        _ = hit;
        _ = LoadMembersAsync(CancellationToken.None);
    }
}

public partial class APEX_M_MemberPick : ObservableObject
{
    public APEX_M_UserItem User { get; init; } = new();

    public string Team { get; init; } = "-";

    public string Name { get; init; } = "";

    [ObservableProperty]
    private bool isChecked;
}

public partial class APEX_M_MemberTeam : ObservableObject
{
    private readonly List<APEX_M_MemberPick> _members;
    private bool _quiet;

    public APEX_M_MemberTeam(string name, IEnumerable<APEX_M_MemberPick> members, Func<string> search)
    {
        Name = name;
        _members = members.OrderBy(pick => pick.Name, StringComparer.OrdinalIgnoreCase).ToList();
        Members = new ListCollectionView(_members)
        {
            Filter = value =>
            {
                if (value is not APEX_M_MemberPick pick)
                {
                    return false;
                }

                var text = search()?.Trim();
                return string.IsNullOrWhiteSpace(text)
                    || pick.Name.Contains(text, StringComparison.OrdinalIgnoreCase)
                    || pick.Team.Contains(text, StringComparison.OrdinalIgnoreCase);
            }
        };
    }

    public string Name { get; }

    public ListCollectionView Members { get; }

    public bool HasVisible => Members.Cast<object>().Any();

    [ObservableProperty]
    private bool? isChecked;

    public void Refresh()
    {
        Members.Refresh();
        OnPropertyChanged(nameof(HasVisible));
    }

    partial void OnIsCheckedChanged(bool? value)
    {
        if (_quiet)
        {
            return;
        }

        var on = value == true;
        foreach (var pick in _members)
        {
            pick.IsChecked = on;
        }

        if (value is null)
        {
            _quiet = true;
            IsChecked = false;
            _quiet = false;
        }
    }

    public void SyncFromMembers()
    {
        var on = _members.Count > 0 && _members.All(pick => pick.IsChecked);
        var off = _members.All(pick => !pick.IsChecked);
        bool? state = on ? true : off ? false : null;
        if (IsChecked == state)
        {
            return;
        }

        _quiet = true;
        IsChecked = state;
        _quiet = false;
    }
}
