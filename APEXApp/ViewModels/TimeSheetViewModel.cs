using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Globalization;
using System.Net;
using System.Windows;
using System.Windows.Data;
using System.Windows.Media;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class TimeSheetViewModel : ObservableObject
{
    private readonly List<APEX_TimeSheetDto> _sheets = [];
    private readonly List<SheetTask> _links = [];
    private readonly List<APEX_M_ProjectItem> _projects = [];
    private readonly List<APEX_M_UserItem> _users = [];
    private readonly Dictionary<Guid, List<(DateTimeOffset Start, DateTimeOffset End)>> _holds = [];
    private bool _loaded;
    private bool _applying;
    private Guid? _shownSubject;

    [ObservableProperty]
    private APEX_M_TimeSheet model = new();

    [ObservableProperty]
    private APEX_M app = new();

    [ObservableProperty]
    private bool canPickUser;

    public bool ShowUserPick => false;

    public bool CanEditSheet => !Model.IsUserMode;

    public ListCollectionView RowsView { get; private set; }

    public TimeSheetViewModel()
    {
        var today = DateTime.Today;
        Model.Year = ISOWeek.GetYear(today);
        Model.Week = ISOWeek.GetWeekOfYear(today);
        RowsView = new ListCollectionView(Model.Rows);
        Model.PropertyChanged += OnModelChanged;
        F_Lang.Changed += ApplyHeaders;
        F_Supabase.TimeSheetTypesChanged += OnTimeSheetTypesChanged;
        F_Supabase.TimeSheetProjectsChanged += OnTimeSheetProjectsChanged;
        F_Presence.Changed += ApplyDots;
    }

    public void Bind(APEX_M app, APEX_M_TimeSheet model)
    {
        if (!ReferenceEquals(App, app))
        {
            App.PropertyChanged -= OnAppChanged;
            App.Settings.PropertyChanged -= OnSettingsChanged;
            App = app;
            App.PropertyChanged += OnAppChanged;
            App.Settings.PropertyChanged += OnSettingsChanged;
        }

        if (!ReferenceEquals(Model, model))
        {
            Model.PropertyChanged -= OnModelChanged;
            Model = model;
            Model.PropertyChanged += OnModelChanged;
            RowsView = new ListCollectionView(Model.Rows);
            OnPropertyChanged(nameof(RowsView));
        }

        var today = DateTime.Today;
        Model.Year = ISOWeek.GetYear(today);
        Model.Week = ISOWeek.GetWeekOfYear(today);
        RefreshActor();
        ApplyHeaders();
    }

    partial void OnCanPickUserChanged(bool value)
    {
        if (!value)
        {
            Model.IsUserMode = false;
        }

        OnPropertyChanged(nameof(ShowUserPick));
    }

    private void OnAppChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M.CurrentUser))
        {
            RefreshActor();
            if (_loaded)
            {
                ShowWeek();
            }
        }
    }

    private void OnSettingsChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_Settings.SelectedRole))
        {
            RefreshActor();
        }
    }

    private void OnModelChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (_applying)
        {
            return;
        }

        if (e.PropertyName is nameof(APEX_M_TimeSheet.Year) or nameof(APEX_M_TimeSheet.Week))
        {
            OnPropertyChanged(nameof(ShowUserPick));
            OnPropertyChanged(nameof(CanEditSheet));
            ApplyHeaders();
            if (_loaded)
            {
                ShowWeek();
            }

            return;
        }

        if (e.PropertyName is nameof(APEX_M_TimeSheet.IsUserMode) or nameof(APEX_M_TimeSheet.SelectedUser))
        {
            OnPropertyChanged(nameof(ShowUserPick));
            OnPropertyChanged(nameof(CanEditSheet));
            if (_loaded)
            {
                ShowWeek();
            }
        }
    }

    private void RefreshActor()
    {
        CanPickUser = F_Permission.IsAdmin(App.Settings.SelectedRole);
    }

    [RelayCommand]
    private async Task RefreshAsync(CancellationToken cancellationToken)
    {
        _loaded = false;
        await LoadAsync(cancellationToken);
    }

    public async Task EnsureLoadedAsync(CancellationToken cancellationToken = default)
    {
        if (_loaded || Model.IsBusy)
        {
            return;
        }

        await LoadAsync(cancellationToken);
    }

    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        if (Model.IsBusy)
        {
            return;
        }

        try
        {
            Model.IsBusy = true;
            var users = await F_Supabase.GetUsersAsync(cancellationToken);
            var projects = await F_Supabase.GetTimeSheetProjectsAsync(cancellationToken);
            var links = await F_Supabase.GetTaskLinksAsync(cancellationToken);
            var sheets = await F_Supabase.GetTimeSheetsAsync(cancellationToken);
            var white = App.BackgroundsWhiteText;
            _users.Clear();
            _users.AddRange(users
                .Where(user => !string.Equals(user.Layout, "delete", StringComparison.OrdinalIgnoreCase))
                .Select(user => new APEX_M_UserItem
                {
                    Id = user.Id,
                    Name = user.Name,
                    Email = user.Email,
                    Team = string.IsNullOrWhiteSpace(user.Team) ? "-" : user.Team.Trim(),
                    Position = user.Position,
                    Location = user.Location,
                    UserRole = user.UserRole,
                    Layout = user.Layout,
                    Image = user.Image,
                    HasImage = F_Image.HasContent(user.Image),
                    Initials = F_NameKey.FromName(user.Name),
                    AvatarBackground = F_Color.PickWhite(white, user.Id.GetHashCode()),
                    AvatarForeground = Brushes.White,
                    Status = F_Presence.Resolve(user.Id, false, false, user.Layout)
                })
                .OrderBy(user => user.Name));
            _projects.Clear();
            _projects.AddRange(projects
                .Where(project => !string.Equals(project.Layout, "delete", StringComparison.OrdinalIgnoreCase))
                .Select(project => MapProject(project, white))
                .OrderBy(project => project.Key));
            await EnsureVirtualProjectsAsync(white, cancellationToken);
            _links.Clear();
            foreach (var link in links.Where(l => l.AssignedToId is Guid && l.ProjectId is Guid && l.Id != Guid.Empty))
            {
                _links.Add(new SheetTask(
                    link.Id,
                    link.AssignedToId!.Value,
                    link.ProjectId!.Value,
                    link.ParentId,
                    link.Name,
                    link.Status,
                    link.PlannedStart,
                    link.PlannedEnd,
                    link.StartedAt,
                    link.CheckedAt,
                    link.CompletedAt,
                    link.HoursPlanned,
                    link.HoursComplete,
                    link.HoursOt,
                    link.OtNote,
                    link.CheckOnly));


            }
            _holds.Clear();
            try
            {
                var holds = await F_Supabase.GetTaskHoldsAsync(_links.Select(link => link.Id).Distinct(), cancellationToken);
                foreach (var hold in holds)
                {
                    if (hold.Start is not DateTimeOffset start)
                    {
                        continue;
                    }

                    if (!_holds.TryGetValue(hold.TaskId, out var list))
                    {
                        list = [];
                        _holds[hold.TaskId] = list;
                    }

                    list.Add((start, hold.End ?? DateTimeOffset.Now));
                }
            }
            catch
            {
                _holds.Clear();
            }

            _sheets.Clear();
            _sheets.AddRange(sheets);
            await PullTypesAsync(cancellationToken);
            _loaded = true;
            FillUsers();
            ApplyDots();
            ApplyHeaders();
            ShowWeek();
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

    private void FillUsers()
    {
        var keep = Model.SelectedUser?.Id;
        Model.Users.Clear();
        foreach (var user in _users)
        {
            Model.Users.Add(user);
        }

        Model.SelectedUser = Model.Users.FirstOrDefault(user => user.Id == keep) ?? Model.Users.FirstOrDefault();
    }

    public void ApplyDots()
    {
        foreach (var user in _users)
        {
            var live = App.Task.Users.FirstOrDefault(item => item.Id == user.Id);
            user.Status = live is not null
                ? live.Status
                : F_Presence.Resolve(user.Id, App.Leave.IsAway(user.Id, DateTimeOffset.Now), false, user.Layout);
        }
    }

    private void FillProjects()
    {
        var targetProjects = new List<APEX_M_ProjectItem>();
        foreach (var project in _projects.Where(project => project.IsTimesheet).OrderBy(p => p.Name))
        {
            targetProjects.Add(project);
        }

        HashSet<Guid> allowedProjectIds;
        if (TryMonday(out var monday))
        {
            var weekStart = new DateTimeOffset(monday.Date, DateTimeOffset.Now.Offset);
            var weekEnd = weekStart.AddDays(7);
            if (Model.IsUserMode)
            {
                allowedProjectIds = _links
                    .Where(link => TaskOverlapsWeek(link, weekStart, weekEnd))
                    .Select(link => link.ProjectId)
                    .Concat(_sheets.Where(sheet => sheet.Year == Model.Year && sheet.Week == Model.Week).Select(sheet => sheet.ProjectId))
                    .Concat(Model.Rows.Where(r => r.Project is not null).Select(r => r.Project!.Id))
                    .ToHashSet();
            }
            else
            {
                var owner = SubjectId();
                allowedProjectIds = owner is Guid uid
                    ? _links
                        .Where(link => link.UserId == uid && TaskOverlapsWeek(link, weekStart, weekEnd))
                        .Select(link => link.ProjectId)
                        .Concat(_sheets.Where(sheet => sheet.UserId == uid && sheet.Year == Model.Year && sheet.Week == Model.Week).Select(sheet => sheet.ProjectId))
                        .Concat(Model.Rows.Where(r => r.Project is not null).Select(r => r.Project!.Id))
                        .ToHashSet()
                    : [];
            }
        }
        else
        {
            allowedProjectIds = [];
        }

        foreach (var project in _projects.Where(project => !project.IsTimesheet && allowedProjectIds.Contains(project.Id)).OrderBy(p => p.Key))
        {
            targetProjects.Add(project);
        }

        var toRemove = Model.Projects.Where(mp => !targetProjects.Any(tp => tp.Id == mp.Id)).ToList();
        foreach (var p in toRemove)
        {
            Model.Projects.Remove(p);
        }

        for (var i = 0; i < targetProjects.Count; i++)
        {
            var target = targetProjects[i];
            var have = Model.Projects.FirstOrDefault(mp => mp.Id == target.Id);
            if (have is null)
            {
                if (i < Model.Projects.Count)
                {
                    Model.Projects.Insert(i, target);
                }
                else
                {
                    Model.Projects.Add(target);
                }
            }
            else
            {
                have.Name = target.Name;
                have.Key = target.Key;
                have.Layout = target.Layout;
            }
        }

        foreach (var row in Model.Rows)
        {
            if (row.IsTotal || row.Project is null)
            {
                continue;
            }

            var updatedProj = Model.Projects.FirstOrDefault(p => p.Id == row.Project.Id);
            if (updatedProj is not null)
            {
                if (!ReferenceEquals(row.Project, updatedProj))
                {
                    row.Project = updatedProj;
                }

                row.ProjectSearch = updatedProj.Title;
            }
            else
            {
                row.Project = null;
                row.ProjectSearch = string.Empty;
            }
        }
    }

    private HashSet<Guid> ProjectsForWeek()
    {
        var ids = new HashSet<Guid>();
        var userId = SubjectId();
        if (userId is not Guid owner || !TryMonday(out var monday))
        {
            return ids;
        }

        var weekStart = new DateTimeOffset(monday.Date, DateTimeOffset.Now.Offset);
        var weekEnd = weekStart.AddDays(7);
        foreach (var link in _links)
        {
            if (link.UserId == owner && TaskOverlapsWeek(link, weekStart, weekEnd))
            {
                ids.Add(link.ProjectId);
            }
        }

        foreach (var sheet in _sheets)
        {
            if (sheet.UserId == owner && sheet.Year == Model.Year && sheet.Week == Model.Week)
            {
                ids.Add(sheet.ProjectId);
            }
        }

        return ids;
    }

    private static bool TaskOverlapsWeek(SheetTask task, DateTimeOffset weekStart, DateTimeOffset weekEnd)
    {
        var actualMatch = Overlaps(task.StartedAt, task.CompletedAt, weekStart, weekEnd);
        var planMatch = Overlaps(task.PlannedStart, task.PlannedEnd, weekStart, weekEnd);
        if (actualMatch || planMatch)
        {
            return true;
        }

        // Fallback: nếu task chỉ có 1 mốc bất kỳ
        return Overlaps(task.StartedAt ?? task.PlannedStart, task.CompletedAt ?? task.PlannedEnd, weekStart, weekEnd);
    }

    private static bool Overlaps(DateTimeOffset? start, DateTimeOffset? end, DateTimeOffset weekStart, DateTimeOffset weekEnd)
    {
        var from = start ?? end;
        var to = end ?? start;
        if (from is null || to is null)
        {
            return false;
        }

        if (to < from)
        {
            to = from;
        }

        return from < weekEnd && to >= weekStart;
    }

    private Guid? SubjectId()
    {
        return App.CurrentUser?.Id;
    }

    private void ApplyHeaders()
    {
        if (!TryMonday(out var monday))
        {
            return;
        }

        _applying = true;
        Model.WeekLabel = monday.ToString("dd/MM") + " - " + monday.AddDays(6).ToString("dd/MM/yyyy");
        Model.MonHeader = Head("L.Mon", monday);
        Model.TueHeader = Head("L.Tue", monday.AddDays(1));
        Model.WedHeader = Head("L.Wed", monday.AddDays(2));
        Model.ThuHeader = Head("L.Thu", monday.AddDays(3));
        Model.FriHeader = Head("L.Fri", monday.AddDays(4));
        Model.SatHeader = Head("L.Sat", monday.AddDays(5));
        Model.SunHeader = Head("L.Sun", monday.AddDays(6));
        _applying = false;
        RefreshTotals();
    }

    public void CommitPeriod(string? yearText, string? weekText)
    {
        if (int.TryParse(yearText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var year) && year >= 2000)
        {
            Model.Year = year;
        }

        if (int.TryParse(weekText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var week) && week >= 1)
        {
            Model.Week = week;
        }

        ApplyHeaders();
        if (_loaded)
        {
            ShowWeek();
        }
    }

    private static string Head(string key, DateTime day) => F_Lang.Get(key) + " " + day.ToString("dd/MM");

    private void ShowWeek()
    {
        FillProjects();
        Model.Rows.Clear();
        _shownSubject = SubjectId();
        if (!TryMonday(out var monday))
        {
            if (!Model.IsUserMode)
            {
                Model.Rows.Add(BlankRow());
                EnsureTotal();
            }

            return;
        }

        if (Model.IsUserMode)
        {
            var sortedUsers = _users
                .Where(u => !u.IsDeleted)
                .OrderBy(u => string.IsNullOrWhiteSpace(u.Team) || u.Team.Trim() == "-" ? "ZZZ" : u.Team.Trim())
                .ThenBy(u => string.IsNullOrWhiteSpace(u.Position)
                    ? (string.IsNullOrWhiteSpace(u.UserRole) ? "ZZZ" : u.UserRole.Trim())
                    : u.Position.Trim())
                .ThenBy(u => u.Name ?? string.Empty)
                .ToList();

            foreach (var user in sortedUsers)
            {
                BuildRowsForUser(user, monday, isSingleUserMode: false);
            }

            RowsView.GroupDescriptions.Clear();
            RowsView.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_TimeSheetRow.TeamName)));
        }
        else
        {
            RowsView.GroupDescriptions.Clear();
            var currentUser = SubjectUser();
            if (currentUser is not null)
            {
                BuildRowsForUser(currentUser, monday, isSingleUserMode: true);
            }
            else
            {
                Model.Rows.Add(BlankRow());
                EnsureTotal();
            }
        }

        RowsView.Refresh();
    }

    private void BuildRowsForUser(APEX_M_UserItem? user, DateTime monday, bool isSingleUserMode)
    {
        if (user is null)
        {
            return;
        }

        var owner = user.Id;
        var userSheets = _sheets
            .Where(sheet => sheet.UserId == owner && sheet.Year == Model.Year && sheet.Week == Model.Week)
            .ToList();

        var coveredProjects = new HashSet<Guid>();
        var userRows = new List<APEX_M_TimeSheetRow>();

        foreach (var sheet in userSheets)
        {
            var project = Model.Projects.FirstOrDefault(p => p.Id == sheet.ProjectId)
                ?? _projects.FirstOrDefault(p => p.Id == sheet.ProjectId);
            if (project is not null)
            {
                coveredProjects.Add(project.Id);
            }

            var row = BlankRow(user);
            row.StoredId = sheet.Id;
            row.Project = project;
            row.ProjectSearch = project?.Title ?? string.Empty;
            row.SelectedType = Model.Types.FirstOrDefault(t =>
                t.Id.ToString().Equals(sheet.Kind, StringComparison.OrdinalIgnoreCase)
                || string.Equals(t.Name, sheet.Kind, StringComparison.OrdinalIgnoreCase))
                ?? Model.Types.FirstOrDefault();
            row.Kind = row.SelectedType?.Id.ToString() ?? (sheet.Kind ?? string.Empty);
            row.Mon = Text(sheet.Mon);
            row.Tue = Text(sheet.Tue);
            row.Wed = Text(sheet.Wed);
            row.Thu = Text(sheet.Thu);
            row.Fri = Text(sheet.Fri);
            row.Sat = Text(sheet.Sat);
            row.Sun = Text(sheet.Sun);

            if (project is not null)
            {
                FillTip(row, project, monday, owner);
            }

            userRows.Add(row);
        }

        var defaultTaskType = DefaultTypeForUser(user);
        var learningType = LearningType();

        foreach (var project in PlannedProjectsForWeek(owner))
        {
            if (coveredProjects.Contains(project.Id))
            {
                continue;
            }

            var row = BlankRow(user);
            row.Project = project;
            row.ProjectSearch = project.Title;
            if (IsApexOrLearning(project))
            {
                if (learningType is not null)
                {
                    row.SelectedType = learningType;
                    row.Kind = learningType.Id.ToString();
                }
            }
            else
            {
                if (defaultTaskType is not null)
                {
                    row.SelectedType = defaultTaskType;
                    row.Kind = defaultTaskType.Id.ToString();
                }
            }

            FillTip(row, project, monday, owner);
            userRows.Add(row);
            coveredProjects.Add(project.Id);
        }

        var apexProject = Model.Projects.FirstOrDefault(IsApexOrLearning)
            ?? _projects.FirstOrDefault(IsApexOrLearning);
        if (apexProject is not null && !coveredProjects.Contains(apexProject.Id))
        {
            var apexRow = BlankRow(user);
            apexRow.Project = apexProject;
            apexRow.ProjectSearch = apexProject.Title;
            if (learningType is not null)
            {
                apexRow.SelectedType = learningType;
                apexRow.Kind = learningType.Id.ToString();
            }

            FillTip(apexRow, apexProject, monday, owner);
            userRows.Add(apexRow);
            coveredProjects.Add(apexProject.Id);
        }

        if (userRows.Count == 0 && isSingleUserMode)
        {
            userRows.Add(BlankRow(user));
        }

        userRows.Sort(CompareTimeSheetRows);

        foreach (var r in userRows)
        {
            Model.Rows.Add(r);
        }

        double Sum(Func<APEX_M_TimeSheetRow, string?> pick) =>
            userRows.Sum(row => HourOrZero(pick(row)));

        var mon = Sum(row => row.Mon);
        var tue = Sum(row => row.Tue);
        var wed = Sum(row => row.Wed);
        var thu = Sum(row => row.Thu);
        var fri = Sum(row => row.Fri);
        var sat = Sum(row => row.Sat);
        var sun = Sum(row => row.Sun);
        var totalHours = mon + tue + wed + thu + fri + sat + sun;

        var total = new APEX_M_TimeSheetRow
        {
            IsTotal = true,
            User = null,
            TeamName = string.IsNullOrWhiteSpace(user.Team) ? "-" : user.Team.Trim(),
            UserGroup = string.IsNullOrWhiteSpace(user.Position)
                ? (string.IsNullOrWhiteSpace(user.UserRole) ? "-" : user.UserRole.Trim())
                : user.Position.Trim(),
            UserName = string.Empty,
            ProjectSearch = F_Lang.Get("L.Total"),
            WeekText = F_Lang.Get("L.WeekTotal") + " : " + totalHours.ToString("0.##", CultureInfo.InvariantCulture),
            Mon = Text(mon),
            Tue = Text(tue),
            Wed = Text(wed),
            Thu = Text(thu),
            Fri = Text(fri),
            Sat = Text(sat),
            Sun = Text(sun),
        };
        Model.Rows.Add(total);
    }

    private APEX_M_TimeSheetRow BlankRow(APEX_M_UserItem? user = null)
    {
        var targetUser = user ?? SubjectUser();
        var row = new APEX_M_TimeSheetRow();
        var defType = DefaultTypeForUser(targetUser);
        row.SelectedType = defType;
        row.Kind = defType?.Id.ToString() ?? DefaultKind();
        if (targetUser is not null)
        {
            row.User = targetUser;
            row.TeamName = string.IsNullOrWhiteSpace(targetUser.Team) ? "-" : targetUser.Team.Trim();
            row.UserGroup = string.IsNullOrWhiteSpace(targetUser.Position)
                ? (string.IsNullOrWhiteSpace(targetUser.UserRole) ? "-" : targetUser.UserRole.Trim())
                : targetUser.Position.Trim();
            row.UserName = targetUser.Name ?? string.Empty;
        }

        row.PropertyChanged += OnRowChanged;
        return row;
    }

    private void EnsureTotal()
    {
        if (Model.IsUserMode)
        {
            return;
        }

        var total = Model.Rows.FirstOrDefault(row => row.IsTotal);
        if (total is null)
        {
            total = new APEX_M_TimeSheetRow { IsTotal = true };
            Model.Rows.Add(total);
        }
        else if (!ReferenceEquals(Model.Rows[^1], total))
        {
            Model.Rows.Remove(total);
            Model.Rows.Add(total);
        }

        RefreshTotals();
    }

    private void RefreshTotals()
    {
        if (Model.IsUserMode)
        {
            return;
        }

        var total = Model.Rows.FirstOrDefault(row => row.IsTotal);
        if (total is null)
        {
            return;
        }

        var rows = Model.Rows.Where(row => !row.IsTotal).ToList();
        double Sum(Func<APEX_M_TimeSheetRow, string?> pick) =>
            rows.Sum(row => HourOrZero(pick(row)));
        var mon = Sum(row => row.Mon);
        var tue = Sum(row => row.Tue);
        var wed = Sum(row => row.Wed);
        var thu = Sum(row => row.Thu);
        var fri = Sum(row => row.Fri);
        var sat = Sum(row => row.Sat);
        var sun = Sum(row => row.Sun);
        total.ProjectSearch = F_Lang.Get("L.Total");
        total.WeekText = F_Lang.Get("L.WeekTotal") + " : " + (mon + tue + wed + thu + fri + sat + sun).ToString("0.##", CultureInfo.InvariantCulture);
        total.Mon = Text(mon);
        total.Tue = Text(tue);
        total.Wed = Text(wed);
        total.Thu = Text(thu);
        total.Fri = Text(fri);
        total.Sat = Text(sat);
        total.Sun = Text(sun);
    }

    [RelayCommand]
    private void AddRow()
    {
        if (Model.IsUserMode)
        {
            return;
        }

        var row = BlankRow();
        var index = Model.Rows.Count;
        if (index > 0 && Model.Rows[index - 1].IsTotal)
        {
            index--;
        }

        Model.Rows.Insert(index, row);
        RefreshTotals();
    }

    [RelayCommand]
    private void RemoveRow(APEX_M_TimeSheetRow? row)
    {
        if (row is null || row.IsTotal || Model.IsUserMode)
        {
            return;
        }

        Model.Rows.Remove(row);
        if (!Model.Rows.Any(item => !item.IsTotal))
        {
            var index = Model.Rows.Count;
            if (index > 0 && Model.Rows[index - 1].IsTotal)
            {
                index--;
            }

            Model.Rows.Insert(index, BlankRow());
        }

        RefreshTotals();
    }

    [RelayCommand]
    private async Task SaveAsync(CancellationToken cancellationToken)
    {
        if (!await StoreAsync(cancellationToken))
        {
            return;
        }

        F_Toast.Push(App, F_Lang.Get("L.Save"));
    }

    [RelayCommand]
    private async Task SendAsync(CancellationToken cancellationToken)
    {
        if (Model.IsUserMode)
        {
            if (SubjectUser() is null || !TryMonday(out _))
            {
                return;
            }
        }
        else if (!await StoreAsync(cancellationToken))
        {
            return;
        }

        if (!F_AppSetting.MailEnabled)
        {
            F_Toast.Push(App, F_Lang.Get("L.MailOff"));
            return;
        }

        var owner = SubjectUser();
        var vu = _users.FirstOrDefault(user => string.Equals(user.Name?.Trim(), "Vu Do", StringComparison.OrdinalIgnoreCase));
        if (owner is null || string.IsNullOrWhiteSpace(vu?.Email) || !TryMonday(out var monday))
        {
            F_Toast.Push(App, "Vu Do");
            return;
        }

        var subject = "[TIMESHEET] " + (owner.Name ?? owner.Email) + " - W" + Model.Week + " " + Model.Year;
        F_Mail.SendTimesheet(vu.Email, subject, MailBody(owner, monday));
    }

    private APEX_M_UserItem? SubjectUser()
    {
        var id = SubjectId();
        return _users.FirstOrDefault(user => user.Id == id) ?? App.CurrentUser;
    }

    private async Task<bool> StoreAsync(CancellationToken cancellationToken)
    {
        if (Model.IsUserMode)
        {
            return false;
        }

        var owner = SubjectId();
        if (owner is not Guid userId || !TryMonday(out _))
        {
            return false;
        }

        var parsed = new List<(APEX_M_TimeSheetRow Row, APEX_M_ProjectItem Project, double? Mon, double? Tue, double? Wed, double? Thu, double? Fri, double? Sat, double? Sun)>();
        foreach (var row in Model.Rows)
        {
            if (row.IsTotal)
            {
                continue;
            }

            var search = row.ProjectSearch?.Trim();
            var project = row.Project
                ?? Model.Projects.FirstOrDefault(item =>
                    string.Equals(item.Key, search, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(item.Title, search, StringComparison.OrdinalIgnoreCase));
            var hours = ReadHours(row);
            if (hours is null)
            {
                return false;
            }

            var blank = hours.Value.Mon is null && hours.Value.Tue is null && hours.Value.Wed is null
                && hours.Value.Thu is null && hours.Value.Fri is null && hours.Value.Sat is null
                && hours.Value.Sun is null;
            if (project is null)
            {
                if (!blank)
                {
                    F_Toast.Push(App, F_Lang.Get("L.Project"));
                    return false;
                }

                continue;
            }

            if (blank)
            {
                continue;
            }

            parsed.Add((row, project, hours.Value.Mon, hours.Value.Tue, hours.Value.Wed, hours.Value.Thu, hours.Value.Fri, hours.Value.Sat, hours.Value.Sun));
        }

        if (parsed.GroupBy(item => (item.Project.Id, item.Row.SelectedType?.Id ?? Guid.Empty)).Any(group => group.Count() > 1))
        {
            F_Toast.Push(App, F_Lang.Get("L.Project"));
            return false;
        }

        try
        {
            Model.IsBusy = true;
            var keep = new HashSet<Guid>();
            foreach (var item in parsed)
            {
                var kind = item.Row.SelectedType?.Id.ToString()
                    ?? (string.IsNullOrWhiteSpace(item.Row.Kind) ? DefaultKind() : item.Row.Kind.Trim());

                var existing = _sheets.FirstOrDefault(sheet =>
                    sheet.UserId == userId && sheet.ProjectId == item.Project.Id && sheet.Year == Model.Year && sheet.Week == Model.Week
                    && string.Equals(sheet.Kind, kind, StringComparison.OrdinalIgnoreCase));

                var id = item.Row.StoredId ?? existing?.Id ?? Guid.NewGuid();
                await F_Supabase.UpsertTimeSheetAsync(new
                {
                    id,
                    user_id = userId,
                    project_id = item.Project.Id,
                    year = Model.Year,
                    week = Model.Week,
                    mon = item.Mon,
                    tue = item.Tue,
                    wed = item.Wed,
                    thu = item.Thu,
                    fri = item.Fri,
                    sat = item.Sat,
                    sun = item.Sun,
                    kind
                }, cancellationToken);
                keep.Add(id);
                var stored = new APEX_TimeSheetDto
                {
                    Id = id,
                    UserId = userId,
                    ProjectId = item.Project.Id,
                    Year = Model.Year,
                    Week = Model.Week,
                    Mon = item.Mon,
                    Tue = item.Tue,
                    Wed = item.Wed,
                    Thu = item.Thu,
                    Fri = item.Fri,
                    Sat = item.Sat,
                    Sun = item.Sun,
                    Kind = kind
                };
                _sheets.RemoveAll(sheet => sheet.Id == id);
                _sheets.Add(stored);
                item.Row.StoredId = id;
                item.Row.Kind = kind;
                item.Row.Project = item.Project;
            }

            foreach (var old in _sheets.Where(sheet => sheet.UserId == userId && sheet.Year == Model.Year && sheet.Week == Model.Week && !keep.Contains(sheet.Id)).ToList())
            {
                await F_Supabase.DeleteTimeSheetAsync(old.Id, cancellationToken);
                _sheets.Remove(old);
            }

            ShowWeek();
            return true;
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
            return false;
        }
        finally
        {
            Model.IsBusy = false;
        }
    }

    private (double? Mon, double? Tue, double? Wed, double? Thu, double? Fri, double? Sat, double? Sun)? ReadHours(APEX_M_TimeSheetRow row)
    {
        try
        {
            return (Hour(row.Mon), Hour(row.Tue), Hour(row.Wed), Hour(row.Thu), Hour(row.Fri), Hour(row.Sat), Hour(row.Sun));
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
            return null;
        }
    }

    private static double? Hour(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        if (!double.TryParse(text.Trim().Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out var value) || value < 0)
        {
            throw new InvalidOperationException(text);
        }

        if (value == 0)
        {
            return 0;
        }

        return Math.Ceiling(value * 2.0) / 2.0;
    }

    private static string? Text(double? value) =>
        value is null ? null : value.Value.ToString("0.##", CultureInfo.InvariantCulture);

    private bool TryMonday(out DateTime monday)
    {
        monday = default;
        if (Model.Year < 2000 || Model.Week < 1)
        {
            return false;
        }

        var weeks = ISOWeek.GetWeeksInYear(Model.Year);
        if (Model.Week > weeks)
        {
            return false;
        }

        monday = ISOWeek.ToDateTime(Model.Year, Model.Week, DayOfWeek.Monday);
        return true;
    }

    private string MailBody(APEX_M_UserItem owner, DateTime monday)
    {
        var rows = string.Join("", Model.Rows.Where(row => row.Project is not null).Select(row =>
        {
            var cells = new[] { row.Mon, row.Tue, row.Wed, row.Thu, row.Fri, row.Sat, row.Sun };
            var total = cells.Sum(cell => HourOrZero(cell));
            var typeName = row.SelectedType?.Name ?? "";
            return "<tr><td>" + WebUtility.HtmlEncode(row.Project?.Key + " - " + row.Project?.Name) + "</td>"
                + "<td>" + WebUtility.HtmlEncode(typeName) + "</td>"
                + string.Join("", cells.Select(cell => "<td style='text-align:right'>" + WebUtility.HtmlEncode(cell ?? "") + "</td>"))
                + "<td style='text-align:right'><b>" + total.ToString("0.##", CultureInfo.InvariantCulture) + "</b></td></tr>";
        }));
        var englishDays = new[] { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };
        var head = string.Join("", Enumerable.Range(0, 7)
            .Select(i => "<th>" + englishDays[i] + " " + monday.AddDays(i).ToString("dd/MM") + "</th>"));
        return $@"
<div style='font-family:Verdana; font-size:12px;'>
<p>Hello Vu,</p>
<p>{WebUtility.HtmlEncode(owner.Name)} submitted a timesheet.</p>
<p><b>Week:</b> {Model.Week} / {Model.Year} ({monday:dd/MM/yyyy} - {monday.AddDays(6):dd/MM/yyyy})</p>
<table border='1' cellpadding='6' cellspacing='0' style='border-collapse:collapse;'>
<tr><th>Project</th><th>Type</th>{head}<th>Total</th></tr>
{rows}
</table>
<p>Please review the hours.</p>
<p>Best Regards,</p>
</div>";
    }

    private void OnTimeSheetTypesChanged()
    {
        _ = System.Windows.Application.Current?.Dispatcher?.InvokeAsync(async () =>
        {
            await PullTypesAsync();
        });
    }

    private void OnTimeSheetProjectsChanged()
    {
        _ = System.Windows.Application.Current?.Dispatcher?.InvokeAsync(async () =>
        {
            try
            {
                var projects = await F_Supabase.GetTimeSheetProjectsAsync();
                _projects.Clear();
                _projects.AddRange(projects
                    .Where(project => !string.Equals(project.Layout, "delete", StringComparison.OrdinalIgnoreCase))
                    .Select(project => MapProject(project, App.BackgroundsWhiteText)));
                if (_loaded)
                {
                    FillProjects();
                }
            }
            catch
            {
            }
        });
    }

    private async Task PullTypesAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            var types = await F_Supabase.GetTimeSheetTypesAsync(cancellationToken);
            var ordered = types.OrderBy(t => t.Type).ToList();

            var toRemove = Model.Types.Where(mt => !ordered.Any(t => t.Id == mt.Id)).ToList();
            foreach (var t in toRemove)
            {
                Model.Types.Remove(t);
            }

            for (var i = 0; i < ordered.Count; i++)
            {
                var target = ordered[i];
                var have = Model.Types.FirstOrDefault(mt => mt.Id == target.Id);
                if (have is null)
                {
                    var item = new APEX_M_TimeSheetTypeItem
                    {
                        Id = target.Id,
                        Name = target.Type ?? ""
                    };
                    if (i < Model.Types.Count)
                    {
                        Model.Types.Insert(i, item);
                    }
                    else
                    {
                        Model.Types.Add(item);
                    }
                }
                else
                {
                    have.Name = target.Type ?? "";
                }
            }

            if (Model.Types.Count == 0)
            {
                Model.Types.Add(new APEX_M_TimeSheetTypeItem
                {
                    Id = Guid.NewGuid(),
                    Name = "General / Other"
                });
            }

            foreach (var row in Model.Rows)
            {
                if (row.IsTotal)
                {
                    continue;
                }

                if (row.SelectedType is not null)
                {
                    var updated = Model.Types.FirstOrDefault(t => t.Id == row.SelectedType.Id);
                    if (updated is not null)
                    {
                        if (!ReferenceEquals(row.SelectedType, updated))
                        {
                            row.SelectedType = updated;
                        }

                        row.Kind = updated.Id.ToString();
                    }
                    else
                    {
                        row.SelectedType = Model.Types.FirstOrDefault();
                        row.Kind = row.SelectedType?.Id.ToString() ?? "";
                    }
                }
                else
                {
                    row.SelectedType = Model.Types.FirstOrDefault();
                    row.Kind = row.SelectedType?.Id.ToString() ?? "";
                }
            }
        }
        catch
        {
            // fallback
        }
    }

    private string DefaultKind() => Model.Types.FirstOrDefault()?.Id.ToString() ?? "";

    private async Task EnsureVirtualProjectsAsync(IReadOnlyList<System.Windows.Media.SolidColorBrush> white, CancellationToken cancellationToken)
    {
        if (_projects.Any(project => project.IsTimesheet))
        {
            return;
        }

        foreach (var (name, key) in new[] { ("APEX", "APEX"), ("Management", "MANAGEMENT"), ("R&D", "RD") })
        {

            var id = Guid.NewGuid();
            await F_Supabase.InsertProjectAsync(new { id, name, key, layout = "timesheet" }, cancellationToken);
            _projects.Add(new APEX_M_ProjectItem
            {
                Id = id,
                Name = name,
                Key = key,
                Layout = "timesheet",
                Initials = F_NameKey.FromKey(key),
                AvatarBackground = F_Color.PickWhite(white, id.GetHashCode()),
                AvatarForeground = System.Windows.Media.Brushes.White
            });
        }
    }

    private static APEX_M_ProjectItem MapProject(APEXApp.Supabase.Models.APEX_ProjectDto project, IReadOnlyList<System.Windows.Media.SolidColorBrush> white) =>
        new()
        {
            Id = project.Id,
            Name = project.Name,
            Key = project.Key,
            Layout = project.Layout,
            Initials = F_NameKey.FromKey(project.Key),
            AvatarBackground = F_Color.PickWhite(white, project.Id.GetHashCode()),
            AvatarForeground = System.Windows.Media.Brushes.White
        };

    public void LiveProject(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEX_ProjectDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var have = _projects.FirstOrDefault(project => project.Id == dto.Id);
        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase);

        if (isDelete)
        {
            if (have is not null)
            {
                _projects.Remove(have);
            }
        }
        else if (have is null)
        {
            _projects.Add(MapProject(dto, App.BackgroundsWhiteText));
        }
        else
        {
            have.Name = dto.Name;
            have.Key = dto.Key;
            have.Layout = dto.Layout;
        }

        if (_loaded)
        {
            FillProjects();
        }
    }

    public void SyncUser(APEX_M_UserItem source)
    {
        if (!_loaded) return;
        var have = _users.FirstOrDefault(u => u.Id == source.Id);
        if (have is null && !string.Equals(source.Layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            _users.Add(source);
            FillUsers();
            ApplyDots();
        }
        else if (have is not null)
        {
            have.Name = source.Name;
            have.Email = source.Email;
            have.Team = source.Team;
            have.Position = source.Position;
            have.Location = source.Location;
            have.UserRole = source.UserRole;
            have.Layout = source.Layout;
            FillUsers();
            ApplyDots();
        }
    }

    public void LiveUser(F_LiveHit hit)
    {
        if (!_loaded) return;
        var dto = F_Supabase.FromJson<APEX_UserDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty) return;

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase);

        var have = _users.FirstOrDefault(u => u.Id == dto.Id);
        if (isDelete)
        {
            if (have is not null)
            {
                have.Layout = "delete";
                have.Status = APEX_M_UserStatus.Delete;
                FillUsers();
            }
            return;
        }

        if (have is null)
        {
            var white = App.BackgroundsWhiteText;
            have = new APEX_M_UserItem
            {
                Id = dto.Id,
                Name = dto.Name,
                Email = dto.Email,
                Team = string.IsNullOrWhiteSpace(dto.Team) ? "-" : dto.Team.Trim(),
                Position = dto.Position,
                Location = dto.Location,
                UserRole = dto.UserRole,
                Layout = dto.Layout,
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                Initials = F_NameKey.FromName(dto.Name),
                AvatarBackground = F_Color.PickWhite(white, dto.Id.GetHashCode()),
                AvatarForeground = System.Windows.Media.Brushes.White,
                Status = F_Presence.Resolve(dto.Id, false, false, dto.Layout)
            };
            _users.Add(have);
            FillUsers();
            ApplyDots();
        }
        else
        {
            have.Name = dto.Name;
            have.Email = dto.Email;
            have.Team = string.IsNullOrWhiteSpace(dto.Team) ? have.Team : dto.Team.Trim();
            have.Position = dto.Position ?? have.Position;
            have.Location = dto.Location ?? have.Location;
            have.UserRole = dto.UserRole ?? have.UserRole;
            have.Layout = dto.Layout;
            FillUsers();
            ApplyDots();
        }
    }

    public void LiveType(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEX_TimeSheetTypeDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            _ = PullTypesAsync();
            return;
        }

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase);
        var have = Model.Types.FirstOrDefault(item => item.Id == dto.Id);

        if (isDelete)
        {
            if (have is not null)
            {
                Model.Types.Remove(have);
            }
        }
        else if (have is null)
        {
            Model.Types.Add(new APEX_M_TimeSheetTypeItem
            {
                Id = dto.Id,
                Name = dto.Type ?? ""
            });
        }
        else
        {
            have.Name = dto.Type ?? "";
        }

        foreach (var row in Model.Rows)
        {
            if (row.IsTotal)
            {
                continue;
            }

            if (row.SelectedType is not null && row.SelectedType.Id == dto.Id)
            {
                if (isDelete)
                {
                    row.SelectedType = Model.Types.FirstOrDefault();
                    row.Kind = row.SelectedType?.Id.ToString() ?? "";
                }
                else
                {
                    row.SelectedType = have;
                }
            }
        }
    }

    public void LiveSheet(F_LiveHit hit)
    {
        if (!_loaded)
        {
            return;
        }

        var dto = F_Supabase.FromJson<APEX_TimeSheetDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase);
        var existing = _sheets.FirstOrDefault(s => s.Id == dto.Id);

        if (isDelete)
        {
            if (existing is not null)
            {
                _sheets.Remove(existing);
            }
        }
        else if (existing is null)
        {
            _sheets.Add(dto);
        }
        else
        {
            _sheets.Remove(existing);
            _sheets.Add(dto);
        }

        if ((Model.IsUserMode || (SubjectId() is Guid owner && owner == dto.UserId)) && Model.Year == dto.Year && Model.Week == dto.Week)
        {
            ShowWeek();
        }
    }

    public void LiveTask(F_LiveHit hit)
    {
        if (!_loaded)
        {
            return;
        }

        var dto = F_Supabase.FromJson<APEX_TaskDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        _links.RemoveAll(link => link.Id == dto.Id);
        var remove = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase)
            || dto.AssignedToId is not Guid
            || dto.ProjectId is not Guid;
        if (!remove)
        {
            _links.Add(new SheetTask(
                dto.Id,
                dto.AssignedToId!.Value,
                dto.ProjectId!.Value,
                dto.ParentId,
                dto.Name,
                dto.Status,
                dto.PlannedStart,
                dto.PlannedEnd,
                dto.StartedAt,
                dto.CheckedAt,
                dto.CompletedAt,
                dto.HoursPlanned,
                dto.HoursComplete,
                dto.HoursOt,
                dto.OtNote,
                dto.CheckOnly));


        }

        ApplyLiveSheet();
        ApplyDots();
    }

    public void LiveHold(F_LiveHit hit)
    {
        if (!_loaded)
        {
            return;
        }

        var dto = F_Supabase.FromJson<APEX_TaskHoldDto>(hit.Record);
        if (dto is null || dto.TaskId == Guid.Empty)
        {
            return;
        }

        _ = ReloadHoldAsync(dto.TaskId);
    }

    private async Task ReloadHoldAsync(Guid taskId)
    {
        try
        {
            var holds = await F_Supabase.GetTaskHoldsAsync([taskId]);
            _holds[taskId] = holds
                .Where(hold => hold.Start is DateTimeOffset)
                .Select(hold => (hold.Start!.Value, hold.End ?? DateTimeOffset.Now))
                .ToList();
            ApplyLiveSheet();
        }
        catch
        {
            // The next manual refresh still loads holds.
        }
    }

    private void ApplyLiveSheet()
    {
        if (!TryMonday(out var monday))
        {
            return;
        }

        FillProjects();
        foreach (var row in Model.Rows)
        {
            if (row.IsTotal || row.Project is null)
            {
                continue;
            }

            FillTip(row, row.Project, monday, row.User?.Id);
        }
    }

    private IEnumerable<APEX_M_ProjectItem> PlannedProjectsForWeek(Guid owner)
    {
        var apexProject = Model.Projects.FirstOrDefault(IsApexOrLearning)
            ?? _projects.FirstOrDefault(IsApexOrLearning);
        if (apexProject is not null)
        {
            yield return apexProject;
        }

        if (TryMonday(out var monday))
        {
            var weekStart = new DateTimeOffset(monday.Date, DateTimeOffset.Now.Offset);
            var weekEnd = weekStart.AddDays(7);
            var plannedProjectIds = _links
                .Where(link => link.UserId == owner && TaskOverlapsWeek(link, weekStart, weekEnd))
                .Select(link => link.ProjectId)
                .ToHashSet();

            foreach (var project in Model.Projects.Where(p => plannedProjectIds.Contains(p.Id)))
            {
                if (apexProject is not null && project.Id == apexProject.Id)
                {
                    continue;
                }

                yield return project;
            }
        }
    }

    private static bool IsDraftingTeam(string? team)
    {
        if (string.IsNullOrWhiteSpace(team))
        {
            return false;
        }

        var t = team.Trim();
        return string.Equals(t, "PT&REO", StringComparison.OrdinalIgnoreCase)
            || t.IndexOf("MODEL", StringComparison.OrdinalIgnoreCase) >= 0
            || t.IndexOf("PT", StringComparison.OrdinalIgnoreCase) >= 0
            || t.IndexOf("REO", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private APEX_M_TimeSheetTypeItem? DefaultTypeForUser(APEX_M_UserItem? user)
    {
        var targetName = IsDraftingTeam(user?.Team) ? "DRAFTING" : "DESIGN";
        return Model.Types.FirstOrDefault(t => string.Equals(t.Name?.Trim(), targetName, StringComparison.OrdinalIgnoreCase))
            ?? Model.Types.FirstOrDefault();
    }

    private APEX_M_TimeSheetTypeItem? LearningType() =>
        Model.Types.FirstOrDefault(t => string.Equals(t.Name?.Trim(), "LEARNING", StringComparison.OrdinalIgnoreCase))
        ?? Model.Types.FirstOrDefault();

    private static bool IsApexOrLearning(APEX_M_ProjectItem project) =>
        project.IsTimesheet
        && (string.Equals(project.Name?.Trim(), "APEX", StringComparison.OrdinalIgnoreCase)
            || string.Equals(project.Key?.Trim(), "APEX", StringComparison.OrdinalIgnoreCase)
            || string.Equals(project.Name?.Trim(), "Learning", StringComparison.OrdinalIgnoreCase)
            || string.Equals(project.Key?.Trim(), "LEARNING", StringComparison.OrdinalIgnoreCase));

    private static int CompareTimeSheetRows(APEX_M_TimeSheetRow left, APEX_M_TimeSheetRow right)
    {
        var keyCmp = CompareProjectKey(left.Project?.Key, right.Project?.Key);
        if (keyCmp != 0)
        {
            return keyCmp;
        }

        var nameLeft = left.Project?.Name?.Trim() ?? string.Empty;
        var nameRight = right.Project?.Name?.Trim() ?? string.Empty;
        var nameCmp = string.Compare(nameLeft, nameRight, StringComparison.OrdinalIgnoreCase);
        if (nameCmp != 0)
        {
            return nameCmp;
        }

        var typeLeft = left.SelectedType?.Name?.Trim() ?? string.Empty;
        var typeRight = right.SelectedType?.Name?.Trim() ?? string.Empty;
        return string.Compare(typeLeft, typeRight, StringComparison.OrdinalIgnoreCase);
    }

    private static int CompareProjectKey(string? a, string? b)
    {
        var keyA = a?.Trim();
        var keyB = b?.Trim();
        var hasA = !string.IsNullOrWhiteSpace(keyA) && keyA != "-";
        var hasB = !string.IsNullOrWhiteSpace(keyB) && keyB != "-";

        if (!hasA && !hasB)
        {
            return 0;
        }
        if (!hasA)
        {
            return 1;
        }
        if (!hasB)
        {
            return -1;
        }

        return CompareNatural(keyA!, keyB!);
    }

    private static int CompareNatural(string x, string y)
    {
        int i = 0, j = 0;
        while (i < x.Length && j < y.Length)
        {
            if (char.IsDigit(x[i]) && char.IsDigit(y[j]))
            {
                int startI = i;
                while (i < x.Length && char.IsDigit(x[i])) i++;
                int startJ = j;
                while (j < y.Length && char.IsDigit(y[j])) j++;

                var numXStr = x.Substring(startI, i - startI);
                var numYStr = y.Substring(startJ, j - startJ);

                if (long.TryParse(numXStr, out var numX) && long.TryParse(numYStr, out var numY))
                {
                    var numCmp = numX.CompareTo(numY);
                    if (numCmp != 0) return numCmp;
                }
                else
                {
                    var strCmp = string.Compare(numXStr, numYStr, StringComparison.OrdinalIgnoreCase);
                    if (strCmp != 0) return strCmp;
                }
            }
            else
            {
                var c = char.ToUpperInvariant(x[i]).CompareTo(char.ToUpperInvariant(y[j]));
                if (c != 0) return c;
                i++;
                j++;
            }
        }
        return x.Length.CompareTo(y.Length);
    }

    private void OnRowChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (sender is not APEX_M_TimeSheetRow row || row.IsTotal)
        {
            return;
        }

        if (e.PropertyName is nameof(APEX_M_TimeSheetRow.Mon)
            or nameof(APEX_M_TimeSheetRow.Tue)
            or nameof(APEX_M_TimeSheetRow.Wed)
            or nameof(APEX_M_TimeSheetRow.Thu)
            or nameof(APEX_M_TimeSheetRow.Fri)
            or nameof(APEX_M_TimeSheetRow.Sat)
            or nameof(APEX_M_TimeSheetRow.Sun))
        {
            RefreshTotals();
            return;
        }

        if (e.PropertyName == nameof(APEX_M_TimeSheetRow.ProjectSearch))
        {
            var search = row.ProjectSearch?.Trim().TrimStart('[').TrimEnd(']');
            if (string.IsNullOrWhiteSpace(search))
            {
                row.Project = null;
            }
            else
            {
                var match = Model.Projects.FirstOrDefault(p =>
                    string.Equals(p.Title, search, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(p.Key, search, StringComparison.OrdinalIgnoreCase)
                    || p.Title.StartsWith(search, StringComparison.OrdinalIgnoreCase)
                    || (p.Key != null && p.Key.StartsWith(search, StringComparison.OrdinalIgnoreCase))
                    || (p.Name != null && p.Name.StartsWith(search, StringComparison.OrdinalIgnoreCase))
                    || (p.Key != null && p.Key.Contains(search, StringComparison.OrdinalIgnoreCase))
                    || (p.Name != null && p.Name.Contains(search, StringComparison.OrdinalIgnoreCase)));
                if (match is not null && row.Project != match)
                {
                    row.Project = match;
                }
            }
            return;
        }

        if (e.PropertyName != nameof(APEX_M_TimeSheetRow.Project))
        {
            return;
        }

        if (row.Project is not null && IsApexOrLearning(row.Project))
        {
            var learningType = LearningType();
            if (learningType is not null)
            {
                row.SelectedType = learningType;
                row.Kind = learningType.Id.ToString();
            }
        }
        else if (row.Project is not null && (row.SelectedType is null || string.Equals(row.SelectedType.Name?.Trim(), "LEARNING", StringComparison.OrdinalIgnoreCase)))
        {
            var def = DefaultTypeForUser(row.User ?? SubjectUser());
            if (def is not null)
            {
                row.SelectedType = def;
                row.Kind = def.Id.ToString();
            }
        }

        if (row.Project is null || !TryMonday(out var monday))
        {
            row.TaskLines.Clear();
            return;
        }

        FillTip(row, row.Project, monday, row.User?.Id);
    }

    private void FillTip(APEX_M_TimeSheetRow row, APEX_M_ProjectItem project, DateTime monday, Guid? specificOwner = null)
    {
        row.TaskLines.Clear();
        var weekStart = new DateTimeOffset(monday.Date, DateTimeOffset.Now.Offset);
        var weekEnd = weekStart.AddDays(7);
        var owner = specificOwner ?? row.User?.Id ?? SubjectId();
        var all = _links
            .Where(task => task.ProjectId == project.Id && TaskOverlapsWeek(task, weekStart, weekEnd))
            .ToList();
        var rows = owner is Guid userId
            ? all.Where(task => task.UserId == userId).ToList()
            : [];
        AddLine(row, project.Title, TextBrush(), FontWeights.SemiBold);
        if (rows.Count == 0)
        {
            AddLine(row, F_Lang.Get("L.NoTaskWeek"), TextBrush(), FontWeights.Normal);
            return;
        }

        var ids = rows.Select(task => task.Id).ToHashSet();
        for (var offset = 0; offset < 7; offset++)
        {
            var day = monday.Date.AddDays(offset);
            var dayStart = new DateTimeOffset(day, DateTimeOffset.Now.Offset);
            var dayEnd = dayStart.AddDays(1);
            var onDay = rows.Where(task => TrySpan(task, out var from, out var to) && from < dayEnd && to >= dayStart).ToList();
            if (onDay.Count == 0)
            {
                continue;
            }

            var net = onDay
                .Where(task => task.ParentId is null || !ids.Contains(task.ParentId.Value))
                .Sum(task => NetHours(task, all, dayStart, dayEnd).Net);
            var head = new APEX_M_TimeTipLine();
            head.Pieces.Add(new APEX_M_TimeTipPiece { Text = DayHead(day), Brush = TextBrush(), Weight = FontWeights.SemiBold });
            head.Pieces.Add(new APEX_M_TimeTipPiece
            {
                Text = "    " + F_Lang.Get("L.Net") + " " + Hours(net) + "h",
                Brush = NetBrush,
                Weight = FontWeights.SemiBold
            });
            row.TaskLines.Add(head);
            var dayIds = onDay.Select(task => task.Id).ToHashSet();
            foreach (var root in onDay.Where(task => task.ParentId is null || !dayIds.Contains(task.ParentId.Value)).OrderBy(task => task.PlannedStart ?? task.StartedAt))
            {
                WriteDay(row, root, 0, onDay, all, dayStart, dayEnd);
            }
        }
    }



    private void WriteDay(
        APEX_M_TimeSheetRow row,
        SheetTask task,
        int depth,
        List<SheetTask> onDay,
        List<SheetTask> family,
        DateTimeOffset dayStart,
        DateTimeOffset dayEnd)
    {
        var pad = new string(' ', depth * 2);
        var title = pad + (string.IsNullOrWhiteSpace(task.Name) ? "-" : task.Name) + " · " + StatusName(task.Status);
        AddLine(row, title, TextBrush(), FontWeights.Normal);
        if (TrySpan(task, out var from, out var to))
        {
            var clipFrom = from > dayStart ? from : dayStart;
            var clipTo = to < dayEnd ? to : dayEnd;
            AddLine(row, pad + Clock(clipFrom) + " – " + Clock(clipTo), ClockBrush, FontWeights.Normal);
        }

        var hours = NetHours(task, family, dayStart, dayEnd);
        if (hours.Net <= 0 && hours.Check > 0)
        {
            AddLine(row, pad + Hours(hours.Gross) + "h · " + F_Lang.Get("L.OnlyCheck"), CheckBrush, FontWeights.SemiBold);
        }
        else
        {
            var line = new APEX_M_TimeTipLine();
            line.Pieces.Add(new APEX_M_TimeTipPiece { Text = pad + Hours(hours.Net) + "h", Brush = NetBrush, Weight = FontWeights.SemiBold });
            if (hours.Check > 0)
            {
                line.Pieces.Add(new APEX_M_TimeTipPiece
                {
                    Text = "  − " + F_Lang.Get("L.OnlyCheck") + " " + Hours(hours.Check) + "h",
                    Brush = CheckBrush,
                    Weight = FontWeights.SemiBold
                });
            }

            if (hours.Hold > 0)
            {
                line.Pieces.Add(new APEX_M_TimeTipPiece
                {
                    Text = "  − " + F_Lang.Get("L.Hold") + " " + Hours(hours.Hold) + "h",
                    Brush = HoldBrush,
                    Weight = FontWeights.SemiBold
                });
            }

            row.TaskLines.Add(line);
        }

        if (task.HoursOt is > 0 && task.CompletedAt?.ToLocalTime().Date == dayStart.Date)
        {
            var ot = "OT " + Hours(task.HoursOt) + "h";
            if (!string.IsNullOrWhiteSpace(task.OtNote))
            {
                ot += " · " + task.OtNote;
            }

            AddLine(row, pad + ot, OtBrush, FontWeights.Normal);
        }

        foreach (var child in onDay.Where(item => item.ParentId == task.Id).OrderBy(item => item.PlannedStart ?? item.StartedAt))
        {
            WriteDay(row, child, depth + 1, onDay, family, dayStart, dayEnd);
        }
    }

    private (double Gross, double Check, double Hold, double Net) NetHours(SheetTask task, List<SheetTask> family, DateTimeOffset dayStart, DateTimeOffset dayEnd)
    {
        if (!TrySpan(task, out var from, out var to))
        {
            return (0, 0, 0, 0);
        }

        var clipFrom = from > dayStart ? from : dayStart;
        var clipTo = to < dayEnd ? to : dayEnd;
        if (clipTo <= clipFrom)
        {
            return (0, 0, 0, 0);
        }

        var weekend = clipFrom.LocalDateTime.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday
            || !string.IsNullOrWhiteSpace(task.OtNote);
        var gross = F_Date.WorkHours(clipFrom, clipTo, weekend);

        // Vá»›i task a cÃ³ task child b lÃ  only check true thÃ¬ task a = task a - task b
        // Náº¿u khÃ´ng cÃ³ task child hoáº·c task child khÃ´ng pháº£i only check thÃ¬ tÃ­nh bÃ¬nh thÆ°á»ng (vÃ¬ báº£n thÃ¢n mÃ¬nh cÅ©ng Ä‘ang lÃ m task Ä‘Ã³)
        var checkChildren = family
            .Where(item => item.ParentId == task.Id && item.CheckOnly)
            .DistinctBy(item => item.Id)
            .ToList();

        var workIntervals = new List<(DateTimeOffset Start, DateTimeOffset End)> { (clipFrom, clipTo) };
        foreach (var child in checkChildren)
        {
            if (!TrySpan(child, out var childFrom, out var childTo))
            {
                continue;
            }

            var nextIntervals = new List<(DateTimeOffset Start, DateTimeOffset End)>();
            foreach (var (iStart, iEnd) in workIntervals)
            {
                if (childTo <= iStart || childFrom >= iEnd)
                {
                    nextIntervals.Add((iStart, iEnd));
                }
                else
                {
                    if (iStart < childFrom)
                    {
                        nextIntervals.Add((iStart, childFrom));
                    }
                    if (childTo < iEnd)
                    {
                        nextIntervals.Add((childTo, iEnd));
                    }
                }
            }
            workIntervals = nextIntervals;
            if (workIntervals.Count == 0)
            {
                break;
            }
        }

        var workHours = workIntervals.Sum(span => F_Date.WorkHours(span.Start, span.End, weekend));
        workHours = Math.Min(gross, Math.Round(workHours, 2));
        var check = Math.Max(0, Math.Round(gross - workHours, 2));

        var hold = 0d;
        if (_holds.TryGetValue(task.Id, out var holds))
        {
            foreach (var span in holds)
            {
                foreach (var wSpan in workIntervals)
                {
                    hold += OverlapHours(wSpan.Start, wSpan.End, span.Start, span.End, weekend);
                }
            }
        }

        hold = Math.Min(workHours, Math.Round(hold, 2));
        return (gross, check, hold, Math.Max(0, Math.Round(workHours - hold, 2)));
    }

    private static double OverlapHours(DateTimeOffset from, DateTimeOffset to, DateTimeOffset otherFrom, DateTimeOffset otherTo, bool weekend)
    {
        var start = from > otherFrom ? from : otherFrom;
        var end = to < otherTo ? to : otherTo;
        if (end <= start)
        {
            return 0;
        }

        return F_Date.WorkHours(start, end, weekend);
    }

    private static bool TrySpan(SheetTask task, out DateTimeOffset from, out DateTimeOffset to)
    {
        DateTimeOffset? start = null;
        if (task.StartedAt.HasValue && task.PlannedStart.HasValue)
        {
            start = task.StartedAt.Value < task.PlannedStart.Value ? task.StartedAt.Value : task.PlannedStart.Value;
        }
        else
        {
            start = task.StartedAt ?? task.PlannedStart ?? task.PlannedEnd;
        }

        DateTimeOffset? end = null;
        if (task.CompletedAt.HasValue && task.PlannedEnd.HasValue)
        {
            end = task.CompletedAt.Value > task.PlannedEnd.Value ? task.CompletedAt.Value : task.PlannedEnd.Value;
        }
        else
        {
            end = task.CompletedAt ?? task.PlannedEnd ?? task.StartedAt ?? task.PlannedStart;
        }

        if (start is null || end is null)
        {
            from = default;
            to = default;
            return false;
        }

        from = start.Value;
        to = end.Value < start.Value ? start.Value : end.Value;
        return true;
    }

    private static void AddLine(APEX_M_TimeSheetRow row, string text, Brush brush, FontWeight weight)
    {
        var line = new APEX_M_TimeTipLine();
        line.Pieces.Add(new APEX_M_TimeTipPiece { Text = text, Brush = brush, Weight = weight });
        row.TaskLines.Add(line);
    }

    private static string DayHead(DateTime day)
    {
        var key = day.DayOfWeek switch
        {
            DayOfWeek.Monday => "L.Mon",
            DayOfWeek.Tuesday => "L.Tue",
            DayOfWeek.Wednesday => "L.Wed",
            DayOfWeek.Thursday => "L.Thu",
            DayOfWeek.Friday => "L.Fri",
            DayOfWeek.Saturday => "L.Sat",
            _ => "L.Sun"
        };
        return F_Lang.Get(key) + " " + day.ToString("dd/MM");
    }

    private static Brush TextBrush()
    {
        if (System.Windows.Application.Current?.TryFindResource("BaseForeground") is Brush brush)
        {
            return brush;
        }

        return Brushes.Black;
    }

    private static readonly SolidColorBrush NetBrush = Freeze(Color.FromRgb(46, 160, 90));
    private static readonly SolidColorBrush CheckBrush = Freeze(Color.FromRgb(214, 137, 16));
    private static readonly SolidColorBrush HoldBrush = Freeze(Color.FromRgb(192, 72, 58));
    private static readonly SolidColorBrush ClockBrush = Freeze(Color.FromRgb(47, 128, 196));
    private static readonly SolidColorBrush OtBrush = Freeze(Color.FromRgb(123, 94, 167));

    private static SolidColorBrush Freeze(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }

    private static string StatusName(int status) => status switch
    {
        0 => F_Lang.Get("L.Complete"),
        1 => F_Lang.Get("L.New"),
        2 => F_Lang.Get("L.Start"),
        3 => F_Lang.Get("L.Checked"),
        4 => F_Lang.Get("L.ReChecked"),
        5 => F_Lang.Get("L.Hold"),
        _ => status.ToString(CultureInfo.InvariantCulture)
    };

    private static string Clock(DateTimeOffset? value) =>
        value is null || value.Value.Year < 1900 ? "-" : value.Value.ToLocalTime().ToString("dd/MM HH:mm");

    private static string Hours(double? value) =>
        value is null ? "-" : value.Value.ToString("0.##", CultureInfo.InvariantCulture);

    private sealed record SheetTask(
        Guid Id,
        Guid UserId,
        Guid ProjectId,
        Guid? ParentId,
        string? Name,
        int Status,
        DateTimeOffset? PlannedStart,
        DateTimeOffset? PlannedEnd,
        DateTimeOffset? StartedAt,
        DateTimeOffset? CheckedAt,
        DateTimeOffset? CompletedAt,
        double? HoursPlanned,
        double? HoursComplete,
        double? HoursOt,
        string? OtNote,
        bool CheckOnly);

    private static double HourOrZero(string? text)
    {
        try
        {
            return Hour(text) ?? 0;
        }
        catch
        {
            return 0;
        }
    }
}
