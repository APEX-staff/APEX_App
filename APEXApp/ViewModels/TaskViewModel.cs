using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Windows;
using System.Windows.Data;
using System.Windows.Media.Imaging;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class TaskViewModel : ObservableObject
{
    [ObservableProperty]
    private APEX_M_Task model = new();

    [ObservableProperty]
    private APEX_M app = new();

    public ListCollectionView TasksView { get; private set; }

    public ListCollectionView TasksGridView { get; private set; }

    public ListCollectionView FilterProjectsView { get; private set; }

    public ListCollectionView DialogProjectsView { get; private set; }

    public ListCollectionView DialogUsersView { get; private set; }

    private static readonly Dictionary<Guid, HashSet<Guid>> _projectUsers = [];

    private readonly HashSet<Guid> _sessionBorrowed = [];

    private bool _borrowPickQuiet;

    private readonly Dictionary<Guid, string> _borrowLines = [];

    private static bool _projectUsersLoaded;

    private static int _projectUserLoad;

    public event Action? FilterChanged;

    public bool CanAssign => F_Permission.CanAssignTask(App.Settings.SelectedRole);

    public bool ShowByColumn => IsPlanWorkspace || !_canAssignCached || Model.IsAssignedToMe;

    public bool ShowToColumn => !IsPlanWorkspace && _canAssignCached && Model.IsAssignedByMe;

    [ObservableProperty]
    private bool isPlanWorkspace;

    public string AssignTrueLabel => F_Lang.Get(IsPlanWorkspace ? "L.OfMe" : "L.AssignedToMe");

    public string AssignFalseLabel => F_Lang.Get(IsPlanWorkspace ? "L.Shared" : "L.AssignedByMe");

    public bool ShowAssignToggle => CanAssign;

    public bool ShowNewTask => CanAssign;

    public bool ShowAssigneePick => CanAssign;

    private readonly HashSet<int> _checkedStatuses = [];
    private bool _statusFilterActive;
    private bool _seeDeleted;
    private bool _assignedToMe;
    private bool _assignedByMe;
    private Guid? _currentUserId;
    private Guid? _filterProjectId;
    private string _search = string.Empty;
    private bool _canAssignCached;
    private bool _seeAllTasks;
    private F_TaskCalendar.DateFilter _dateFilter;
    private (DateTimeOffset Start, DateTimeOffset End)? _loadedWindow;
    private readonly List<(DateTimeOffset Start, DateTimeOffset End)> _loadedRanges = [];
    private bool _statusSync;
    private readonly bool _planWorkspace;
    private readonly List<F_TaskType.Row> _taskTypes = [];

    public MessageViewModel? Messages { get; set; }
    public NotifyViewModel? Notify { get; set; }

    [ObservableProperty]
    private APEX_M_MessageThread? taskChatThread;
    private readonly Dictionary<Guid, APEXApp.Supabase.Models.APEX_TaskShareDto> _myShares = [];
    private readonly Dictionary<Guid, List<APEX_M_TaskFileItem>> _fileCache = [];

    public TaskViewModel() : this(false)
    {
    }

    protected TaskViewModel(bool planWorkspace)
    {
        _planWorkspace = planWorkspace;
        IsPlanWorkspace = planWorkspace;
        TasksView = CreateTasksView(Model);
        TasksGridView = CreateTasksView(Model);
        FilterProjectsView = CreateProjectView(Model.Projects, () => Model.ProjectSearch);
        DialogProjectsView = CreateProjectView(Model.Projects, () => Model.Dialog.ProjectSearch);
        DialogUsersView = CreateUserView(Model.Users, () => Model.Dialog.UserSearch);
        HookModel(null, Model);
        HookApp(null, App);
        F_Lang.Changed += ApplyUiLanguage;
        F_Presence.Changed += RefreshUserBusy;
        F_Color.TaskStatusColorChanged += RefreshTaskStatusColors;
    }

    private void RefreshTaskStatusColors()
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is null || dispatcher.CheckAccess())
        {
            foreach (var task in Model.Tasks)
            {
                task.StatusBackground = F_Color.ForTaskStatus(task.Status);
            }
            return;
        }

        dispatcher.Invoke(() =>
        {
            foreach (var task in Model.Tasks)
            {
                task.StatusBackground = F_Color.ForTaskStatus(task.Status);
            }
        });
    }

    private void ApplyUiLanguage()
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(ApplyUiLanguage);
            return;
        }

        foreach (var status in Model.StatusFilters)
        {
            status.Name = status.Status is int code
                ? APEX_M_TaskStatus.Label(code)
                : F_Lang.Get("L.All");
        }

        foreach (var item in Model.Tasks)
        {
            item.StatusName = APEX_M_TaskStatus.Label(item.Status);
        }

        if (Model.Dialog.IsFormOpen)
        {
            Model.Dialog.FormTitle = Model.Dialog.IsDuplicateMode
                ? F_Lang.Get("L.DuplicateTask")
                : Model.Dialog.IsEdit ? F_Lang.Get("L.EditTask") : F_Lang.Get("L.NewTask");
        }

        OnPropertyChanged(nameof(AssignTrueLabel));
        OnPropertyChanged(nameof(AssignFalseLabel));
    }

    public void Bind(APEX_M app, APEX_M_Task model)
    {
        App = app;
        Model = model;
        IsPlanWorkspace = _planWorkspace;
        ApplyAssignedDefault();
        OnPropertyChanged(nameof(CanAssign));
    }

    partial void OnModelChanged(APEX_M_Task? oldValue, APEX_M_Task newValue)
    {
        HookModel(oldValue, newValue);
        TasksView = CreateTasksView(newValue);
        TasksGridView = CreateTasksView(newValue);
        FilterProjectsView = CreateProjectView(newValue.Projects, () => newValue.ProjectSearch);
        DialogProjectsView = CreateProjectView(newValue.Projects, () => newValue.Dialog.ProjectSearch);
        DialogUsersView = CreateUserView(newValue.Users, () => newValue.Dialog.UserSearch);
        OnPropertyChanged(nameof(TasksView));
        OnPropertyChanged(nameof(TasksGridView));
        OnPropertyChanged(nameof(FilterProjectsView));
        OnPropertyChanged(nameof(DialogProjectsView));
        OnPropertyChanged(nameof(DialogUsersView));
        NotifyFormCommands();
    }

    partial void OnAppChanged(APEX_M? oldValue, APEX_M newValue)
    {
        HookApp(oldValue, newValue);
        OnPropertyChanged(nameof(CanAssign));
        OnPropertyChanged(nameof(ShowByColumn));
        OnPropertyChanged(nameof(ShowToColumn));
        ApplyAssignedDefault();
        RefreshActionFlags();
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
        var month = Model.FilterMonth ?? DateTime.Now.Month;
        var year = Model.FilterYear ?? DateTime.Now.Year;
        var need = F_TaskCalendar.AdjacentMonths(month, year);
        var missing = F_TaskCalendar.MissingSlices(_loadedRanges, need);
        if (missing.Count == 0 && Model.Tasks.Count > 0)
        {
            RefreshVisibleTasks();
            RefreshUserBusy();
            return;
        }

        if (!silent)
        {
            Model.IsBusy = true;
        }

        Model.Error = null;
        try
        {
            if (Model.Projects.Count == 0 || Model.Users.Count == 0)
            {
                var projectsTask = Model.Projects.Count == 0
                    ? F_Supabase.GetProjectsAsync(cancellationToken)
                    : Task.FromResult<IReadOnlyList<APEXApp.Supabase.Models.APEX_ProjectDto>>([]);
                var usersTask = Model.Users.Count == 0
                    ? F_Supabase.GetUsersAsync(cancellationToken)
                    : Task.FromResult<IReadOnlyList<APEXApp.Supabase.Models.APEX_UserDto>>([]);
                await Task.WhenAll(projectsTask, usersTask);
                if (Model.Projects.Count == 0)
                {
                    FillTaskProjects(projectsTask.Result);
                }

                if (Model.Users.Count == 0)
                {
                    FillTaskUsers(usersTask.Result);
                }
            }

            if (!_projectUsersLoaded)
            {
                await LoadProjectUsersAsync(cancellationToken);
            }

            var projects = Model.Projects.ToDictionary(item => item.Id);
            var users = Model.Users.ToDictionary(item => item.Id);
#if DEBUG
            var allRows = await F_Supabase.GetAllTasksAsync(cancellationToken);
            var allItems = allRows.Select(dto => MapTask(dto, projects, users)).ToList();
            await BindHoldsAsync(allItems, cancellationToken);
            MergeOrPatchTasks(allItems);
#else
            foreach (var slice in missing)
            {
                var rows = await F_Supabase.GetTasksAsync(slice.Start, slice.End, cancellationToken);
                var items = rows.Select(dto => MapTask(dto, projects, users)).ToList();
                await BindHoldsAsync(items, cancellationToken);
                await BindUnreadAsync(items, cancellationToken);
                await BindReactionsAsync(items, cancellationToken);
                MergeOrPatchTasks(items);
                F_TaskCalendar.UnionRange(_loadedRanges, slice);
            }
#endif

            _loadedWindow = _loadedRanges.Count == 0
                ? need
                : (_loadedRanges[0].Start, _loadedRanges[^1].End);

            RefreshPickViews();
            await LoadTaskTypesAsync(cancellationToken);
            SeedFolders();
            await BindSharesAsync(cancellationToken);
            try
            {
                var activeTasks = await F_Supabase.GetActiveTasksAsync(cancellationToken);
                foreach (var at in activeTasks)
                {
                    F_Presence.TrackTask(at.Id, at.AssignedToId ?? Guid.Empty, at.Status, string.Equals(at.Layout, "delete", StringComparison.OrdinalIgnoreCase));
                }
            }
            catch
            {
            }
            foreach (var task in Model.Tasks)
            {
                F_Presence.TrackTask(task.Id, task.AssignedToId ?? Guid.Empty, task.Status, task.IsDeleted || string.Equals(task.Layout, "delete", StringComparison.OrdinalIgnoreCase));
            }
            RefreshUserBusy();
            UpdateBadges();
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
    private async Task RefreshAsync(CancellationToken cancellationToken)
    {
        _loadedRanges.Clear();
        _loadedWindow = null;
        await LoadAsync(cancellationToken);
    }

    [RelayCommand(CanExecute = nameof(CanCreateTask))]
    private void AddTask()
    {
        ResetForm();
        Model.Dialog.IsFilesOpen = false;
        Model.Dialog.IsFormFilesOpen = false;
        Model.Dialog.FormTitle = F_Lang.Get("L.NewTask");
        Model.Dialog.DuplicateSupport = "_";
        var form = new APEX_M_TaskForm
        {
            AssignedTo = Model.Users.FirstOrDefault(user => user.Id == App.CurrentUser?.Id),
            Folder = "YYMMDD",
            CheckOnly = true,
            Day = 1,
            PlannedStart = DateTime.Now,
            CountWeekend = DateTime.Now.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday
        };
        F_Date.ApplyNewTaskTimes(form);
        Model.Dialog.Form = form;
        Model.Dialog.Form.PropertyChanged += OnFormPropertyChanged;
        if (IsPlanWorkspace)
        {
            LockSelfAssignee();
        }

        SeedFolders();
        Model.Dialog.IsFormOpen = true;
        SaveTaskCommand.NotifyCanExecuteChanged();
    }

    private void LockSelfAssignee()
    {
        var me = Model.Users.FirstOrDefault(user => user.Id == App.CurrentUser?.Id);
        Model.Dialog.Form.AssignedTo = me;
        Model.Dialog.UserSearch = me?.Name ?? string.Empty;
        Model.Dialog.LockAssignee = true;
    }

    [RelayCommand(CanExecute = nameof(CanSaveTask))]
    private async Task SaveTaskAsync(CancellationToken cancellationToken)
    {
        if (Model.Dialog.Form.Project?.Id is null || Model.Dialog.Form.AssignedTo?.Id is null)
        {
            return;
        }

        try
        {
            if (FillOverlapBusy())
            {
                var names = string.Join(", ", Model.Dialog.OverlapBusyTasks.Select(item => item.Name).Where(name => !string.IsNullOrWhiteSpace(name)));
                F_Toast.Push(App, string.IsNullOrWhiteSpace(names)
                    ? "Cannot assign: overlapping tasks that are not only check."
                    : "Cannot assign: overlapping tasks that are not only check (" + names + ").");
                return;
            }

            await CommitSaveAsync(cancellationToken);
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
        Model.Dialog.IsFormFilesOpen = false;
        ResetForm();
    }

    private void ResetForm()
    {
        Model.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;
        Model.Dialog.Form = new APEX_M_TaskForm();
        F_Date.ApplyNewTaskTimes(Model.Dialog.Form);
        Model.Dialog.IsEdit = false;
        Model.Dialog.IsDuplicateMode = false;
        Model.Dialog.DuplicateParentId = null;
        Model.Dialog.EditTarget = null;
        Model.Dialog.LockAssignee = false;
        Model.Dialog.ProjectSearch = string.Empty;
        Model.Dialog.UserSearch = string.Empty;
        Model.Dialog.FormFiles.Clear();
        Model.Dialog.AssigneeTasks.Clear();
        Model.Dialog.OverlapBusyTasks.Clear();
        Model.Dialog.BorrowOpen = false;
        Model.Dialog.BorrowReason = string.Empty;
        Model.Dialog.BorrowRequestId = null;
        Model.Dialog.BorrowPicks.Clear();
        _sessionBorrowed.Clear();
        _borrowLines.Clear();
        DialogUsersView.Refresh();
    }

    [RelayCommand]
    private async Task StartTaskAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is null || !task.EnableStart)
        {
            return;
        }

        var payload = new Dictionary<string, object?>
        {
            ["status"] = 2,
            ["update_by_id"] = App.CurrentUser?.Id
        };
        if (task.StartedAt is null)
        {
            payload["started_at"] = DateTimeOffset.Now;
            task.StartedAt = DateTimeOffset.Now;
        }

        await PatchStatusAsync(task, 2, payload, cancellationToken);
    }

    [RelayCommand]
    private async Task CheckTaskAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is not { EnableCheck: true })
        {
            return;
        }

        task.CheckedAt = DateTimeOffset.Now;
        await SendQueuedAsync(task, "Check", cancellationToken);
        await PatchStatusAsync(task, 3, new Dictionary<string, object?>
        {
            ["status"] = 3,
            ["checked_at"] = task.CheckedAt,
            ["update_by_id"] = App.CurrentUser?.Id
        }, cancellationToken, () => task is { EnableCheck: true });
        BindTooltips([task]);
    }

    [RelayCommand]
    private async Task RecheckTaskAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is not { EnableRecheck: true })
        {
            return;
        }

        await SendQueuedAsync(task, "Recheck", cancellationToken);
        await PatchStatusAsync(task, 4, new Dictionary<string, object?>
        {
            ["status"] = 4,
            ["update_by_id"] = App.CurrentUser?.Id
        }, cancellationToken, () => task is { EnableRecheck: true });
    }

    [RelayCommand]
    private async Task CompleteTaskAsync(APEX_M_TaskItem? task)
    {
        if (task is null || !task.EnableComplete)
        {
            return;
        }

        Model.Dialog.CommentTarget = task;
        Model.Dialog.CommentText = string.IsNullOrWhiteSpace(task.ReviewComment) ? "Very good!" : task.ReviewComment;
        Model.Dialog.IsCommentOpen = true;
    }

    [RelayCommand]
    private void CloseComment() => Model.Dialog.IsCommentOpen = false;

    [RelayCommand]
    private async Task SaveCommentAsync(CancellationToken cancellationToken)
    {
        var task = Model.Dialog.CommentTarget;
        if (task is null || !task.EnableComplete)
        {
            return;
        }

        var comment = string.IsNullOrWhiteSpace(Model.Dialog.CommentText) ? "Very good!" : Model.Dialog.CommentText.Trim();
        var now = DateTimeOffset.Now;
        foreach (var item in ChildrenOf(task))
        {
            if (item.IsDeleted || item.Status == 0)
            {
                continue;
            }

            await CompleteNodeAsync(item, comment, now, cancellationToken);
        }

        Model.Dialog.IsCommentOpen = false;
        Model.Dialog.CommentTarget = null;
        RefreshVisibleTasks();
        UpdateBadges();
    }

    private async Task CompleteNodeAsync(
        APEX_M_TaskItem item,
        string comment,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var weekend = !string.IsNullOrWhiteSpace(item.OtNote);
        var from = item.StartedAt ?? item.PlannedStart ?? now;
        var hours = F_Date.WorkHours(from, now, weekend);
        var ot = weekend ? hours : F_Date.OvertimeHours(item.StartedAt ?? item.PlannedStart, now);
        item.ReviewComment = comment;
        item.CompletedAt = now;
        item.Progress = 100;
        item.HoursComplete = hours;
        item.HoursOt = ot;
        var payload = new Dictionary<string, object?>
        {
            ["status"] = 0,
            ["completed_at"] = now,
            ["review_comment"] = comment,
            ["progress"] = 100,
            ["hours_complete"] = hours,
            ["hours_ot"] = ot,
            ["update_by_id"] = App.CurrentUser?.Id
        };
        if (item.StartedAt is null)
        {
            item.StartedAt = from;
            payload["started_at"] = from;
        }
        await PatchStatusAsync(item, 0, payload, cancellationToken);
        var byId = Model.Tasks.ToDictionary(t => t.Id);
        var root = byId.TryGetValue(item.RootId, out var rootItem) ? rootItem : item;
        ApplyHours(item, root);
        ApplyVisual(item);
        BindTooltips([item]);
        F_Mail.SendComplete(
            item.AssignedToUser?.Email,
            (item.ProjectKey ?? string.Empty) + " : " + item.Name,
            item.Name,
            item.Detail,
            now.LocalDateTime,
            App.CurrentUser?.Name);
    }

    [RelayCommand]
    private async Task HoldTaskAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is null || task.Status == 0 || !task.EnableHold)
        {
            return;
        }

        try
        {
            await ToggleHoldAsync(task, cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task ToggleHoldAsync(APEX_M_TaskItem task, CancellationToken cancellationToken)
    {
        if (task.Status == 5)
        {
            var open = await F_Supabase.GetOpenHoldAsync(task.Id, cancellationToken);
            var restore = open is { Status: >= 0 and <= 4 } ? open.Status : FallbackResumeStatus(task);
            var now = DateTimeOffset.Now;
            var holdHours = open?.Start is DateTimeOffset holdStart ? F_Date.WorkHours(holdStart, now) : 0;
            DateTimeOffset? plannedEnd = task.PlannedEnd is DateTimeOffset planEnd
                ? F_Date.AddWorkHours(planEnd, holdHours)
                : task.PlannedEnd;
            await PatchStatusAsync(task, restore, new Dictionary<string, object?>
            {
                ["status"] = restore,
                ["planned_end"] = plannedEnd,
                ["update_by_id"] = App.CurrentUser?.Id
            }, cancellationToken);
            if (plannedEnd is DateTimeOffset nextEnd)
            {
                task.PlannedEnd = nextEnd;
                task.DeadlineText = F_TaskCalendar.Stamp(nextEnd);
            }

            if (open is not null)
            {
                await F_Supabase.CloseTaskHoldAsync(open.Id, cancellationToken);
            }

            await BindHoldsAsync([task], cancellationToken);
            return;
        }

        await F_Supabase.InsertTaskHoldAsync(new
        {
            id = Guid.NewGuid(),
            task_id = task.Id,
            status = task.Status,
            start = DateTimeOffset.Now
        }, cancellationToken);
        await PatchStatusAsync(task, 5, new Dictionary<string, object?>
        {
            ["status"] = 5,
            ["update_by_id"] = App.CurrentUser?.Id
        }, cancellationToken);
        await BindHoldsAsync([task], cancellationToken);
    }

    private static int FallbackResumeStatus(APEX_M_TaskItem task) =>
        task.StartedAt is not null ? 2 : 1;

    [RelayCommand]
    private async Task ReactLikeAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken) =>
        await SetReactionAsync(task, "like", cancellationToken);

    [RelayCommand]
    private async Task ReactLoveAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken) =>
        await SetReactionAsync(task, "love", cancellationToken);

    [RelayCommand]
    private async Task ReactHahaAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken) =>
        await SetReactionAsync(task, "haha", cancellationToken);

    [RelayCommand]
    private async Task ReactWowAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken) =>
        await SetReactionAsync(task, "wow", cancellationToken);

    [RelayCommand]
    private async Task ReactSadAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken) =>
        await SetReactionAsync(task, "sad", cancellationToken);

    [RelayCommand]
    private async Task ReactAngryAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken) =>
        await SetReactionAsync(task, "angry", cancellationToken);

    [RelayCommand]
    private async Task OpenFilesAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is null)
        {
            return;
        }

        Model.Dialog.IsFormOpen = false;
        Model.Dialog.FileTarget = task;
        Model.Dialog.IsFilesOpen = true;
        if (_fileCache.TryGetValue(task.Id, out var cached))
        {
            BindFiles(cached);
        }
        else
        {
            await ReloadFilesAsync(cancellationToken);
        }
        await MarkReadAsync(task, chat: false, file: true);
    }

    [RelayCommand]
    private void CloseFiles()
    {
        Model.Dialog.IsFilesOpen = false;
        Model.Dialog.FileTarget = null;
        Model.Dialog.Files.Clear();
        Model.Dialog.FileGroups.Clear();
    }

    [RelayCommand]
    private async Task AddFileAsync(CancellationToken cancellationToken)
    {
        if (Model.Dialog.FileTarget is null)
        {
            return;
        }

        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true };
        if (dialog.ShowDialog() != true || dialog.FileNames.Length == 0)
        {
            return;
        }

        try
        {
            var task = Model.Dialog.FileTarget!;
            var group = await GroupForStatusAsync(task, cancellationToken);
            var isCheckStage = task.Status is (3 or 4);
            try
            {
                await F_Nas.CopyAsync(task, isCheckStage, dialog.FileNames, cancellationToken);
            }
            catch (Exception ex)
            {
                F_Toast.Push(App, ex.Message);
            }

            foreach (var filePath in dialog.FileNames)
            {
                var name = System.IO.Path.GetFileName(filePath);
                var key = await F_Supabase.PutStorageAsync(
                    F_Supabase.BucketTaskFile,
                    F_Supabase.ObjectName(task.Id, name),
                    filePath,
                    cancellationToken);
                await F_Supabase.InsertTaskFileAsync(new
                {
                    id = Guid.NewGuid(),
                    task_id = task.Id,
                    file_name = name,
                    storage_key = key,
                    file_group = group,
                    created_at = DateTimeOffset.Now
                }, cancellationToken);
            }
            await ReloadFilesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task DeleteFileAsync(APEX_M_TaskFileItem? file, CancellationToken cancellationToken)
    {
        if (file is null)
        {
            return;
        }

        try
        {
            await F_Supabase.DeleteTaskFileAsync(file.Id, cancellationToken);
            await ReloadFilesAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private void OpenFile(APEX_M_TaskFileItem? file)
    {
        if (file is null)
        {
            return;
        }

        OpenStored(file.FileName, file.StorageKey);
    }

    [RelayCommand]
    private void OpenLine(APEX_M_TaskChatItem? item) => OpenChatMedia(item);

    [RelayCommand]
    private void DownloadLine(APEX_M_TaskChatItem? item) => DownloadChatMedia(item);

    [RelayCommand]
    private void OpenChatMedia(APEX_M_TaskChatItem? item)
    {
        if (item is null || !item.HasFile)
        {
            return;
        }

        OpenStored(item.FileName, item.FileData);
    }

    [RelayCommand]
    private void CloseImageViewer()
    {
        Model.IsImageViewerOpen = false;
        Model.ViewerImage = null;
        Model.ViewerMedia = null;
        Model.ViewerWeb = null;
        Model.ViewerBusy = false;
        Model.ViewerAlbum = [];
        Model.ViewerHasMany = false;
        Model.ViewerLabel = "";
        if (Messages?.Model.IsTaskViewerOpen == true)
        {
            Messages.CloseImageViewerCommand.Execute(null);
        }
    }

    [RelayCommand]
    private void PrevImage()
    {
        if (Messages?.Model.IsTaskViewerOpen == true)
        {
            Messages.PrevImageCommand.Execute(null);
            return;
        }

        StepImage(-1);
    }

    [RelayCommand]
    private void NextImage()
    {
        if (Messages?.Model.IsTaskViewerOpen == true)
        {
            Messages.NextImageCommand.Execute(null);
            return;
        }

        StepImage(1);
    }

    private void StepImage(int delta)
    {
        if (!Model.IsImageViewerOpen || Model.ViewerAlbum.Count == 0)
        {
            return;
        }

        var count = Model.ViewerAlbum.Count;
        ShowViewerAt((Model.ViewerIndex + delta + count) % count);
    }

    private void OpenAlbum(IReadOnlyList<string> urls, string? current)
    {
        var album = urls
            .Where(url => !string.IsNullOrWhiteSpace(url))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (album.Count == 0 && !string.IsNullOrWhiteSpace(current))
        {
            album.Add(current);
        }

        if (album.Count == 0)
        {
            return;
        }

        var index = album.FindIndex(url => string.Equals(url, current, StringComparison.OrdinalIgnoreCase));
        Model.ViewerAlbum = album;
        _ = ShowViewerAtAsync(index < 0 ? 0 : index);
    }

    private int _viewerGen;

    private async Task ShowViewerAtAsync(int index)
    {
        if (index < 0 || index >= Model.ViewerAlbum.Count)
        {
            return;
        }

        var url = Model.ViewerAlbum[index];
        var gen = ++_viewerGen;
        Model.ViewerIndex = index;
        Model.ViewerKind = F_File.ViewKind(url);
        Model.ViewerHasMany = Model.ViewerAlbum.Count > 1;
        Model.ViewerLabel = (index + 1) + " / " + Model.ViewerAlbum.Count;
        Model.IsImageViewerOpen = true;
        Model.ViewerBusy = F_Cache.Peek(url) is null;
        Model.ViewerImage = Model.ViewerKind == "image" ? (F_Cache.Peek(url) ?? url) : null;
        Model.ViewerMedia = null;
        Model.ViewerWeb = null;

        var view = await F_File.PrepareViewAsync(url);
        if (gen != _viewerGen)
        {
            return;
        }

        Model.ViewerKind = view.Kind;
        Model.ViewerImage = view.Image;
        Model.ViewerMedia = view.Media;
        Model.ViewerWeb = view.Web;
        Model.ViewerBusy = false;
        if (view.Kind == "file")
        {
            Model.IsImageViewerOpen = false;
            F_File.OpenExternal(null, view.Local ?? url);
        }
    }

    private void ShowViewerAt(int index) => _ = ShowViewerAtAsync(index);

    private List<string> ChatMedia()
    {
        var fromChat = Model.ChatGroups
            .SelectMany(group => group.Messages)
            .Where(item => F_File.CanView(item.FileData, item.FileName))
            .Select(item => item.FileData!);
        var fromFiles = Model.Dialog.IsFilesOpen
            ? Model.Dialog.Files
                .Where(file => F_File.CanView(file.StorageKey, file.FileName))
                .Select(file => file.StorageKey!)
            : [];
        return fromChat.Concat(fromFiles)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private void OpenStored(string? fileName, string? data)
    {
        if (string.IsNullOrWhiteSpace(data) && string.IsNullOrWhiteSpace(fileName))
        {
            return;
        }

        if (F_File.CanView(data, fileName))
        {
            OpenAlbum(ChatMedia(), data);
            return;
        }

        _ = OpenCachedAsync(fileName, data);
    }

    private static async Task OpenCachedAsync(string? fileName, string? url)
    {
        var local = await F_Cache.GetAsync(url, fileName);
        F_File.OpenExternal(fileName, local ?? url);
    }

    private async Task ReloadFilesAsync(CancellationToken cancellationToken)
    {
        if (Model.Dialog.FileTarget is not { } task)
        {
            return;
        }

        var rows = await F_Supabase.GetTaskFilesAsync(task.Id, cancellationToken);
        var files = rows.Select(row => new APEX_M_TaskFileItem
        {
            Id = row.Id,
            FileName = row.FileName,
            StorageKey = row.StorageKey,
            FileGroup = string.IsNullOrWhiteSpace(row.FileGroup) ? "New" : row.FileGroup,
            CreatedAt = row.CreatedAt
        }).ToList();
        _fileCache[task.Id] = files;
        if (Model.Dialog.FileTarget?.Id == task.Id)
        {
            BindFiles(files);
        }
    }

    private void BindFiles(IReadOnlyList<APEX_M_TaskFileItem> files)
    {
        Model.Dialog.Files.Clear();
        foreach (var file in files
            .OrderBy(item => item.CreatedAt ?? DateTimeOffset.MinValue)
            .ThenBy(item => item.FileName))
        {
            Model.Dialog.Files.Add(file);
        }

        RebuildFileGroups();
    }

    private void RebuildFileGroups()
    {
        Model.Dialog.FileGroups.Clear();
        var task = Model.Dialog.FileTarget;
        if (task is { PendingFiles.Count: > 0 })
        {
            var queue = new APEX_M_TaskFileGroup
            {
                Name = F_Lang.Get("L.Queue"),
                StatusBrush = BrushForFileGroup("Queue")
            };
            foreach (var file in task.PendingFiles
                .OrderBy(item => item.CreatedAt ?? DateTimeOffset.MinValue)
                .ThenBy(item => item.FileName))
            {
                queue.Files.Add(file);
            }

            Model.Dialog.FileGroups.Add(queue);
        }

        foreach (var bucket in Model.Dialog.Files
            .GroupBy(file => string.IsNullOrWhiteSpace(file.FileGroup) ? "New" : file.FileGroup!)
            .OrderBy(bucket => bucket.Min(file => file.CreatedAt ?? DateTimeOffset.MinValue))
            .ThenBy(bucket => bucket.Key, StringComparer.OrdinalIgnoreCase))
        {
            var group = new APEX_M_TaskFileGroup
            {
                Name = bucket.Key,
                StatusBrush = BrushForFileGroup(bucket.Key)
            };
            foreach (var file in bucket
                .OrderBy(item => item.CreatedAt ?? DateTimeOffset.MinValue)
                .ThenBy(item => item.FileName))
            {
                group.Files.Add(file);
            }

            Model.Dialog.FileGroups.Add(group);
        }
    }

    private static System.Windows.Media.Brush BrushForFileGroup(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return F_Color.ForTaskStatus(1);
        }

        var trimmed = name.Trim();
        if (trimmed.StartsWith("Recheck", StringComparison.OrdinalIgnoreCase))
        {
            return F_Color.ForTaskStatus(4);
        }
        if (trimmed.StartsWith("Check", StringComparison.OrdinalIgnoreCase))
        {
            return F_Color.ForTaskStatus(3);
        }
        if (trimmed.StartsWith("New", StringComparison.OrdinalIgnoreCase))
        {
            return F_Color.ForTaskStatus(1);
        }
        if (trimmed.StartsWith("Start", StringComparison.OrdinalIgnoreCase))
        {
            return F_Color.ForTaskStatus(2);
        }
        if (trimmed.StartsWith("Complete", StringComparison.OrdinalIgnoreCase))
        {
            return F_Color.ForTaskStatus(0);
        }
        if (trimmed.StartsWith("Hold", StringComparison.OrdinalIgnoreCase))
        {
            return F_Color.ForTaskStatus(5);
        }

        return F_Color.ForTaskStatus(1);
    }

    private async Task SendQueuedAsync(APEX_M_TaskItem task, string prefix, CancellationToken cancellationToken)
    {
        var pending = task.PendingFiles.ToList();
        if (pending.Count == 0)
        {
            return;
        }

        var known = await F_Supabase.GetTaskFilesAsync(task.Id, cancellationToken);
        var round = NextRound(known.Select(row => row.FileGroup), prefix);
        var group = prefix + "_R" + round;
        try
        {
            await F_Nas.CopyAsync(task, isCheckStage: true, pending.Select(file => file.StorageKey), cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }

        foreach (var file in pending)
        {
            var key = await F_Supabase.PutStorageAsync(
                F_Supabase.BucketTaskFile,
                F_Supabase.ObjectName(task.Id, file.FileName ?? "file.bin"),
                file.StorageKey,
                cancellationToken);
            await F_Supabase.InsertTaskFileAsync(new
            {
                id = Guid.NewGuid(),
                task_id = task.Id,
                file_name = file.FileName,
                storage_key = key,
                file_group = group,
                created_at = DateTimeOffset.Now
            }, cancellationToken);
        }

        task.PendingFiles.Clear();
        task.TouchFiles();
        _fileCache.Remove(task.Id);
        if (Model.Dialog.IsFilesOpen && Model.Dialog.FileTarget?.Id == task.Id)
        {
            await ReloadFilesAsync(cancellationToken);
        }
    }

    private static int NextRound(IEnumerable<string?> groups, string prefix)
    {
        var head = prefix + "_R";
        var max = 0;
        foreach (var group in groups)
        {
            if (group is null || !group.StartsWith(head, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (int.TryParse(group[head.Length..], out var round))
            {
                max = Math.Max(max, round);
            }
        }

        return max + 1;
    }

    private async Task<string> GroupForStatusAsync(APEX_M_TaskItem task, CancellationToken cancellationToken)
    {
        if (task.Status is not (3 or 4))
        {
            return "New";
        }

        var prefix = task.Status == 3 ? "Check" : "Recheck";
        var known = await F_Supabase.GetTaskFilesAsync(task.Id, cancellationToken);
        return prefix + "_R" + NextRound(known.Select(row => row.FileGroup), prefix);
    }

    [RelayCommand]
    private void QueueFiles(APEX_M_FileDrop? drop)
    {
        if (drop?.Item is not APEX_M_TaskItem task)
        {
            return;
        }

        foreach (var path in drop.Paths)
        {
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
            {
                continue;
            }

            task.PendingFiles.Add(new APEX_M_TaskFileItem
            {
                Id = Guid.NewGuid(),
                FileName = Path.GetFileName(path),
                StorageKey = path,
                CreatedAt = DateTimeOffset.Now,
                IsPending = true,
                FileGroup = F_Lang.Get("L.Queue")
            });
        }

        task.TouchFiles();
        if (Model.Dialog.IsFilesOpen && Model.Dialog.FileTarget?.Id == task.Id)
        {
            RebuildFileGroups();
        }
    }

    [RelayCommand]
    private void DropFormFiles(string[]? paths)
    {
        foreach (var path in paths ?? [])
        {
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
            {
                continue;
            }

            Model.Dialog.FormFiles.Add(new APEX_M_TaskFileItem
            {
                Id = Guid.NewGuid(),
                FileName = Path.GetFileName(path),
                StorageKey = path,
                CreatedAt = DateTimeOffset.Now,
                FileGroup = "New"
            });
        }
    }

    [RelayCommand]
    private void RemoveQueuedFile(APEX_M_TaskFileItem? file)
    {
        var task = Model.Dialog.FileTarget;
        if (file is null || task is null)
        {
            return;
        }

        task.PendingFiles.Remove(file);
        task.TouchFiles();
        RebuildFileGroups();
    }

    [RelayCommand]
    private async Task OpenNasMarkupFolderAsync(CancellationToken cancellationToken) =>
        await OpenNasFolderInternalAsync(isDrawing: false, cancellationToken);

    [RelayCommand]
    private async Task OpenNasDrawingFolderAsync(CancellationToken cancellationToken) =>
        await OpenNasFolderInternalAsync(isDrawing: true, cancellationToken);

    [RelayCommand]
    private async Task OpenNasFolderAsync(CancellationToken cancellationToken) =>
        await OpenNasFolderInternalAsync(isDrawing: false, cancellationToken);

    private async Task OpenNasFolderInternalAsync(bool isDrawing, CancellationToken cancellationToken)
    {
        try
        {
            string? team;
            string? type;
            string? projectKey = null;
            string? projectName = null;
            DateTimeOffset? date = null;

            if (Model.Dialog.IsFormOpen)
            {
                team = Model.Dialog.Form.AssignedTo?.Team ?? App.CurrentUser?.Team;
                type = Model.Dialog.Form.Folder;
                projectKey = Model.Dialog.Form.Project?.Key;
                projectName = Model.Dialog.Form.Project?.Name;
                date = Model.Dialog.Form.PlannedStart ?? DateTimeOffset.Now;
            }
            else if (Model.Dialog.FileTarget is { } task)
            {
                team = F_Nas.TeamOf(task);
                type = task.Folder;
                projectKey = task.ProjectKey;
                projectName = task.ProjectName;
                date = isDrawing
                    ? (task.CheckedAt ?? task.CreatedAt ?? DateTimeOffset.Now)
                    : (task.CreatedAt ?? DateTimeOffset.Now);
            }
            else
            {
                return;
            }

            var folder = await F_Nas.FolderAsync(team, projectKey, projectName, isDrawing, type, date, cancellationToken);
            if (string.IsNullOrWhiteSpace(folder))
            {
                F_Toast.Push(App, "NAS path is empty.");
                return;
            }

            F_Nas.Open(folder);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task SetReactionAsync(APEX_M_TaskItem? task, string kind, CancellationToken cancellationToken)
    {
        if (task is null || App.CurrentUser is not { } user)
        {
            return;
        }

        await Task.Yield();
        var previous = task.MyReactionKind;
        var unlike = string.Equals(previous, kind, StringComparison.OrdinalIgnoreCase);
        task.MyReactionKind = unlike ? null : kind;
        task.ReactionEmoji = unlike ? "👍" : F_TaskCalendar.Emoji(kind);
        ApplyLikeColor(task);
        task.IsReactionOpen = false;
        try
        {
            if (unlike)
            {
                await F_Supabase.DeleteTaskReactionAsync(task.Id, user.Id, cancellationToken);
            }
            else
            {
                await F_Supabase.SetTaskReactionAsync(task.Id, user.Id, kind, cancellationToken);
                await NotifyLikeAsync(task, user, cancellationToken);
            }
        }
        catch (Exception ex)
        {
            task.MyReactionKind = previous;
            task.ReactionEmoji = string.IsNullOrWhiteSpace(previous) ? "👍" : F_TaskCalendar.Emoji(previous);
            ApplyLikeColor(task);
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task PatchStatusAsync(
        APEX_M_TaskItem? task,
        int status,
        Dictionary<string, object?> payload,
        CancellationToken cancellationToken,
        Func<bool>? canRun = null)
    {
        if (task is null || canRun is not null && !canRun())
        {
            return;
        }

        task.IsRowBusy = true;
        try
        {
            await F_Supabase.PatchTaskAsync(task.Id, payload, cancellationToken);
            task.Status = status;
            await ResetLikeAsync(task, cancellationToken);
            var byId = Model.Tasks.ToDictionary(item => item.Id);
            var root = byId.TryGetValue(task.RootId, out var rootItem) ? rootItem : task;
            ApplyHours(task, root);
            ApplyVisual(task);
            UpdateBadges();
            F_Presence.TrackTask(task.Id, task.AssignedToId ?? Guid.Empty, task.Status, task.IsDeleted || string.Equals(task.Layout, "delete", StringComparison.OrdinalIgnoreCase));
            RefreshUserBusy();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            task.IsRowBusy = false;
        }
    }

    private APEX_M_TaskItem MapTask(
        APEXApp.Supabase.Models.APEX_TaskDto dto,
        IReadOnlyDictionary<Guid, APEX_M_ProjectItem> projects,
        IReadOnlyDictionary<Guid, APEX_M_UserItem> users)
    {
        projects.TryGetValue(dto.ProjectId ?? Guid.Empty, out var project);
        users.TryGetValue(dto.AssignedToId ?? Guid.Empty, out var assignedTo);
        users.TryGetValue(dto.AssignedById ?? Guid.Empty, out var assignedBy);
        return new APEX_M_TaskItem
        {
            Id = dto.Id,
            Name = dto.Name,
            Detail = dto.Detail,
            Folder = dto.Folder,
            ProjectId = dto.ProjectId,
            ProjectName = project?.Name ?? "-",
            ProjectKey = project?.Key ?? "-",
            ProjectTitle = ProjectLabel(project),
            ProjectGroupTitle = ProjectGroupLabel(project),
            ProjectImage = project?.Image,
            ProjectInitials = project?.Initials ?? "?",
            ProjectHasImage = project?.HasImage == true,
            ProjectAvatarBackground = project?.AvatarBackground ?? System.Windows.Media.Brushes.Gray,
            ProjectAvatarForeground = project?.AvatarForeground ?? System.Windows.Media.Brushes.White,
            ProjectRevit = project?.RevitVersion ?? "-",
            ProjectCreatedAt = project?.CreatedAt,
            ParentId = dto.ParentId,
            AssignedToId = dto.AssignedToId,
            AssignedToUser = assignedTo,
            AssignedToName = assignedTo?.Name ?? "-",
            AssignedById = dto.AssignedById,
            AssignedByUser = assignedBy,
            AssignedByName = assignedBy?.Name ?? "-",
            CreateById = dto.CreateById,
            Status = dto.Status,
            CheckOnly = dto.CheckOnly,
            HoursPlanned = dto.HoursPlanned,
            HoursComplete = dto.HoursComplete,
            HoursOt = dto.HoursOt,
            OtNote = dto.OtNote,
            Area = dto.Area,
            PlannedStart = dto.PlannedStart,
            PlannedEnd = dto.PlannedEnd,
            StartedAt = dto.StartedAt,
            CheckedAt = dto.CheckedAt,
            CompletedAt = dto.CompletedAt,
            CreatedAt = dto.CreatedAt,
            Progress = dto.Progress ?? 0,
            ReviewComment = dto.ReviewComment,
            Layout = dto.Layout,
            BorrowInfo = dto.BorrowInfo
        };
    }

    private void ApplyVisual(APEX_M_TaskItem item)
    {
        item.StatusName = APEX_M_TaskStatus.Label(item.Status);
        item.StatusBackground = F_Color.ForTaskStatus(item.Status);
        item.DeadlineText = F_TaskCalendar.Stamp(item.PlannedEnd);
        var userId = App.CurrentUser?.Id;
        var isTo = userId is Guid to && item.AssignedToId == to;
        var isBy = userId is Guid by && item.AssignedById == by;
        var isCreate = userId is Guid created && item.CreateById == created;
        var complete = item.Status == 0;
        var hold = item.Status == 5;
        var isSelfAssigned = (isTo && isBy) || (item.AssignedById.HasValue && item.AssignedById == item.AssignedToId && (isTo || isBy));
        var canHoldUser = (isBy || isCreate) && !isTo && !isSelfAssigned;
        var assigneeLocked = isTo && !isBy && (hold || item.Status is 3 or 4);
        item.CanShare = isBy || isCreate;

        if (isSelfAssigned)
        {
            item.ShowStart = false;
            item.ShowCheck = false;
            item.ShowRecheck = false;
            item.ShowHold = false;
            item.ShowComplete = isTo || isBy;

            item.EnableStart = false;
            item.EnableCheck = false;
            item.EnableRecheck = false;
            item.EnableHold = false;
            item.EnableComplete = (isTo || isBy) && !complete;
        }
        else
        {
            item.ShowStart = isTo;
            item.ShowCheck = isTo;
            item.ShowRecheck = isBy;
            item.ShowComplete = isBy;
            item.ShowHold = canHoldUser && !complete;

            item.EnableStart = isTo && item.Status == 1 && !assigneeLocked && !complete && !hold;
            item.EnableCheck = isTo && item.Status is 2 or 4 && !hold && !complete;
            item.EnableRecheck = isBy && item.Status == 3 && !hold && !complete;
            item.EnableComplete = isBy && !complete;
            item.EnableHold = canHoldUser && !complete && !item.ShareReadOnly;
        }

        item.ShowLike = true;
        item.ShowChat = true;
        item.ShowFileAdd = !complete;
        if (complete || hold)
        {
            item.EnableStart = false;
            item.EnableCheck = false;
            item.EnableRecheck = false;
            if (complete)
            {
                item.EnableComplete = false;
            }
        }

        if (item.ShareReadOnly)
        {
            item.ShowStart = false;
            item.ShowCheck = false;
            item.ShowRecheck = false;
            item.ShowComplete = false;
            item.ShowHold = false;
            item.ShowLike = false;
            item.EnableStart = false;
            item.EnableCheck = false;
            item.EnableRecheck = false;
            item.EnableComplete = false;
            item.EnableHold = false;
            item.EnableProgressPopup = false;
            item.CanEdit = false;
            item.CanDelete = false;
            item.CanDuplicate = false;
            item.HasMenu = false;
        }

        var isAdminOperator = App.OperatorIsAdminApp || (App.CurrentUser?.IsAdminApp ?? false);
        item.EnableHold = canHoldUser && !complete && !item.ShareReadOnly;
        if (!item.ShareReadOnly)
        {
            item.EnableComplete = (isSelfAssigned ? (isTo || isBy) : isBy) && !complete;
            item.EnableFile = true;
            item.EnableRowExtras = !complete && !hold;
            item.EnableProgressPopup = isTo && !complete && !hold;
            item.EnablePerformancePopup = isBy && !hold;
            item.CanDuplicate = App.CanInteract
                && F_Permission.CanDuplicateTask(App.Settings.SelectedRole)
                && (isTo || isBy);
            item.CanEdit = isBy;
            item.CanDelete = F_Permission.CanDeleteTask(App.Settings.SelectedRole, userId, item.AssignedById, item.CreateById, isAdminOperator);
            item.HasMenu = !item.ShareReadOnly && (item.CanDuplicate || item.CanEdit || item.CanDelete || item.CanShare);
        }

        if (complete)
        {
            item.CanEdit = false;
            item.CanDuplicate = false;
            item.CanShare = false;
            item.CanDelete = F_Permission.CanDeleteTask(App.Settings.SelectedRole, userId, item.AssignedById, item.CreateById, isAdminOperator);
            item.HasMenu = item.CanDelete && !item.ShareReadOnly;
        }

        if (item.IsDeleted)
        {
            item.ShowStart = false;
            item.ShowCheck = false;
            item.ShowRecheck = false;
            item.ShowComplete = false;
            item.ShowHold = false;
            item.ShowLike = false;
            item.ShowChat = false;
            item.ShowFiles = false;
            item.EnableStart = false;
            item.EnableCheck = false;
            item.EnableRecheck = false;
            item.EnableComplete = false;
            item.EnableHold = false;
            item.EnableProgressPopup = false;
            item.EnablePerformancePopup = false;
            item.CanEdit = false;
            item.CanDuplicate = false;
            item.CanShare = false;
            item.CanDelete = F_Permission.CanDeleteTask(App.Settings.SelectedRole, userId, item.AssignedById, item.CreateById, isAdminOperator);
            item.HasMenu = item.CanDelete && !item.ShareReadOnly;
        }

        item.ShowFiles = App.CanInteract && !item.ShareReadOnly;
        if (!App.CanInteract)
        {
            item.ShowStart = false;
            item.ShowCheck = false;
            item.ShowRecheck = false;
            item.ShowComplete = false;
            item.ShowHold = false;
            item.ShowLike = false;
            item.ShowChat = false;
            item.ShowFiles = false;
            item.EnableStart = false;
            item.EnableCheck = false;
            item.EnableRecheck = false;
            item.EnableComplete = false;
            item.EnableHold = false;
            item.CanEdit = false;
            item.CanShare = false;
            item.CanDuplicate = false;
            item.CanDelete = false;
            item.HasMenu = false;
        }

        item.CanStart = item.ShowStart && item.EnableStart;
        item.CanCheck = item.ShowCheck && item.EnableCheck;
        item.CanRecheck = item.ShowRecheck && item.EnableRecheck;
        item.CanComplete = item.ShowComplete && item.EnableComplete;
        item.CanHold = item.ShowHold && item.EnableHold;
        item.Performance = F_Date.Performance(item.PlannedStart, item.PlannedEnd, item.StartedAt, item.CompletedAt, item.HoldHoursTotal);
        item.PerformanceForeground = F_Color.ForPerformance(item.Performance);
        item.ProgressForeground = ProgressBrush(item.Progress);
        ApplyLikeColor(item);
    }

    private static void ApplyLikeColor(APEX_M_TaskItem item)
    {
        item.HasLike = !string.IsNullOrWhiteSpace(item.MyReactionKind);
        item.LikeForeground = item.HasLike
            ? item.StatusBackground
            : ThemeBrush("BaseForeground");
    }

    private static System.Windows.Media.Brush ThemeBrush(string key)
    {
        if (System.Windows.Application.Current?.TryFindResource(key) is System.Windows.Media.Brush brush)
        {
            return brush;
        }

        return System.Windows.Media.Brushes.Black;
    }

    private static void ApplyHours(APEX_M_TaskItem item, APEX_M_TaskItem root)
    {
        var planned = item.CheckOnly ? root.HoursPlanned : item.HoursPlanned;
        var completeHours = item.HoursComplete is double done
            ? Math.Max(0, done - item.HoldHoursTotal)
            : item.HoursComplete;
        item.HoursReport = item.Status == 0 ? completeHours : planned;
    }

    public static bool IsTaskActiveForUser(APEX_M_TaskItem task, Guid userId)
    {
        if (task.IsDeleted || string.Equals(task.Layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return task.AssignedToId == userId && (task.Status == 2 || task.Status == 4);
    }

    public void RefreshUserBusy()
    {
        foreach (var user in Model.Users)
        {
            if (user.IsDeleted || string.Equals(user.Layout, "delete", StringComparison.OrdinalIgnoreCase))
            {
                user.Status = APEX_M_UserStatus.Delete;
                continue;
            }

            var isBusy = F_Presence.IsUserBusy(user.Id)
                || Model.Tasks.Any(task => IsTaskActiveForUser(task, user.Id));

            user.Status = F_Presence.Resolve(
                user.Id,
                App.Leave.IsAway(user.Id, DateTimeOffset.Now),
                isBusy,
                user.Layout);
        }

        SyncUsersStatusAcrossApp();
        DialogUsersView?.Refresh();
    }

    private void SyncUsersStatusAcrossApp()
    {
        foreach (var user in App.User.Users)
        {
            var live = Model.Users.FirstOrDefault(item => item.Id == user.Id);
            if (live is not null)
            {
                user.Status = live.Status;
            }
        }

        foreach (var user in App.TimeSheet.Users)
        {
            var live = Model.Users.FirstOrDefault(item => item.Id == user.Id);
            if (live is not null)
            {
                user.Status = live.Status;
            }
        }
    }

    private static APEX_M_UserStatus UserStatusFromLayout(string? layout)
    {
        if (string.Equals(layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            return APEX_M_UserStatus.Delete;
        }

        if (string.Equals(layout, "leave", StringComparison.OrdinalIgnoreCase))
        {
            return APEX_M_UserStatus.Leave;
        }

        return APEX_M_UserStatus.Free;
    }

    public Task RefreshShares() => BindSharesAsync(CancellationToken.None);

    private async Task BindSharesAsync(CancellationToken cancellationToken)
    {
        _myShares.Clear();
        if (App.CurrentUser?.Id is not Guid me)
        {
            return;
        }

        try
        {
            var rows = await F_Supabase.GetTaskSharesAsync(me, cancellationToken);
            foreach (var row in rows.Where(item => item.UserId == me))
            {
                _myShares[row.TaskId] = row;
            }
        }
        catch
        {
        }

        var missing = _myShares.Keys.Where(id => Model.Tasks.All(task => task.Id != id)).ToList();
        if (missing.Count > 0)
        {
            try
            {
                var extra = await F_Supabase.GetTasksByIdsAsync(missing, cancellationToken);
                var projects = Model.Projects.ToDictionary(item => item.Id);
                var users = Model.Users.ToDictionary(item => item.Id);
                var mapped = extra.Select(dto => MapTask(dto, projects, users)).ToList();
                await BindHoldsAsync(mapped, cancellationToken);
                await BindUnreadAsync(mapped, cancellationToken);
                MergeOrPatchTasks(mapped);
            }
            catch
            {
            }
        }

        foreach (var task in Model.Tasks)
        {
            if (_myShares.TryGetValue(task.Id, out var share))
            {
                task.IsSharedWithMe = true;
                task.ShareReadOnly = share.IsReadOnly;
            }
            else
            {
                task.IsSharedWithMe = false;
                task.ShareReadOnly = false;
            }
        }

        RefreshUserBusy();
        RefreshActionFlags();
    }

    private async Task NotifyLikeAsync(APEX_M_TaskItem task, APEX_M_UserItem user, CancellationToken cancellationToken)
    {
        var title = user.Name + " liked " + (task.Name ?? "a task");
        var ids = new[] { task.AssignedToId, task.AssignedById }
            .Where(id => id is Guid value && value != user.Id)
            .Select(id => id!.Value)
            .Distinct();
        foreach (var to in ids)
        {
            try
            {
                await F_Supabase.InsertNotifyAsync(new
                {
                    id = Guid.NewGuid(),
                    send_to_id = to,
                    create_by_id = user.Id,
                    kind = "like",
                    title,
                    body = task.Name,
                    is_read = false,
                    task_id = task.Id
                }, cancellationToken);
            }
            catch
            {
            }
        }

        F_Toast.Push(App, "Liked");
    }

    [RelayCommand]
    private async Task OpenShareAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is null || !task.CanShare)
        {
            return;
        }

        if (Model.Dialog.ShareTarget?.Id == task.Id && Model.Dialog.SharePicks.Count > 0)
        {
            Model.Dialog.IsShareOpen = true;
            return;
        }

        Model.Dialog.ShareTarget = task;
        Model.Dialog.ShareReadOnly = false;
        Model.Dialog.ShareMessage = "";
        Model.Dialog.ShareSearch = "";
        Model.Dialog.SharePicks.Clear();
        IReadOnlyList<APEXApp.Supabase.Models.APEX_TaskShareDto> existing = [];
        try
        {
            existing = await F_Supabase.GetTaskSharesForTaskAsync(task.Id, cancellationToken);
        }
        catch
        {
        }

        var map = existing.GroupBy(row => row.UserId).ToDictionary(g => g.Key, g => g.First());
        Model.Dialog.ShareReadOnly = existing.Any(row => row.IsReadOnly);
        foreach (var user in Model.Users.Where(u => !u.IsDeleted && u.Status != APEX_M_UserStatus.Leave && u.Id != App.CurrentUser?.Id)
            .OrderBy(u => u.Name))
        {
            Model.Dialog.SharePicks.Add(new APEX_M_SharePick
            {
                User = user,
                IsPicked = map.ContainsKey(user.Id)
            });
        }

        Model.Dialog.IsShareOpen = true;
    }

    [RelayCommand]
    private void CloseShare() => Model.Dialog.IsShareOpen = false;

    [RelayCommand]
    private async Task SaveShareAsync(CancellationToken cancellationToken)
    {
        var task = Model.Dialog.ShareTarget;
        if (task is null)
        {
            return;
        }

        var picked = Model.Dialog.SharePicks.Where(p => p.IsPicked).ToList();
        try
        {
            await F_Supabase.DeleteTaskSharesAsync(task.Id, cancellationToken);
            if (picked.Count > 0)
            {
                await F_Supabase.InsertTaskSharesAsync(
                    picked.Select(p => new
                    {
                        id = Guid.NewGuid(),
                        task_id = task.Id,
                        user_id = p.User.Id,
                        is_read_only = Model.Dialog.ShareReadOnly,
                        message = string.IsNullOrWhiteSpace(Model.Dialog.ShareMessage) ? null : Model.Dialog.ShareMessage.Trim(),
                        create_by_id = App.CurrentUser?.Id
                    }).ToArray(),
                    cancellationToken);
                foreach (var pick in picked)
                {
                    await F_Supabase.InsertNotifyAsync(new
                    {
                        id = Guid.NewGuid(),
                        send_to_id = pick.User.Id,
                        create_by_id = App.CurrentUser?.Id,
                        kind = "share",
                        title = (App.CurrentUser?.Name ?? "Someone") + " shared a task",
                        body = task.Name,
                        is_read = false,
                        task_id = task.Id
                    }, cancellationToken);
                }
            }

            Model.Dialog.IsShareOpen = false;
            Model.Dialog.SharePicks.Clear();
            Model.Dialog.ShareTarget = null;
            await BindSharesAsync(cancellationToken);
            F_Toast.Push(App, "Shared");
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private IEnumerable<APEX_M_SharePick> VisibleSharePicks()
    {
        var q = (Model.Dialog.ShareSearch ?? "").Trim();
        return Model.Dialog.SharePicks.Where(p =>
            q.Length == 0
            || Contains(p.User.Name, q)
            || Contains(p.User.Email, q));
    }

    private async Task BindHoldsAsync(IReadOnlyList<APEX_M_TaskItem> items, CancellationToken cancellationToken)
    {
        IReadOnlyList<APEXApp.Supabase.Models.APEX_TaskHoldDto> rows = [];
        try
        {
            rows = await F_Supabase.GetTaskHoldsAsync(items.Select(item => item.Id), cancellationToken);
        }
        catch
        {
        }

        var byTask = rows.GroupBy(item => item.TaskId).ToDictionary(group => group.Key, group => group.ToList());
        var now = DateTimeOffset.Now;
        foreach (var item in items)
        {
            item.HoldHistory.Clear();
            if (!byTask.TryGetValue(item.Id, out var holds))
            {
                item.HoldHoursTotal = 0;
                continue;
            }

            var total = 0d;
            foreach (var hold in holds)
            {
                var from = hold.Start ?? now;
                var to = hold.End ?? now;
                var hours = F_Date.WorkHours(from, to);
                total += hours;
                item.HoldHistory.Add(new APEX_M_TaskHoldItem
                {
                    Start = hold.Start,
                    End = hold.End,
                    Hours = hours
                });
            }

            item.HoldHoursTotal = Math.Round(total, 2);
        }

        var byId = Model.Tasks.ToDictionary(item => item.Id);
        foreach (var item in items)
        {
            var root = byId.TryGetValue(item.RootId, out var rootItem) ? rootItem : item;
            ApplyHours(item, root);
        }

        BindTooltips(items);
    }

    private void RefreshActionFlags()
    {
        foreach (var item in Model.Tasks)
        {
            ApplyVisual(item);
        }

        RefreshVisibleTasks();
        AddTaskCommand.NotifyCanExecuteChanged();
    }

    private void ApplyAssignedDefault()
    {
        if (!CanAssign && !App.CanSeeAllTasks)
        {
            Model.IsAssignedToMe = true;
            Model.IsAssignedByMe = false;
        }
    }

    private bool CanCreateTask() => CanAssign;

    private bool CanSaveTask() =>
        (CanAssign || Model.Dialog.IsDuplicateMode)
        && !string.IsNullOrWhiteSpace(Model.Dialog.Form.Name)
        && Model.Dialog.Form.Project is not null
        && Model.Dialog.Form.AssignedTo is not null;

    private void NotifyFormCommands()
    {
        AddTaskCommand.NotifyCanExecuteChanged();
        SaveTaskCommand.NotifyCanExecuteChanged();
    }

    private void HookModel(APEX_M_Task? oldValue, APEX_M_Task newValue)
    {
        if (oldValue is not null)
        {
            oldValue.PropertyChanged -= OnModelPropertyChanged;
            oldValue.Dialog.PropertyChanged -= OnDialogPropertyChanged;
            oldValue.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;
            foreach (var status in oldValue.StatusFilters)
            {
                status.PropertyChanged -= OnStatusFilterChanged;
            }
        }

        newValue.PropertyChanged += OnModelPropertyChanged;
        newValue.Dialog.PropertyChanged += OnDialogPropertyChanged;
        newValue.Dialog.Form.PropertyChanged += OnFormPropertyChanged;
        foreach (var status in newValue.StatusFilters)
        {
            status.PropertyChanged += OnStatusFilterChanged;
        }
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

    private void OnFormPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        SaveTaskCommand.NotifyCanExecuteChanged();
        if (e.PropertyName == nameof(APEX_M_TaskForm.AssignedTo))
        {
            var name = Model.Dialog.Form.AssignedTo?.Name ?? string.Empty;
            if (!string.Equals(Model.Dialog.UserSearch, name, StringComparison.OrdinalIgnoreCase))
            {
                Model.Dialog.UserSearch = name;
            }
            RefreshAssigneeTasks();
            SeedFolders();
        }

        if (e.PropertyName == nameof(APEX_M_TaskForm.Project))
        {
            var title = Model.Dialog.Form.Project?.Title ?? string.Empty;
            if (!string.Equals(Model.Dialog.ProjectSearch, title, StringComparison.OrdinalIgnoreCase))
            {
                Model.Dialog.ProjectSearch = title;
            }

            if (!_projectUsersLoaded)
            {
                _ = LoadProjectUsersAsync(CancellationToken.None);
            }

            DialogUsersView.Refresh();
            if (Model.Dialog.BorrowOpen)
            {
                FillBorrowPicks();
            }

            if (Model.Dialog.Form.AssignedTo is { } assigned && !DialogUsersView.Contains(assigned))
            {
                Model.Dialog.Form.AssignedTo = null;
                Model.Dialog.UserSearch = string.Empty;
            }
        }
    }

    private void OnStatusFilterChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_TaskStatus.IsChecked))
        {
            SyncStatusAll(sender as APEX_M_TaskStatus);
            RefreshVisibleTasks();
        }
    }

    private void OnDialogPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_TaskDialog.ProjectSearch))
        {
            SelectProject(Model.Dialog.ProjectSearch, dialog: true);
        }

        if (e.PropertyName == nameof(APEX_M_TaskDialog.UserSearch))
        {
            SelectUser(Model.Dialog.UserSearch);
        }

        if (e.PropertyName == nameof(APEX_M_TaskDialog.BorrowOpen) && Model.Dialog.BorrowOpen)
        {
            FillBorrowPicks();
        }

        if (e.PropertyName == nameof(APEX_M_TaskDialog.BorrowReason))
        {
            BorrowPersonCommand.NotifyCanExecuteChanged();
        }

        if (e.PropertyName == nameof(APEX_M_TaskDialog.ShareSearch))
        {
            var view = System.Windows.Data.CollectionViewSource.GetDefaultView(Model.Dialog.SharePicks);
            view.Filter = item => item is APEX_M_SharePick pick
                && (string.IsNullOrWhiteSpace(Model.Dialog.ShareSearch)
                    || Contains(pick.User.Name, Model.Dialog.ShareSearch)
                    || Contains(pick.User.Email, Model.Dialog.ShareSearch));
            view.Refresh();
        }
    }

    private void OnModelPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEX_M_Task.ProjectSearch))
        {
            SelectProject(Model.ProjectSearch, dialog: false);
        }

        if (e.PropertyName is nameof(APEX_M_Task.FilterYear)
            or nameof(APEX_M_Task.FilterWeek)
            or nameof(APEX_M_Task.FilterMonth))
        {
            _ = EnsureRangeAsync();
            return;
        }

        if (e.PropertyName == nameof(APEX_M_Task.SelectedTask))
        {
            return;
        }

        if (e.PropertyName == nameof(APEX_M_Task.ProjectSearch))
        {
            SelectProject(Model.ProjectSearch, dialog: false);
        }

        if (e.PropertyName is nameof(APEX_M_Task.SearchText)
            or nameof(APEX_M_Task.IsAssignedToMe)
            or nameof(APEX_M_Task.IsAssignedByMe)
            or nameof(APEX_M_Task.FilterToday)
            or nameof(APEX_M_Task.FilterProject)
            or nameof(APEX_M_Task.IsGridView))
        {
            OnPropertyChanged(nameof(ShowByColumn));
            OnPropertyChanged(nameof(ShowToColumn));
            RefreshVisibleTasks();
            UpdateBadges();
        }
    }

    private void OnAppPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M.CanSeeDeletedUsers) or nameof(APEX_M.CurrentUser) or nameof(APEX_M.NavKey)
            or nameof(APEX_M.CanInteract) or nameof(APEX_M.CanSeeAllTasks))
        {
            if (e.PropertyName is not nameof(APEX_M.NavKey))
            {
                RefreshActionFlags();
            }
            else
            {
                CloseImageViewer();
            }
        }
    }

    private void OnSettingsPropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName != nameof(APEX_M_Settings.SelectedRole))
        {
            return;
        }

        OnPropertyChanged(nameof(CanAssign));
        OnPropertyChanged(nameof(ShowAssignToggle));
        OnPropertyChanged(nameof(ShowNewTask));
        OnPropertyChanged(nameof(ShowAssigneePick));
        OnPropertyChanged(nameof(AssignTrueLabel));
        OnPropertyChanged(nameof(AssignFalseLabel));
        OnPropertyChanged(nameof(ShowByColumn));
        OnPropertyChanged(nameof(ShowToColumn));
        ApplyAssignedDefault();
        RefreshActionFlags();
        DialogUsersView.Refresh();
    }

    private ListCollectionView CreateTasksView(APEX_M_Task model)
    {
        var view = new ListCollectionView(model.Tasks)
        {
            IsLiveSorting = false,
            IsLiveFiltering = false,
            IsLiveGrouping = false
        };
        ConfigureTaskView(view);
        return view;
    }

    private static void StripTaskView(ListCollectionView view)
    {
        view.Filter = null;
        view.CustomSort = null;
        view.GroupDescriptions.Clear();
    }

    private void ConfigureTaskView(ListCollectionView view)
    {
        view.CustomSort = F_TaskSort.Instance;
        if (view.GroupDescriptions.Count == 0)
        {
            view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_TaskItem.ProjectGroupTitle)));
        }

        view.Filter = FilterTask;
    }

    private void ReplaceTasks(List<APEX_M_TaskItem> items)
    {
        StripTaskView(TasksView);
        StripTaskView(TasksGridView);
        Model.Tasks.Clear();
        foreach (var item in items)
        {
            Model.Tasks.Add(item);
        }

        CaptureFilter();
        ConfigureTaskView(TasksView);
        ConfigureTaskView(TasksGridView);
        FilterChanged?.Invoke();
    }

    private void CaptureFilter()
    {
        _checkedStatuses.Clear();
        foreach (var status in Model.StatusFilters)
        {
            if (status.IsChecked && status.Status is int code)
            {
                _checkedStatuses.Add(code);
            }
        }

        _statusFilterActive = _checkedStatuses.Count > 0;
        _seeDeleted = App.CanSeeDeletedUsers;
        _canAssignCached = CanAssign;
        _seeAllTasks = App.CanSeeAllTasks;
        _assignedToMe = !_seeAllTasks && (!_canAssignCached || Model.IsAssignedToMe);
        _assignedByMe = _canAssignCached && Model.IsAssignedByMe;
        _currentUserId = App.CurrentUser?.Id;
        _filterProjectId = Model.FilterProject?.Id;
        _search = string.IsNullOrWhiteSpace(Model.SearchText) ? string.Empty : Model.SearchText.Trim();
        _dateFilter = F_TaskCalendar.Create(
            Model.FilterToday,
            Model.FilterWeek ?? 0,
            Model.FilterMonth ?? 0,
            Model.FilterYear ?? 0,
            DateTime.Now);
    }

    private bool FilterTask(object item)
    {
        if (item is not APEX_M_TaskItem task)
        {
            return false;
        }

        if (task.IsDeleted && !_seeDeleted)
        {
            return false;
        }

        var me = _currentUserId;
        var self = me is Guid selfId && task.AssignedToId == selfId && task.AssignedById == selfId;
        if (_seeAllTasks)
        {
        }
        else if (IsPlanWorkspace)
        {
            if (_assignedToMe)
            {
                if (!self)
                {
                    return false;
                }
            }
            else if (!task.IsSharedWithMe)
            {
                return false;
            }
        }
        else
        {
            if (self)
            {
                return false;
            }

            if (_assignedToMe && me is Guid inboxId && task.AssignedToId != inboxId)
            {
                return false;
            }

            if (_assignedByMe && me is Guid outboxId && task.AssignedById != outboxId)
            {
                return false;
            }
        }

        if (_statusFilterActive && !_checkedStatuses.Contains(task.Status))
        {
            return false;
        }

        if (_filterProjectId is Guid projectId && task.ProjectId != projectId)
        {
            return false;
        }

        if (!F_TaskCalendar.Matches(task.PlannedStart, task.PlannedEnd, task.CreatedAt, in _dateFilter))
        {
            return false;
        }

        if (_search.Length == 0)
        {
            return true;
        }

        return Contains(task.Name, _search)
            || Contains(task.Detail, _search)
            || Contains(task.Folder, _search)
            || Contains(task.ProjectName, _search)
            || Contains(task.ProjectKey, _search)
            || Contains(task.AssignedToName, _search)
            || Contains(task.AssignedByName, _search)
            || Contains(task.StatusName, _search);
    }

    public IReadOnlyList<APEX_M_TaskItem> FilteredTasks()
    {
        CaptureFilter();
        var items = new List<APEX_M_TaskItem>();
        foreach (var item in Model.Tasks)
        {
            if (FilterTask(item))
            {
                items.Add(item);
            }
        }

        return items;
    }

    private bool _refreshQueued;

    private void RefreshVisibleTasks()
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is null)
        {
            RefreshVisibleTasksCore();
            return;
        }

        if (_refreshQueued)
        {
            return;
        }

        _refreshQueued = true;
        dispatcher.BeginInvoke(() =>
        {
            _refreshQueued = false;
            RefreshVisibleTasksCore();
        }, System.Windows.Threading.DispatcherPriority.Background);
    }

    private void RefreshVisibleTasksCore()
    {
        CaptureFilter();
        SafeRefresh(TasksView);
        SafeRefresh(TasksGridView);
        FilterChanged?.Invoke();
    }

    private static void SafeRefresh(System.Windows.Data.CollectionView view)
    {
        if (view is System.ComponentModel.IEditableCollectionView edit)
        {
            if (edit.IsAddingNew)
            {
                edit.CommitNew();
            }

            if (edit.IsEditingItem)
            {
                edit.CommitEdit();
            }
        }

        view.Refresh();
    }

    private void SyncStatusAll(APEX_M_TaskStatus? changed)
    {
        if (_statusSync)
        {
            return;
        }

        _statusSync = true;
        try
        {
            var all = Model.StatusFilters.FirstOrDefault(item => item.Status is null);
            var others = Model.StatusFilters.Where(item => item.Status is not null).ToList();
            if (changed?.Status is null && all is not null)
            {
                foreach (var status in others)
                {
                    status.IsChecked = all.IsChecked;
                }
            }
            else if (all is not null)
            {
                all.IsChecked = others.Count > 0 && others.All(item => item.IsChecked);
            }
        }
        finally
        {
            _statusSync = false;
        }
    }

    private async Task EnsureRangeAsync()
    {
        if (F_Load.ChatOnly)
        {
            return;
        }

        var need = F_TaskCalendar.NeededWindow(Model.FilterWeek, Model.FilterMonth, Model.FilterYear, DateTime.Now);
        var missing = F_TaskCalendar.MissingSlices(_loadedRanges, need);
        if (missing.Count == 0)
        {
            RefreshVisibleTasks();
            return;
        }

        Model.IsBusy = true;
        try
        {
            var projects = Model.Projects.ToDictionary(item => item.Id);
            var users = Model.Users.ToDictionary(item => item.Id);
            foreach (var slice in missing)
            {
                var extra = await F_Supabase.GetTasksAsync(slice.Start, slice.End);
                MergeOrPatchTasks(extra.Select(dto => MapTask(dto, projects, users)).ToList());
                F_TaskCalendar.UnionRange(_loadedRanges, slice);
            }

            _loadedWindow = _loadedRanges.Count == 0
                ? need
                : (_loadedRanges[0].Start, _loadedRanges[^1].End);
            RefreshVisibleTasks();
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

    private void MergeTasks(List<APEX_M_TaskItem> extras)
    {
        StripTaskView(TasksView);
        StripTaskView(TasksGridView);
        var existing = Model.Tasks.ToDictionary(item => item.Id);
        var added = extras.Where(item => existing.TryAdd(item.Id, item)).ToList();
        var all = existing.Values.ToList();
        var byId = all.ToDictionary(item => item.Id);
        foreach (var item in added)
        {
            item.RootId = RootId(item, byId);
            item.Depth = Depth(item, byId);
            var root = byId.TryGetValue(item.RootId, out var rootItem) ? rootItem : item;
            ApplyHours(item, root);
            ApplyVisual(item);
            Model.Tasks.Add(item);
        }

        BindTooltips(all);
        CaptureFilter();
        ConfigureTaskView(TasksView);
        ConfigureTaskView(TasksGridView);
        FilterChanged?.Invoke();
    }

    private void MergeOrPatchTasks(List<APEX_M_TaskItem> extras)
    {
        var existing = Model.Tasks.ToDictionary(item => item.Id);
        var added = new List<APEX_M_TaskItem>();
        var updated = new List<APEX_M_TaskItem>();
        foreach (var extra in extras)
        {
            F_Presence.TrackTask(extra.Id, extra.AssignedToId ?? Guid.Empty, extra.Status, extra.IsDeleted || string.Equals(extra.Layout, "delete", StringComparison.OrdinalIgnoreCase));
            if (existing.TryGetValue(extra.Id, out var have))
            {
                CopyTask(have, extra);
                var root = existing.TryGetValue(have.RootId, out var rootItem) ? rootItem : have;
                ApplyHours(have, root);
                ApplyVisual(have);
                updated.Add(have);
            }
            else
            {
                added.Add(extra);
            }
        }

        if (updated.Count > 0)
        {
            BindTooltips(updated);
        }

        if (added.Count > 0)
        {
            MergeTasks(added);
        }
        else
        {
            RefreshVisibleTasks();
        }

        RefreshUserBusy();
    }

    private static void CopyTask(APEX_M_TaskItem target, APEX_M_TaskItem source)
    {
        target.Name = source.Name;
        target.Detail = source.Detail;
        target.Folder = source.Folder;
        target.ProjectId = source.ProjectId;
        target.ProjectName = source.ProjectName;
        target.ProjectKey = source.ProjectKey;
        target.ProjectTitle = source.ProjectTitle;
        target.ProjectGroupTitle = source.ProjectGroupTitle;
        target.ProjectRevit = source.ProjectRevit;
        target.ParentId = source.ParentId;
        target.AssignedToId = source.AssignedToId;
        target.AssignedToUser = source.AssignedToUser;
        target.AssignedToName = source.AssignedToName;
        target.AssignedById = source.AssignedById;
        target.AssignedByUser = source.AssignedByUser;
        target.AssignedByName = source.AssignedByName;
        target.CreateById = source.CreateById;
        target.Status = source.Status;
        target.CheckOnly = source.CheckOnly;
        target.HoursPlanned = source.HoursPlanned;
        target.HoursComplete = source.HoursComplete;
        target.HoursOt = source.HoursOt;
        target.OtNote = source.OtNote;
        target.Area = source.Area;
        target.PlannedStart = source.PlannedStart;
        target.PlannedEnd = source.PlannedEnd;
        target.StartedAt = source.StartedAt;
        target.CheckedAt = source.CheckedAt;
        target.CompletedAt = source.CompletedAt;
        target.Progress = source.Progress;
        target.ReviewComment = source.ReviewComment;
        target.Layout = source.Layout;
        target.BorrowInfo = source.BorrowInfo;
    }

    private void FillTaskProjects(IReadOnlyList<APEXApp.Supabase.Models.APEX_ProjectDto> rows)
    {
        var white = App.BackgroundsWhiteText;
        foreach (var dto in rows.Where(item =>
            !string.Equals(item.Layout, "delete", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(item.Layout, "timesheet", StringComparison.OrdinalIgnoreCase)))
        {
            var index = dto.Id.GetHashCode();
            Model.Projects.Add(new APEX_M_ProjectItem
            {
                Id = dto.Id,
                Name = string.IsNullOrWhiteSpace(dto.Name) ? "-" : dto.Name,
                Key = string.IsNullOrWhiteSpace(dto.Key) ? "-" : dto.Key.Trim(),
                Description = dto.Description,
                RevitVersion = string.IsNullOrWhiteSpace(dto.RevitVersion) ? "-" : dto.RevitVersion.Trim(),
                CreatedAt = dto.CreatedAt,
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                Initials = F_NameKey.FromKey(dto.Key),
                AvatarBackground = F_Color.PickWhite(white, index),
                AvatarForeground = System.Windows.Media.Brushes.White
            });
        }
    }

    private void FillTaskUsers(IReadOnlyList<APEXApp.Supabase.Models.APEX_UserDto> rows)
    {
        var white = App.BackgroundsWhiteText;
        foreach (var dto in rows.Where(user =>
            string.IsNullOrWhiteSpace(user.Location)
            || !user.Location.StartsWith("Aus", StringComparison.OrdinalIgnoreCase)))
        {
            var index = dto.Id.GetHashCode();
            Model.Users.Add(new APEX_M_UserItem
            {
                Id = dto.Id,
                Name = dto.Name ?? dto.Email ?? "-",
                Email = dto.Email?.Trim(),
                Team = dto.Team,
                UserRole = dto.UserRole,
                Initials = F_NameKey.FromName(dto.Name),
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                AvatarBackground = F_Color.PickWhite(white, index),
                AvatarForeground = System.Windows.Media.Brushes.White,
                Layout = dto.Layout,
                Status = F_Presence.Resolve(dto.Id, false, false, dto.Layout)
            });
        }
    }

    public void LiveUser(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_UserDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase);

        var have = Model.Users.FirstOrDefault(item => item.Id == dto.Id);
        if (isDelete)
        {
            if (have is not null)
            {
                have.Layout = "delete";
                have.Status = APEX_M_UserStatus.Delete;
                DialogUsersView?.Refresh();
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
                Team = dto.Team,
                UserRole = dto.UserRole,
                Position = dto.Position,
                Location = dto.Location,
                Initials = F_NameKey.FromName(dto.Name),
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                AvatarBackground = F_Color.PickWhite(white, index),
                AvatarForeground = System.Windows.Media.Brushes.White,
                Layout = dto.Layout,
                Status = F_Presence.Resolve(dto.Id, false, false, dto.Layout)
            };
            Model.Users.Add(have);
            DialogUsersView?.Refresh();
            return;
        }

        if (F_Image.HasContent(dto.Image) && have.Image != dto.Image)
        {
            have.Image = dto.Image;
            have.HasImage = true;
        }

        have.Name = dto.Name ?? have.Name;
        have.Email = dto.Email?.Trim() ?? have.Email;
        have.Team = dto.Team ?? have.Team;
        have.UserRole = dto.UserRole ?? have.UserRole;
        have.Position = dto.Position ?? have.Position;
        have.Location = dto.Location ?? have.Location;
        have.Layout = dto.Layout;
        DialogUsersView?.Refresh();
    }

    public void SyncUser(APEX_M_UserItem source)
    {
        var local = Model.Users.FirstOrDefault(item => item.Id == source.Id);
        if (local is not null && !ReferenceEquals(local, source))
        {
            local.Name = source.Name;
            local.Email = source.Email;
            local.Team = source.Team;
            local.Position = source.Position;
            local.Location = source.Location;
            local.UserRole = source.UserRole;
            local.Layout = source.Layout;
            local.Image = source.Image;
            local.HasImage = source.HasImage;
            local.Status = source.Status;
            DialogUsersView?.Refresh();
        }
        else if (local is null && !string.Equals(source.Layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            var white = App.BackgroundsWhiteText;
            var index = source.Id.GetHashCode();
            var item = new APEX_M_UserItem
            {
                Id = source.Id,
                Name = source.Name,
                Email = source.Email,
                Team = source.Team,
                Position = source.Position,
                Location = source.Location,
                UserRole = source.UserRole,
                Initials = source.Initials ?? F_NameKey.FromName(source.Name),
                Image = source.Image,
                HasImage = source.HasImage,
                AvatarBackground = source.AvatarBackground ?? F_Color.PickWhite(white, index),
                AvatarForeground = source.AvatarForeground ?? System.Windows.Media.Brushes.White,
                Layout = source.Layout,
                Status = source.Status
            };
            Model.Users.Add(item);
            DialogUsersView?.Refresh();
        }
    }

    public void LiveProject(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_ProjectDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase);

        var have = Model.Projects.FirstOrDefault(item => item.Id == dto.Id);
        if (isDelete)
        {
            if (have is not null)
            {
                Model.Projects.Remove(have);
                RefreshPickViews();
            }

            return;
        }

        if (string.Equals(dto.Layout, "timesheet", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        if (have is null)
        {
            var white = App.BackgroundsWhiteText;
            var index = dto.Id.GetHashCode();
            have = new APEX_M_ProjectItem
            {
                Id = dto.Id,
                Name = string.IsNullOrWhiteSpace(dto.Name) ? "-" : dto.Name,
                Key = string.IsNullOrWhiteSpace(dto.Key) ? "-" : dto.Key.Trim(),
                Number = dto.Number,
                Description = dto.Description,
                RevitVersion = string.IsNullOrWhiteSpace(dto.RevitVersion) ? "-" : dto.RevitVersion.Trim(),
                CreatedAt = dto.CreatedAt,
                Image = dto.Image,
                HasImage = F_Image.HasContent(dto.Image),
                Initials = F_NameKey.FromKey(dto.Key),
                AvatarBackground = F_Color.PickWhite(white, index),
                AvatarForeground = System.Windows.Media.Brushes.White,
                Layout = dto.Layout
            };
            Model.Projects.Add(have);
            RefreshPickViews();
            return;
        }

        if (F_Image.HasContent(dto.Image) && have.Image != dto.Image)
        {
            have.Image = dto.Image;
            have.HasImage = true;
        }

        have.Name = string.IsNullOrWhiteSpace(dto.Name) ? have.Name : dto.Name;
        have.Key = string.IsNullOrWhiteSpace(dto.Key) ? have.Key : dto.Key.Trim();
        have.Number = dto.Number ?? have.Number;
        have.RevitVersion = string.IsNullOrWhiteSpace(dto.RevitVersion) ? have.RevitVersion : dto.RevitVersion.Trim();
        have.Layout = dto.Layout;
        SyncProject(have);
    }

    public void SyncProject(APEX_M_ProjectItem source)
    {
        var local = Model.Projects.FirstOrDefault(item => item.Id == source.Id);
        if (local is not null && !ReferenceEquals(local, source))
        {
            local.Name = source.Name;
            local.Key = source.Key;
            local.Number = source.Number;
            local.RevitVersion = source.RevitVersion;
            local.Description = source.Description;
            local.Layout = source.Layout;
            local.Image = source.Image;
            local.HasImage = source.HasImage;
        }
        else if (local is null && !string.Equals(source.Layout, "delete", StringComparison.OrdinalIgnoreCase)
                               && !string.Equals(source.Layout, "timesheet", StringComparison.OrdinalIgnoreCase))
        {
            var white = App.BackgroundsWhiteText;
            var index = source.Id.GetHashCode();
            var item = new APEX_M_ProjectItem
            {
                Id = source.Id,
                Name = string.IsNullOrWhiteSpace(source.Name) ? "-" : source.Name,
                Key = string.IsNullOrWhiteSpace(source.Key) ? "-" : source.Key.Trim(),
                Number = source.Number,
                Description = source.Description,
                RevitVersion = string.IsNullOrWhiteSpace(source.RevitVersion) ? "-" : source.RevitVersion.Trim(),
                CreatedAt = source.CreatedAt,
                Image = source.Image,
                HasImage = source.HasImage,
                Initials = F_NameKey.FromKey(source.Key),
                AvatarBackground = source.AvatarBackground ?? F_Color.PickWhite(white, index),
                AvatarForeground = source.AvatarForeground ?? System.Windows.Media.Brushes.White,
                Layout = source.Layout
            };
            Model.Projects.Add(item);
            RefreshPickViews();
            local = item;
        }

        var project = local ?? source;
        var title = ProjectLabel(project);
        var groupTitle = ProjectGroupLabel(project);
        var changed = false;
        foreach (var task in Model.Tasks)
        {
            if (task.ProjectId != source.Id)
            {
                continue;
            }

            task.ProjectName = project.Name ?? "-";
            task.ProjectKey = project.Key ?? "-";
            task.ProjectRevit = project.RevitVersion ?? "-";
            task.ProjectTitle = title;
            task.ProjectGroupTitle = groupTitle;
            changed = true;
        }

        if (changed)
        {
            RefreshVisibleTasks();
        }
    }

    public void LiveReaction(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_TaskReactionDto>(hit.Record);
        if (dto is null || dto.TaskId == Guid.Empty)
        {
            return;
        }

        var task = Model.Tasks.FirstOrDefault(item => item.Id == dto.TaskId);
        if (task is null)
        {
            return;
        }

        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            dto.Kind = null;
        }

        ApplyReaction(task, dto.UserId, dto.Kind);
    }

    private void ApplyReaction(APEX_M_TaskItem task, Guid userId, string? kind)
    {
        var me = App.CurrentUser?.Id;
        if (me is Guid mine && userId == mine)
        {
            task.MyReactionKind = string.IsNullOrWhiteSpace(kind) ? null : kind;
            task.ReactionEmoji = string.IsNullOrWhiteSpace(kind) ? "👍" : F_TaskCalendar.Emoji(kind);
            ApplyLikeColor(task);
            return;
        }

        if (!IsCounterpart(task, userId))
        {
            return;
        }

        task.PartnerReactionKind = string.IsNullOrWhiteSpace(kind) ? null : kind;
        task.PartnerReactionEmoji = string.IsNullOrWhiteSpace(kind) ? "" : F_TaskCalendar.Emoji(kind);
    }

    private static bool IsCounterpart(APEX_M_TaskItem task, Guid userId) =>
        task.AssignedToId == userId || task.AssignedById == userId;

    private async Task BindReactionsAsync(List<APEX_M_TaskItem> items, CancellationToken cancellationToken)
    {
        if (items.Count == 0)
        {
            return;
        }

        var rows = await F_Supabase.GetTaskReactionsAsync(items.Select(item => item.Id).ToList(), cancellationToken);
        var byTask = rows.GroupBy(row => row.TaskId).ToDictionary(group => group.Key, group => group.ToList());
        foreach (var item in items)
        {
            if (!byTask.TryGetValue(item.Id, out var reactions))
            {
                continue;
            }

            foreach (var reaction in reactions)
            {
                ApplyReaction(item, reaction.UserId, reaction.Kind);
            }
        }
    }

    public void LiveTask(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_TaskDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            return;
        }

        var isDelete = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase);
        var layoutDelete = string.Equals(dto.Layout, "delete", StringComparison.OrdinalIgnoreCase);
        if (isDelete || layoutDelete)
        {
            F_Presence.UntrackTask(dto.Id);
        }
        else
        {
            F_Presence.TrackTask(dto.Id, dto.AssignedToId ?? Guid.Empty, dto.Status, false);
        }

        RefreshUserBusy();

        if (isDelete)
        {
            var gone = Model.Tasks.FirstOrDefault(item => item.Id == dto.Id);
            if (gone is not null)
            {
                Model.Tasks.Remove(gone);
                RefreshVisibleTasks();
            }

            return;
        }

        var known = Model.Tasks.FirstOrDefault(item => item.Id == dto.Id);
        var me = App.CurrentUser?.Id;
        var mine = me is Guid id
            && (dto.AssignedToId == id || dto.AssignedById == id || dto.CreateById == id);
        if (known is null && !mine)
        {
            return;
        }

        var projects = Model.Projects.ToDictionary(item => item.Id);
        var users = Model.Users.ToDictionary(item => item.Id);
        var mapped = MapTask(dto, projects, users);
        if (known is not null)
        {
            var oldStatus = known.Status;
            CopyTask(known, mapped);
            var byId = Model.Tasks.ToDictionary(item => item.Id);
            var root = byId.TryGetValue(known.RootId, out var rootItem) ? rootItem : known;
            ApplyHours(known, root);
            ApplyVisual(known);
            BindTooltips([known]);
            RefreshUserBusy();

            if (dto.UpdateById != me && dto.UpdateById is not null)
            {
                var updater = users.TryGetValue(dto.UpdateById.Value, out var u) ? u.Name : "Someone";
                if (oldStatus != mapped.Status && IsRelatedTask(known, me))
                {
                    var statusName = mapped.Status switch
                    {
                        0 => "Completed",
                        1 => "New",
                        2 => "Started",
                        3 => "Checked",
                        4 => "Rechecked",
                        5 => "Held",
                        _ => "Updated"
                    };
                    F_TaskBar.Alert($"{updater} · Task {statusName}", mapped.Name);
                }
            }
            return;
        }

        MergeTasks([mapped]);
        UpdateBadges();
        RefreshUserBusy();

        if (mapped.AssignedToId == me && dto.CreateById != me)
        {
            var creator = users.TryGetValue(dto.CreateById ?? Guid.Empty, out var cu) ? cu.Name : "Someone";
            F_TaskBar.Alert($"{creator} · Task Assigned", mapped.Name);
        }
    }

    private bool IsRelatedTask(APEX_M_TaskItem? task, Guid? userId)
    {
        if (task is null || userId is null)
        {
            return false;
        }

        var uid = userId.Value;
        return task.AssignedToId == uid
            || task.AssignedById == uid
            || task.CreateById == uid
            || task.IsSharedWithMe
            || _myShares.ContainsKey(task.Id);
    }

    public void LiveChat(F_LiveHit hit)
    {
        var row = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_TaskChatDto>(hit.Record);
        if (row is null || row.TaskId == Guid.Empty)
        {
            return;
        }

        var task = Model.Tasks.FirstOrDefault(item => item.Id == row.TaskId);
        if (task is null)
        {
            return;
        }

        if (row.UserId == App.CurrentUser?.Id)
        {
            return;
        }

        var isRelated = IsRelatedTask(task, App.CurrentUser?.Id);

        if (Model.IsChatOpen && Model.SelectedTask?.Id == task.Id)
        {
            if (Model.ChatMessages.Any(item => item.Id == row.Id))
            {
                return;
            }

            AppendChat(row);
            MarkNotifyTaskRead(task.Id);
            return;
        }

        if (!isRelated)
        {
            return;
        }

        task.UnreadChatCount++;
        UpdateBadges();
    }

    public void LiveFile(F_LiveHit hit)
    {
        if (!hit.Record.TryGetProperty("task_id", out var taskEl))
        {
            return;
        }

        var text = taskEl.GetString();
        if (!Guid.TryParse(text, out var taskId))
        {
            return;
        }

        var task = Model.Tasks.FirstOrDefault(item => item.Id == taskId);
        if (task is null)
        {
            return;
        }

        var own = hit.Record.TryGetProperty("user_id", out var userEl)
            && Guid.TryParse(userEl.GetString(), out var uid)
            && uid == App.CurrentUser?.Id;
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_TaskFileDto>(hit.Record);
        if (dto is { Id: var fileId } && fileId != Guid.Empty && _fileCache.TryGetValue(taskId, out var cached))
        {
            var removed = string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase);
            if (removed)
            {
                cached.RemoveAll(file => file.Id == fileId);
            }
            else if (cached.All(file => file.Id != fileId))
            {
                cached.Add(new APEX_M_TaskFileItem
                {
                    Id = dto.Id,
                    FileName = dto.FileName,
                    StorageKey = dto.StorageKey,
                    FileGroup = string.IsNullOrWhiteSpace(dto.FileGroup) ? "New" : dto.FileGroup,
                    CreatedAt = dto.CreatedAt
                });
            }

            if (Model.Dialog.IsFilesOpen && Model.Dialog.FileTarget?.Id == taskId)
            {
                BindFiles(cached);
            }
        }

        if (own || !IsRelatedTask(task, App.CurrentUser?.Id))
        {
            return;
        }

        var fileName = dto?.FileName ?? "New file attached";
        F_TaskBar.Alert("New File Attached · " + task.Name, fileName);

        task.UnreadFileCount++;
        UpdateBadges();
    }

    private void AppendChat(APEXApp.Supabase.Models.APEX_TaskChatDto row)
    {
        var users = Model.Users.ToDictionary(item => item.Id);
        users.TryGetValue(row.UserId ?? Guid.Empty, out var user);
        user ??= new APEX_M_UserItem { Id = row.UserId ?? Guid.Empty, Name = "-", Initials = "?" };
        var item = new APEX_M_TaskChatItem
        {
            Id = row.Id,
            User = user,
            UserName = user.Name ?? "-",
            Body = row.Body,
            FileName = row.FileName,
            FileData = row.StorageKey,
            Mime = row.Mime,
            CreatedAt = row.CreatedAt,
            IsMine = false,
            ShowAvatar = Model.ChatMessages.LastOrDefault()?.User?.Id != user.Id
        };
        var group = Model.ChatGroups.LastOrDefault();
        if (group is null || group.User?.Id != user.Id)
        {
            group = new APEX_M_TaskChatGroup { User = user, IsMine = false };
            Model.ChatGroups.Add(group);
        }

        group.Messages.Add(item);
        Model.ChatMessages.Add(item);
    }

    private static void BindTooltips(IReadOnlyList<APEX_M_TaskItem> items)
    {
        var children = items
            .Where(item => item.ParentId is Guid)
            .GroupBy(item => item.ParentId!.Value)
            .ToDictionary(group => group.Key, group => group.ToList());
        foreach (var item in items)
        {
            var hours = item.HoursReport?.ToString("0.##") ?? "-";
            var note = string.IsNullOrWhiteSpace(item.Detail) ? "-" : item.Detail.Trim().ReplaceLineEndings(" ");
            if (note.Length > 48)
            {
                note = note[..48] + "...";
            }

            item.NoteTip = "Note : " + note;
            item.AreaTip = "Area : " + (item.Area?.ToString("0.##") ?? "-") + " (m2)";
            var lines = new List<string>
            {
                "Start : " + F_TaskCalendar.Stamp(item.PlannedStart),
                "End : " + F_TaskCalendar.Stamp(item.PlannedEnd),
                "Complete : " + F_TaskCalendar.Stamp(item.CompletedAt),
                "Hours plan : " + (item.HoursPlanned?.ToString("0.##") ?? "-"),
                "Hours complete : " + (item.HoursComplete?.ToString("0.##") ?? "-"),
                "Hours converted : " + hours
            };
            if (children.TryGetValue(item.Id, out var kids) && kids.Count > 0)
            {
                var childHours = kids.Sum(child => child.HoursReport ?? child.HoursPlanned ?? 0);
                lines.Add("Child tasks: " + childHours.ToString("0.##"));
                foreach (var child in kids)
                {
                    lines.Add($"- {child.Name} | {child.AssignedToName} | {F_TaskCalendar.Stamp(child.PlannedStart)} → {F_TaskCalendar.Stamp(child.PlannedEnd)}");
                }
            }

            if (!string.IsNullOrWhiteSpace(item.BorrowInfo))
            {
                lines.Add(F_Lang.Get("L.BorrowPerson") + " : " + item.BorrowInfo);
            }

            item.Tooltip = string.Join(Environment.NewLine, lines);
            item.HoursTooltip = "Hours converted : " + hours
                + Environment.NewLine + "Hours plan : " + (item.HoursPlanned?.ToString("0.##") ?? "-")
                + Environment.NewLine + "Hours complete : " + (item.HoursComplete?.ToString("0.##") ?? "-");
            item.OtTooltip = item.HoursOt is > 0
                ? "OT hours : " + item.HoursOt.Value.ToString("0.##")
                    + Environment.NewLine + "Hours converted : " + hours
                    + Environment.NewLine + (string.IsNullOrWhiteSpace(item.OtNote)
                        ? "Counted after weekday 17:30 cutoff."
                        : item.OtNote)
                : null;
            item.HoldTooltip = item.HoldHistory.Count > 0
                ? string.Join(Environment.NewLine, item.HoldHistory.Select(hold => hold.Detail))
                : null;
        }
    }

    [RelayCommand]
    private async Task SaveProgressAsync(APEX_M_TaskItem? task, CancellationToken cancellationToken)
    {
        if (task is null)
        {
            return;
        }

        try
        {
            task.IsRowBusy = true;
            await F_Supabase.PatchTaskAsync(task.Id, new Dictionary<string, object?>
            {
                ["progress"] = task.Progress,
                ["update_by_id"] = App.CurrentUser?.Id
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            task.IsRowBusy = false;
        }
    }

    [RelayCommand]
    private async Task CloseChatAsync()
    {
        Model.IsChatOpen = false;
        Model.ChatMessages.Clear();
        Model.ChatGroups.Clear();
        Model.ChatAttachments.Clear();
        Model.ChatDraft = string.Empty;
        if (Messages?.Model.IsTaskViewerOpen == true)
        {
            Messages.CloseImageViewerCommand.Execute(null);
        }
        await Task.CompletedTask;
    }

    public async Task OpenFromNotifyAsync(Guid taskId, string? kind)
    {
        var task = Model.Tasks.FirstOrDefault(item => item.Id == taskId);
        if (task is null)
        {
            try
            {
                var extra = await F_Supabase.GetTasksByIdsAsync([taskId]);
                if (extra.Count > 0)
                {
                    var projects = Model.Projects.ToDictionary(item => item.Id);
                    var users = Model.Users.ToDictionary(item => item.Id);
                    var mapped = extra.Select(dto => MapTask(dto, projects, users)).ToList();
                    await BindHoldsAsync(mapped, CancellationToken.None);
                    MergeOrPatchTasks(mapped);
                    task = Model.Tasks.FirstOrDefault(item => item.Id == taskId);
                }
            }
            catch
            {
            }
        }

        if (task is null)
        {
            F_Toast.Push(App, "Task is not loaded.");
            return;
        }

        Model.SelectedTask = task;
        if (kind is "task_chat")
        {
            await OpenChatAsync(task);
        }
        else if (kind is "task_file")
        {
            await OpenFilesAsync(task, CancellationToken.None);
        }

        MarkNotifyTaskRead(taskId);
    }

    [RelayCommand]
    private async Task OpenChatAsync(APEX_M_TaskItem? task)
    {
        if (task is null)
        {
            return;
        }

        Model.SelectedTask = task;
        Model.IsChatOpen = true;
        Model.ChatAttachments.Clear();
        if (Messages is not null)
        {
            TaskChatThread = await Messages.OpenTaskRoomAsync(task, CancellationToken.None);
        }

        await MarkReadAsync(task, chat: true, file: false);
        MarkNotifyTaskRead(task.Id);
    }

    private void MarkNotifyTaskRead(Guid taskId)
    {
        var task = Model.Tasks.FirstOrDefault(item => item.Id == taskId);
        if (task is not null)
        {
            task.UnreadChatCount = 0;
            UpdateBadges();
        }

        Notify?.MarkTaskRead(taskId);
        if (Notify is null && App.CurrentUser?.Id is Guid me)
        {
            foreach (var item in App.Notify.Items.Where(row => row.TaskId == taskId && !row.IsRead))
            {
                item.IsRead = true;
            }

            App.Notify.UnreadCount = App.Notify.Items.Count(row => !row.IsRead);
            App.NotifyBadge = App.Notify.UnreadCount;
            _ = F_Supabase.MarkNotifiesReadAsync(me, null, taskId);
        }
    }

    private async Task LoadChatAsync()
    {
        var task = Model.SelectedTask;
        Model.ChatMessages.Clear();
        Model.ChatGroups.Clear();
        if (task is null)
        {
            return;
        }

        try
        {
            var rows = await F_Supabase.GetTaskChatAsync(task.Id);
            var users = Model.Users.ToDictionary(item => item.Id);
            APEX_M_TaskChatGroup? group = null;
            foreach (var row in rows)
            {
                users.TryGetValue(row.UserId ?? Guid.Empty, out var user);
                user ??= App.CurrentUser is { } current && current.Id == row.UserId
                    ? current
                    : new APEX_M_UserItem
                    {
                        Id = row.UserId ?? Guid.Empty,
                        Name = "-",
                        Initials = "?"
                    };
                var item = new APEX_M_TaskChatItem
                {
                    Id = row.Id,
                    User = user,
                    UserName = user.Name ?? "-",
                    Body = row.Body,
                    FileName = row.FileName,
                    FileData = row.StorageKey,
                    Mime = row.Mime,
                    CreatedAt = row.CreatedAt,
                    IsMine = row.UserId == App.CurrentUser?.Id,
                    ShowAvatar = Model.ChatMessages.LastOrDefault()?.User?.Id != user.Id
                };
                if (group is null || group.User?.Id != user.Id)
                {
                    group = new APEX_M_TaskChatGroup { User = user, IsMine = item.IsMine };
                    Model.ChatGroups.Add(group);
                }

                group.Messages.Add(item);
                Model.ChatMessages.Add(item);
            }

            var reactions = await F_Supabase.GetTaskChatReactionsAsync(
                Model.ChatMessages.Select(item => item.Id).ToList());
            BindChatReactions(Model.ChatMessages, reactions);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    [RelayCommand]
    private async Task ReactChatLike(APEX_M_TaskChatItem? item) =>
        await SetChatReactionAsync(item, "like");

    [RelayCommand]
    private async Task ReactChatLove(APEX_M_TaskChatItem? item) =>
        await SetChatReactionAsync(item, "love");

    [RelayCommand]
    private async Task ReactChatHaha(APEX_M_TaskChatItem? item) =>
        await SetChatReactionAsync(item, "haha");

    [RelayCommand]
    private async Task ReactChatWow(APEX_M_TaskChatItem? item) =>
        await SetChatReactionAsync(item, "wow");

    [RelayCommand]
    private async Task ReactChatSad(APEX_M_TaskChatItem? item) =>
        await SetChatReactionAsync(item, "sad");

    [RelayCommand]
    private async Task ReactChatAngry(APEX_M_TaskChatItem? item) =>
        await SetChatReactionAsync(item, "angry");

    private async Task SetChatReactionAsync(APEX_M_TaskChatItem? item, string kind)
    {
        if (item is null || App.CurrentUser is not { } user)
        {
            return;
        }

        try
        {
            if (string.Equals(item.MyReactionKind, kind, StringComparison.OrdinalIgnoreCase))
            {
                await F_Supabase.DeleteTaskChatReactionAsync(item.Id, user.Id);
            }
            else
            {
                await F_Supabase.SetTaskChatReactionAsync(item.Id, user.Id, kind);
            }

            var rows = await F_Supabase.GetTaskChatReactionsAsync([item.Id]);
            BindChatReactions([item], rows);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            item.IsReactionOpen = false;
        }
    }

    private void BindChatReactions(
        IEnumerable<APEX_M_TaskChatItem> items,
        IReadOnlyList<APEXApp.Supabase.Models.APEX_TaskChatReactionDto> rows)
    {
        var me = App.CurrentUser?.Id;
        var byChat = rows.GroupBy(item => item.ChatId).ToDictionary(group => group.Key, group => group.ToList());
        foreach (var item in items)
        {
            if (!byChat.TryGetValue(item.Id, out var list) || list.Count == 0)
            {
                item.MyReactionKind = null;
                item.ReactionEmoji = null;
                continue;
            }

            item.MyReactionKind = list.FirstOrDefault(row => row.UserId == me)?.Kind;
            item.ReactionEmoji = string.Concat(list
                .Select(row => row.Kind)
                .Where(kind => !string.IsNullOrWhiteSpace(kind))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Select(F_TaskCalendar.Emoji));
        }
    }

    [RelayCommand]
    private async Task SendChatAsync(CancellationToken cancellationToken)
    {
        var task = Model.SelectedTask;
        if (task is null)
        {
            return;
        }

        var text = Model.ChatDraft?.Trim();
        if (string.IsNullOrWhiteSpace(text) && Model.ChatAttachments.Count == 0)
        {
            return;
        }

        try
        {
            if (!string.IsNullOrWhiteSpace(text))
            {
                await InsertChatAsync(task.Id, text, null, null, null, cancellationToken);
            }

            foreach (var file in Model.ChatAttachments.ToList())
            {
                var key = await F_Supabase.PutStorageAsync(
                    F_Supabase.BucketTaskChat,
                    F_Supabase.ObjectName(task.Id, file.FileName ?? "file.bin"),
                    file.Data,
                    cancellationToken);
                await InsertChatAsync(task.Id, null, file.FileName, key, file.Mime, cancellationToken);
            }

            var chatPreview = !string.IsNullOrWhiteSpace(text)
                ? (Model.ChatAttachments.Count > 0 ? $"{text} (+{Model.ChatAttachments.Count} files)" : text)
                : (Model.ChatAttachments.Count == 1 ? (Model.ChatAttachments[0].FileName ?? "Sent a file") : $"Sent {Model.ChatAttachments.Count} files");

            Model.ChatDraft = string.Empty;
            Model.ChatAttachments.Clear();
            await LoadChatAsync();

            await NotifyTaskChatAsync(task, chatPreview, cancellationToken);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private async Task NotifyTaskChatAsync(APEX_M_TaskItem task, string preview, CancellationToken cancellationToken)
    {
        var me = App.CurrentUser;
        if (me is null)
        {
            return;
        }

        try
        {
            var recipients = new HashSet<Guid>();
            if (task.AssignedToId is Guid to && to != me.Id)
            {
                recipients.Add(to);
            }
            if (task.AssignedById is Guid by && by != me.Id)
            {
                recipients.Add(by);
            }
            if (task.CreateById is Guid creator && creator != me.Id)
            {
                recipients.Add(creator);
            }

            foreach (var msg in Model.ChatMessages)
            {
                if (msg.User?.Id is Guid uid && uid != me.Id)
                {
                    recipients.Add(uid);
                }
            }

            try
            {
                var shares = await F_Supabase.GetTaskSharesForTaskAsync(task.Id, cancellationToken);
                foreach (var share in shares)
                {
                    if (share.UserId != me.Id)
                    {
                        recipients.Add(share.UserId);
                    }
                }
            }
            catch
            {
            }

            if (recipients.Count == 0)
            {
                return;
            }

            var projectTag = !string.IsNullOrWhiteSpace(task.ProjectKey) && task.ProjectKey != "-"
                ? $"[{task.ProjectKey}] "
                : (!string.IsNullOrWhiteSpace(task.ProjectName) && task.ProjectName != "-" ? $"[{task.ProjectName}] " : string.Empty);
            var taskTitle = $"{projectTag}{task.Name ?? "Task"}";
            var title = $"{me.Name ?? "Someone"} • {taskTitle}";
            var body = preview.Length > 200 ? preview[..197] + "..." : preview;

            foreach (var sendToId in recipients)
            {
                try
                {
                    await F_Supabase.InsertNotifyAsync(new
                    {
                        id = Guid.NewGuid(),
                        send_to_id = sendToId,
                        create_by_id = me.Id,
                        kind = "task_chat",
                        title,
                        body,
                        is_read = false,
                        task_id = task.Id
                    }, cancellationToken);
                }
                catch
                {
                }
            }
        }
        catch
        {
        }
    }

    [RelayCommand]
    private async Task AttachChatFileAsync(CancellationToken cancellationToken)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        foreach (var path in dialog.FileNames)
        {
            await AddChatPathAsync(path, cancellationToken);
        }
    }

    [RelayCommand]
    private async Task DropChatFilesAsync(object? paths, CancellationToken cancellationToken)
    {
        if (paths is IEnumerable<string> list)
        {
            foreach (var path in list)
            {
                await AddChatPathAsync(path, cancellationToken);
            }
        }

        await Task.CompletedTask;
    }

    [RelayCommand]
    private void RemoveChatAttachment(APEX_M_ChatAttachment? file)
    {
        if (file is not null)
        {
            Model.ChatAttachments.Remove(file);
        }
    }

    [RelayCommand]
    private async Task PasteChatAsync(CancellationToken cancellationToken)
    {
        if (Clipboard.ContainsImage())
        {
            var image = Clipboard.GetImage();
            if (image is null)
            {
                return;
            }

            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(image));
            using var stream = new MemoryStream();
            encoder.Save(stream);
            Model.ChatAttachments.Add(new APEX_M_ChatAttachment
            {
                FileName = "paste.png",
                Data = "data:image/png;base64," + Convert.ToBase64String(stream.ToArray()),
                Mime = "image/png"
            });
            return;
        }

        if (Clipboard.ContainsFileDropList())
        {
            foreach (var path in Clipboard.GetFileDropList().Cast<string>())
            {
                await AddChatPathAsync(path, cancellationToken);
            }

            return;
        }

        if (Clipboard.ContainsText())
        {
            Model.ChatDraft = (Model.ChatDraft + " " + Clipboard.GetText()).Trim();
        }
    }

    private async Task InsertChatAsync(
        Guid taskId,
        string? body,
        string? fileName,
        string? data,
        string? mime,
        CancellationToken cancellationToken)
    {
        await F_Supabase.InsertTaskChatAsync(new
        {
            id = Guid.NewGuid(),
            task_id = taskId,
            user_id = App.CurrentUser?.Id,
            body,
            file_name = fileName,
            storage_key = data,
            mime
        }, cancellationToken);
    }

    private static string MimeFromName(string path)
    {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        return ext switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".gif" => "image/gif",
            ".webp" => "image/webp",
            ".pdf" => "application/pdf",
            _ => "application/octet-stream"
        };
    }

    [RelayCommand]
    private void DeleteTask(APEX_M_TaskItem? task)
    {
        if (task is null || !task.CanDelete)
        {
            return;
        }

        Model.Dialog.DeleteTarget = task;
        Model.Dialog.IsDeleteOpen = true;
    }

    [RelayCommand]
    private void CloseDelete()
    {
        Model.Dialog.IsDeleteOpen = false;
        Model.Dialog.DeleteTarget = null;
    }

    [RelayCommand]
    private async Task ConfirmDeleteAsync(CancellationToken cancellationToken)
    {
        var target = Model.Dialog.DeleteTarget;
        if (target is null || !target.CanDelete)
        {
            return;
        }

        try
        {
            var items = ChildrenOf(target);
            items.Reverse();
            foreach (var item in items)
            {
                await F_Supabase.DeleteTaskAsync(item.Id, cancellationToken);
                F_Presence.UntrackTask(item.Id);
                Model.Tasks.Remove(item);
            }

            CloseDelete();
            RefreshVisibleTasks();
            UpdateBadges();
            RefreshUserBusy();
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    private List<APEX_M_TaskItem> ChildrenOf(APEX_M_TaskItem root)
    {
        var result = new List<APEX_M_TaskItem> { root };
        var pending = new Queue<Guid>();
        pending.Enqueue(root.Id);
        while (pending.Count > 0)
        {
            var id = pending.Dequeue();
            foreach (var child in Model.Tasks.Where(item => item.ParentId == id))
            {
                result.Add(child);
                pending.Enqueue(child.Id);
            }
        }

        return result;
    }

    public async Task LoadTaskTypesAsync(CancellationToken cancellationToken)
    {
        try
        {
            var rows = await F_Supabase.GetTaskTypesAsync(cancellationToken);
            _taskTypes.Clear();
            foreach (var row in rows)
            {
                if (!string.IsNullOrWhiteSpace(row.Name))
                {
                    if (!string.IsNullOrWhiteSpace(row.Team))
                    {
                        _taskTypes.Add(new F_TaskType.Row(row.Name.Trim(), row.Team.Trim(), row.Sort));
                    }
                }
            }
        }
        catch
        {
        }
    }

    private void SeedFolders()
    {
        var current = Model.Dialog.Form.Folder;
        var names = F_TaskType.ForTeam(Model.Dialog.Form.AssignedTo?.Team, _taskTypes);
        Model.Folders.Clear();
        foreach (var folder in names)
        {
            Model.Folders.Add(folder);
        }

        if (!string.IsNullOrWhiteSpace(current))
        {
            if (!Model.Folders.Contains(current))
            {
                Model.Folders.Insert(0, current);
            }

            Model.Dialog.Form.Folder = current;
        }
        else
        {
            Model.Dialog.Form.Folder = Model.Folders.FirstOrDefault() ?? "YYMMDD";
        }
    }

    private static System.Windows.Media.Brush ProgressBrush(double value)
    {
        var key = value switch
        {
            >= 100 => "StatusCompleteForeground",
            >= 75 => "StatusNewForeground",
            >= 50 => "StatusRecheckForeground",
            >= 25 => "StatusCheckForeground",
            _ => "StatusHoldForeground"
        };
        return ThemeBrush(key);
    }

    private async Task ResetLikeAsync(APEX_M_TaskItem task, CancellationToken cancellationToken)
    {
        if (App.CurrentUser is not { } user)
        {
            return;
        }

        try
        {
            await F_Supabase.DeleteTaskReactionAsync(task.Id, user.Id, cancellationToken);
        }
        catch
        {
        }

        task.MyReactionKind = null;
        task.ReactionEmoji = "👍";
        task.IsReactionOpen = false;
    }

    private async Task BindUnreadAsync(List<APEX_M_TaskItem> items, CancellationToken cancellationToken)
    {
        if (App.CurrentUser is not { } user || items.Count == 0)
        {
            return;
        }

        try
        {
            var ids = items.Select(item => item.Id).ToList();
            var reads = (await F_Supabase.GetTaskReadsAsync(user.Id, cancellationToken)).ToDictionary(item => item.TaskId);
            var chats = await F_Supabase.GetTaskChatMetaAsync(ids, cancellationToken);
            var files = await F_Supabase.GetTaskFileMetaAsync(ids, cancellationToken);
            var chatGroups = chats.GroupBy(item => item.TaskId).ToDictionary(group => group.Key, group => group.ToList());
            var fileGroups = files.GroupBy(item => item.TaskId).ToDictionary(group => group.Key, group => group.ToList());
            var unreadTaskChat = App.Notify?.Items?
                .Where(n => !n.IsRead && n.Kind == "task_chat" && n.TaskId.HasValue)
                .GroupBy(n => n.TaskId!.Value)
                .ToDictionary(g => g.Key, g => g.Count())
                ?? new Dictionary<Guid, int>();
            foreach (var item in items)
            {
                if (!IsRelatedTask(item, user.Id))
                {
                    item.UnreadChatCount = 0;
                    item.UnreadFileCount = 0;
                    continue;
                }

                reads.TryGetValue(item.Id, out var read);
                var chatCount = 0;
                if (chatGroups.TryGetValue(item.Id, out var chatRows))
                {
                    chatCount = chatRows.Count(row =>
                        row.UserId != user.Id
                        && (read?.ChatReadAt is not DateTimeOffset seen || row.CreatedAt > seen));
                }

                if (unreadTaskChat.TryGetValue(item.Id, out var notifyChatCount))
                {
                    chatCount = Math.Max(chatCount, notifyChatCount);
                }

                item.UnreadChatCount = chatCount;

                if (fileGroups.TryGetValue(item.Id, out var fileRows))
                {
                    item.UnreadFileCount = fileRows.Count(row =>
                        read?.FileReadAt is not DateTimeOffset seen || (row.CreatedAt ?? DateTimeOffset.MinValue) > seen);
                }
            }
        }
        catch
        {
        }
    }

    private async Task MarkReadAsync(APEX_M_TaskItem task, bool chat, bool file)
    {
        if (App.CurrentUser is not { } user)
        {
            return;
        }

        try
        {
            await F_Supabase.PatchTaskReadAsync(user.Id, task.Id, new Dictionary<string, object?>
            {
                [chat ? "chat_read_at" : "file_read_at"] = DateTimeOffset.Now
            });
            if (chat)
            {
                task.UnreadChatCount = 0;
            }

            if (file)
            {
                task.UnreadFileCount = 0;
            }

            UpdateBadges();
        }
        catch
        {
        }
    }

    private void UpdateBadges()
    {
        var me = App.CurrentUser?.Id;
        var assigned = Model.IsAssignedToMe || !CanAssign;
        Model.OpenTaskCount = Model.Tasks.Count(item =>
            !item.IsDeleted
            && item.Status != 0
            && (assigned ? item.AssignedToId == me : item.AssignedById == me));
        Model.UnreadChatCount = Model.Tasks.Where(item => IsRelatedTask(item, me)).Sum(item => item.UnreadChatCount);
        Model.UnreadFileCount = Model.Tasks.Where(item => IsRelatedTask(item, me)).Sum(item => item.UnreadFileCount);
        if (_planWorkspace)
        {
            var planOpen = Model.Tasks.Count(item =>
                !item.IsDeleted
                && item.Status != 0
                && item.AssignedToId == me
                && item.AssignedById == me);
            App.PlanBadge = planOpen;
            App.SetPlanOpen(planOpen);
        }
        else
        {
            App.BadgeCount = Model.OpenTaskCount;
            App.SetTaskOpen(Model.OpenTaskCount);
        }
    }

    private void RefreshPickViews()
    {
        FilterProjectsView.Refresh();
        DialogProjectsView.Refresh();
        DialogUsersView.Refresh();
    }

    private void SelectProject(string? text, bool dialog)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            if (dialog)
            {
                Model.Dialog.Form.Project = null;
                DialogUsersView.Refresh();
            }
            else
            {
                Model.FilterProject = null;
            }
            return;
        }

        var trimmed = text.Trim().TrimStart('[').TrimEnd(']');
        var match = Model.Projects.FirstOrDefault(item =>
            string.Equals(item.Title, trimmed, StringComparison.OrdinalIgnoreCase)
            || string.Equals(item.Key, trimmed, StringComparison.OrdinalIgnoreCase)
            || item.Title.StartsWith(trimmed, StringComparison.OrdinalIgnoreCase)
            || (item.Key != null && item.Key.StartsWith(trimmed, StringComparison.OrdinalIgnoreCase))
            || (item.Name != null && item.Name.StartsWith(trimmed, StringComparison.OrdinalIgnoreCase))
            || Contains(item.Key, trimmed)
            || Contains(item.Name, trimmed));

        if (dialog)
        {
            if (match is not null)
            {
                if (Model.Dialog.Form.Project != match)
                {
                    Model.Dialog.Form.Project = match;
                }
                else
                {
                    DialogUsersView.Refresh();
                }
            }
            else
            {
                Model.Dialog.Form.Project = null;
                DialogUsersView.Refresh();
            }
        }
        else
        {
            if (match is not null)
            {
                Model.FilterProject = match;
            }
            else
            {
                Model.FilterProject = null;
            }
        }
    }

    private void SelectUser(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            Model.Dialog.Form.AssignedTo = null;
            return;
        }

        var trimmed = text.Trim();
        var match = DialogUsersView.Cast<APEX_M_UserItem>().FirstOrDefault(item =>
            string.Equals(item.Name, trimmed, StringComparison.OrdinalIgnoreCase))
            ?? DialogUsersView.Cast<APEX_M_UserItem>().FirstOrDefault(item =>
            Contains(item.Name, trimmed) || Contains(item.Email, trimmed))
            ?? Model.Users.FirstOrDefault(item =>
            string.Equals(item.Name, trimmed, StringComparison.OrdinalIgnoreCase)
            || Contains(item.Name, trimmed) || Contains(item.Email, trimmed));

        if (match is not null)
        {
            Model.Dialog.Form.AssignedTo = match;
        }
    }

    private ListCollectionView CreateProjectView(
        System.Collections.ObjectModel.ObservableCollection<APEX_M_ProjectItem> source,
        Func<string> search)
    {
        _ = search;
        var view = new ListCollectionView(source);
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_ProjectItem.Key), ListSortDirection.Ascending));
        return view;
    }

    private ListCollectionView CreateUserView(
        System.Collections.ObjectModel.ObservableCollection<APEX_M_UserItem> source,
        Func<string> search)
    {
        _ = search;
        var view = new ListCollectionView(source)
        {
            Filter = item =>
            {
                if (item is not APEX_M_UserItem user || user.IsDeleted)
                {
                    return false;
                }

                if (Model.Dialog.Form?.AssignedTo?.Id == user.Id)
                {
                    return true;
                }

                if (_sessionBorrowed.Contains(user.Id))
                {
                    return true;
                }

                if (user.Status == APEX_M_UserStatus.Leave)
                {
                    return false;
                }

                var projectId = Model.Dialog.Form?.Project?.Id;
                if (projectId is not Guid id)
                {
                    return false;
                }

                HashSet<Guid>? members = null;
                lock (_projectUsers)
                {
                    if (_projectUsers.TryGetValue(id, out var set))
                    {
                        members = set;
                    }
                }

                if (!_projectUsersLoaded)
                {
                    _ = LoadProjectUsersAsync(CancellationToken.None);
                }

                if (members is null || !members.Contains(user.Id))
                {
                    return false;
                }

                return F_Permission.IsAdmin(App.Settings.SelectedRole)
                    || string.IsNullOrWhiteSpace(App.CurrentUser?.Team)
                    || string.Equals(user.Team, App.CurrentUser?.Team, StringComparison.OrdinalIgnoreCase);
            }
        };
        view.SortDescriptions.Add(new SortDescription(nameof(APEX_M_UserItem.Name), ListSortDirection.Ascending));
        return view;
    }

    private static Guid RootId(APEX_M_TaskItem item, IReadOnlyDictionary<Guid, APEX_M_TaskItem> byId)
    {
        var current = item.Id;
        var seen = new HashSet<Guid>();
        while (byId.TryGetValue(current, out var node)
            && node.ParentId is Guid parent
            && byId.ContainsKey(parent)
            && seen.Add(current))
        {
            current = parent;
        }

        return current;
    }

    private static string ProjectLabel(APEX_M_ProjectItem? project)
    {
        if (project is null)
        {
            return "-";
        }

        return project.Title;
    }

    private static string ProjectGroupLabel(APEX_M_ProjectItem? project)
    {
        if (project is null)
        {
            return "-";
        }

        return project.GroupTitle;
    }

    public void LiveProjectUsers() => _ = LoadProjectUsersAsync(CancellationToken.None);

    private async Task LoadProjectUsersAsync(CancellationToken cancellationToken)
    {
        var ticket = ++_projectUserLoad;
        var rows = await F_Supabase.GetProjectUsersAsync(cancellationToken);
        if (ticket != _projectUserLoad)
        {
            return;
        }

        lock (_projectUsers)
        {
            _projectUsers.Clear();
            foreach (var row in rows)
            {
                if (!_projectUsers.TryGetValue(row.ProjectId, out var set))
                {
                    set = [];
                    _projectUsers[row.ProjectId] = set;
                }

                set.Add(row.UserId);
            }

            _projectUsersLoaded = true;
        }

        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(() =>
            {
                DialogUsersView.Refresh();
                if (Model.Dialog.BorrowOpen)
                {
                    FillBorrowPicks();
                }
            });
        }
        else
        {
            DialogUsersView.Refresh();
            if (Model.Dialog.BorrowOpen)
            {
                FillBorrowPicks();
            }
        }
    }

    private static int Depth(APEX_M_TaskItem item, IReadOnlyDictionary<Guid, APEX_M_TaskItem> byId)
    {
        var depth = 0;
        var current = item.Id;
        var seen = new HashSet<Guid>();
        while (byId.TryGetValue(current, out var node)
            && node.ParentId is Guid parent
            && byId.ContainsKey(parent)
            && seen.Add(current))
        {
            depth++;
            current = parent;
        }

        return depth;
    }

    private static bool Contains(string? value, string query) =>
        !string.IsNullOrWhiteSpace(value)
        && value.Contains(query, StringComparison.OrdinalIgnoreCase);

    private async Task AddChatPathAsync(string? path, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
        {
            return;
        }

        var mime = MimeFromName(path);
        Model.ChatAttachments.Add(new APEX_M_ChatAttachment
        {
            FileName = Path.GetFileName(path),
            Data = path,
            Mime = mime
        });
    }

    private void RefreshAssigneeTasks()
    {
        Model.Dialog.AssigneeTasks.Clear();
        if (Model.Dialog.Form.AssignedTo?.Id is not Guid userId)
        {
            return;
        }

        foreach (var task in Model.Tasks.Where(item => OccupiesUser(item, userId))
            .OrderBy(item => item.PlannedStart))
        {
            task.IsCurrentOnlyCheck = DetermineCheckOnly(task);
            Model.Dialog.AssigneeTasks.Add(task);
        }
    }

    private static List<(DateTimeOffset Start, DateTimeOffset End)> GetRemainingWorkIntervals(APEX_M_TaskItem task, IEnumerable<APEX_M_TaskItem> allTasks)
    {
        var taskStart = task.PlannedStart ?? task.StartedAt;
        var taskEnd = task.PlannedEnd ?? task.CompletedAt ?? taskStart?.AddHours(1);
        if (taskStart is null || taskEnd is null || taskEnd <= taskStart)
        {
            return [];
        }

        // Vá»›i task a cÃ³ task child b lÃ  only check true thÃ¬ task a = task a - task b
        // Náº¿u khÃ´ng cÃ³ task child hoáº·c task child khÃ´ng pháº£i only check thÃ¬ tÃ­nh bÃ¬nh thÆ°á»ng (vÃ¬ báº£n thÃ¢n mÃ¬nh cÅ©ng Ä‘ang lÃ m task Ä‘Ã³)
        var checkChildren = allTasks
            .Where(item => item.ParentId == task.Id && !item.IsDeleted && item.Status != 0 && item.CheckOnly)
            .OrderBy(item => item.PlannedStart ?? item.StartedAt)
            .ToList();

        if (checkChildren.Count == 0)
        {
            return [(taskStart.Value, taskEnd.Value)];
        }

        var intervals = new List<(DateTimeOffset Start, DateTimeOffset End)> { (taskStart.Value, taskEnd.Value) };
        foreach (var child in checkChildren)
        {
            var cStart = child.PlannedStart ?? child.StartedAt;
            var cEnd = child.PlannedEnd ?? child.CompletedAt;
            if (cStart is null || cEnd is null || cEnd <= cStart)
            {
                continue;
            }

            var nextIntervals = new List<(DateTimeOffset Start, DateTimeOffset End)>();
            foreach (var (iStart, iEnd) in intervals)
            {
                if (cEnd.Value <= iStart || cStart.Value >= iEnd)
                {
                    nextIntervals.Add((iStart, iEnd));
                }
                else
                {
                    if (iStart < cStart.Value)
                    {
                        nextIntervals.Add((iStart, cStart.Value));
                    }
                    if (cEnd.Value < iEnd)
                    {
                        nextIntervals.Add((cEnd.Value, iEnd));
                    }
                }
            }
            intervals = nextIntervals;
            if (intervals.Count == 0)
            {
                break;
            }
        }

        return intervals;
    }

    private bool DetermineCheckOnly(APEX_M_TaskItem task)
    {
        var checkChildren = Model.Tasks.Where(item => item.ParentId == task.Id && !item.IsDeleted && item.Status != 0 && item.CheckOnly).ToList();
        if (checkChildren.Count == 0)
        {
            return false;
        }

        var remaining = GetRemainingWorkIntervals(task, Model.Tasks);
        return remaining.Count == 0;
    }

    private bool FillOverlapBusy()
    {
        Model.Dialog.OverlapBusyTasks.Clear();
        var form = Model.Dialog.Form;
        if (form.AssignedTo?.Id is not Guid userId)
        {
            return false;
        }

        if (form.CheckOnly)
        {
            return false;
        }

        var (start, end) = F_Date.ToOffset(form);
        if (end <= start)
        {
            return false;
        }

        foreach (var task in Model.Tasks.Where(item => OccupiesUser(item, userId)))
        {
            if (Model.Dialog.IsEdit && Model.Dialog.EditTarget?.Id == task.Id)
            {
                continue;
            }

            if (task.Status == 5 || task.IsHeld)
            {
                continue;
            }

            var intervals = GetRemainingWorkIntervals(task, Model.Tasks);
            if (intervals.Count == 0)
            {
                continue;
            }

            var hasOverlap = intervals.Any(span => Overlaps(start, end, span.Start, span.End));
            if (hasOverlap)
            {
                Model.Dialog.OverlapBusyTasks.Add(task);
            }
        }

        return Model.Dialog.OverlapBusyTasks.Count > 0;
    }

    private static bool OccupiesUser(APEX_M_TaskItem task, Guid userId)
    {
        if (task.IsDeleted || task.Status == 0)
        {
            return false;
        }

        if (task.AssignedToId == userId)
        {
            return true;
        }

        return false;
    }

    private static bool Overlaps(DateTimeOffset start, DateTimeOffset end, DateTimeOffset? otherStart, DateTimeOffset? otherEnd)
    {
        var from = otherStart ?? start;
        var to = otherEnd ?? from;
        return start < to && from < end;
    }

    private async Task CommitSaveAsync(CancellationToken cancellationToken)
    {
        var form = Model.Dialog.Form;
        if (form.Project?.Id is not Guid projectId || form.AssignedTo?.Id is not Guid assignedTo)
        {
            return;
        }

        var (start, end) = F_Date.ToOffset(form);
        var name = form.Name?.Trim();
        if (Model.Dialog.IsDuplicateMode && !string.IsNullOrWhiteSpace(Model.Dialog.DuplicateSupport))
        {
            if (name != null && !name.EndsWith(Model.Dialog.DuplicateSupport, StringComparison.Ordinal))
            {
                name += Model.Dialog.DuplicateSupport;
            }
        }

        var weekend = !Model.Dialog.IsEdit && form.CountWeekend;
        var hours = F_Date.WorkHours(start, end, form.CountWeekend);
        var folder = string.IsNullOrWhiteSpace(form.Folder) ? "YYMMDD" : form.Folder;
        var payload = new Dictionary<string, object?>
        {
            ["name"] = name,
            ["detail"] = form.Detail,
            ["folder"] = folder,
            ["area"] = form.Area,
            ["project_id"] = projectId,
            ["assigned_to_id"] = assignedTo,
            ["update_by_id"] = App.CurrentUser?.Id,
            ["planned_start"] = start,
            ["planned_end"] = end,
            ["hours_planned"] = hours,
            ["check_only"] = form.CheckOnly
        };
        if (_borrowLines.TryGetValue(assignedTo, out var borrowLine))
        {
            payload["borrow_info"] = borrowLine;
        }
        if (weekend)
        {
            payload["hours_ot"] = hours;
            payload["ot_note"] = F_Date.WeekendOtNote;
        }

        Guid taskId;
        if (Model.Dialog.IsEdit && Model.Dialog.EditTarget is { } target)
        {
            taskId = target.Id;
            await F_Supabase.PatchTaskAsync(taskId, payload, cancellationToken);
        }
        else
        {
            taskId = Guid.NewGuid();
            payload["id"] = taskId;
            payload["assigned_by_id"] = App.CurrentUser?.Id;
            payload["create_by_id"] = App.CurrentUser?.Id;
            payload["status"] = 1;
            payload["progress"] = 0;
            if (Model.Dialog.IsDuplicateMode && Model.Dialog.DuplicateParentId is Guid parentId)
            {
                payload["parent_id"] = parentId;
            }
            await F_Supabase.InsertTaskAsync(payload, cancellationToken);
            if (form.AssignedTo?.Id is Guid assignToId && assignToId != App.CurrentUser?.Id)
            {
                try
                {
                    await F_Supabase.InsertNotifyAsync(new
                    {
                        id = Guid.NewGuid(),
                        send_to_id = assignToId,
                        create_by_id = App.CurrentUser?.Id,
                        kind = "assign",
                        title = (App.CurrentUser?.Name ?? "Someone") + " assigned a task",
                        body = (form.Project?.Key ?? string.Empty) + " : " + name,
                        is_read = false,
                        task_id = taskId
                    }, cancellationToken);
                }
                catch
                {
                }
            }
            F_Mail.SendAssigned(
                form.AssignedTo?.Email,
                (form.Project?.Key ?? string.Empty) + " : " + name,
                name,
                form.Detail,
                start.LocalDateTime,
                end.LocalDateTime,
                App.CurrentUser?.Name);
        }

        if (Model.Dialog.BorrowRequestId is Guid borrowId)
        {
            await F_Supabase.PatchBorrowAsync(borrowId, new { task_id = taskId, update_at = DateTimeOffset.Now }, cancellationToken);
        }

        if (Model.Dialog.FormFiles.Count > 0)
        {
            var locals = Model.Dialog.FormFiles.Select(file => file.StorageKey).ToList();
            try
            {
                await F_Nas.CopyAsync(
                    form.AssignedTo?.Team ?? App.CurrentUser?.Team,
                    form.Project?.Key,
                    form.Project?.Name,
                    isCheckStage: false,
                    folder,
                    locals,
                    cancellationToken);
            }
            catch (Exception ex)
            {
                F_Toast.Push(App, ex.Message);
            }
        }

        foreach (var file in Model.Dialog.FormFiles.ToList())
        {
            var key = await F_Supabase.PutStorageAsync(
                F_Supabase.BucketTaskFile,
                F_Supabase.ObjectName(taskId, file.FileName ?? "file.bin"),
                file.StorageKey,
                cancellationToken);
            await F_Supabase.InsertTaskFileAsync(new
            {
                id = Guid.NewGuid(),
                task_id = taskId,
                file_name = file.FileName,
                storage_key = key,
                file_group = "New",
                created_at = file.CreatedAt ?? DateTimeOffset.Now
            }, cancellationToken);
        }

        Model.Dialog.IsFormOpen = false;
        Model.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;
        Model.Dialog.Form = new APEX_M_TaskForm();
        F_Date.ApplyNewTaskTimes(Model.Dialog.Form);
        Model.Dialog.IsEdit = false;
        Model.Dialog.IsDuplicateMode = false;
        Model.Dialog.ProjectSearch = string.Empty;
        Model.Dialog.UserSearch = string.Empty;
        Model.Dialog.BorrowOpen = false;
        Model.Dialog.BorrowReason = string.Empty;
        Model.Dialog.BorrowRequestId = null;
        Model.Dialog.BorrowPicks.Clear();
        _sessionBorrowed.Clear();
        _borrowLines.Clear();
        await LoadAsync(cancellationToken);
    }

    [RelayCommand(CanExecute = nameof(CanBorrow))]
    private async Task BorrowPersonAsync(CancellationToken cancellationToken)
    {
        var pick = Model.Dialog.BorrowPicks.FirstOrDefault(item => item.IsPicked);
        var me = App.CurrentUser;
        if (pick is null || me is null)
        {
            return;
        }

        var approver = BorrowApprover(pick.User);
        if (approver is null)
        {
            F_Toast.Push(App, F_Lang.Get("L.BorrowNoApprover"));
            return;
        }

        var reason = Model.Dialog.BorrowReason.Trim();
        var requestId = Guid.NewGuid();
        var taskName = Model.Dialog.Form.Name?.Trim();
        var project = Model.Dialog.Form.Project?.Title;
        try
        {
            await F_Supabase.InsertBorrowAsync(new
            {
                id = requestId,
                requester_id = me.Id,
                user_id = pick.User.Id,
                approver_id = approver.Id,
                reason,
                status = "pending",
                task_name = taskName,
                project_name = project,
                task_id = Model.Dialog.IsEdit ? Model.Dialog.EditTarget?.Id : null
            }, cancellationToken);
            await F_Supabase.InsertNotifyAsync(new
            {
                id = Guid.NewGuid(),
                send_to_id = approver.Id,
                create_by_id = me.Id,
                kind = "borrow",
                title = F_Lang.Get("L.BorrowPerson"),
                body = (me.Name ?? me.Email) + " → " + (pick.User.Name ?? "-") + " — " + reason,
                is_read = false,
                borrow_id = requestId,
                task_id = Model.Dialog.IsEdit ? Model.Dialog.EditTarget?.Id : null
            }, cancellationToken);
            Model.Dialog.BorrowRequestId = requestId;
            foreach (var row in Model.Dialog.BorrowPicks)
            {
                row.IsPending = row.User.Id == pick.User.Id;
            }

            var vu = Model.Users.FirstOrDefault(user => string.Equals(user.Name?.Trim(), "Vu Do", StringComparison.OrdinalIgnoreCase));
            F_Mail.SendBorrow(vu?.Email, string.IsNullOrWhiteSpace(taskName) ? pick.User.Name : taskName, project, me.Name, pick.User.Name, reason, approver.Name);
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
        finally
        {
            BorrowPersonCommand.NotifyCanExecuteChanged();
        }
    }

    private bool CanBorrow() =>
        Model.Dialog.BorrowPicks.Any(item => item.IsPicked)
        && Model.Dialog.BorrowPicks.All(item => !item.IsPending)
        && !string.IsNullOrWhiteSpace(Model.Dialog.BorrowReason);

    public void LiveBorrow(F_LiveHit hit)
    {
        var dto = F_Supabase.FromJson<APEXApp.Supabase.Models.APEX_TaskBorrowDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty || dto.RequesterId != App.CurrentUser?.Id)
        {
            return;
        }

        var owns = Model.Dialog.IsFormOpen && Model.Dialog.BorrowRequestId == dto.Id;
        if (owns && dto.UserId is Guid userId)
        {
            var pick = Model.Dialog.BorrowPicks.FirstOrDefault(item => item.User.Id == userId);
            if (pick is not null)
            {
                pick.IsPending = false;
            }

            if (string.Equals(dto.Status, "approved", StringComparison.OrdinalIgnoreCase))
            {
                _sessionBorrowed.Add(userId);
                _borrowLines[userId] = (pick?.User.Name ?? "-") + " — " + (dto.Reason ?? string.Empty);
                DialogUsersView.Refresh();
                var user = Model.Users.FirstOrDefault(item => item.Id == userId);
                if (user is not null)
                {
                    Model.Dialog.Form.AssignedTo = user;
                    Model.Dialog.UserSearch = user.Name ?? string.Empty;
                }
            }
        }

        if (!IsPlanWorkspace && string.Equals(dto.Status, "rejected", StringComparison.OrdinalIgnoreCase))
        {
            F_Toast.Push(App, F_Lang.Get("L.BorrowDenied"));
        }

        BorrowPersonCommand.NotifyCanExecuteChanged();
    }

    private void FillBorrowPicks()
    {
        var mine = App.CurrentUser?.Team;
        var projectId = Model.Dialog.Form?.Project?.Id;
        HashSet<Guid>? members = null;
        if (projectId is Guid pid)
        {
            lock (_projectUsers)
            {
                if (_projectUsers.TryGetValue(pid, out var set))
                {
                    members = set;
                }
            }
        }

        Model.Dialog.BorrowPicks.Clear();
        if (members is null || members.Count == 0)
        {
            BorrowPersonCommand.NotifyCanExecuteChanged();
            return;
        }

        foreach (var user in Model.Users.Where(CanBorrowUser).OrderBy(user => user.Name))
        {
            if (!members.Contains(user.Id))
            {
                continue;
            }

            if (!string.IsNullOrWhiteSpace(mine)
                && string.Equals(user.Team, mine, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var pick = new APEX_M_BorrowPick
            {
                User = user,
                TeamName = string.IsNullOrWhiteSpace(user.Team) ? "-" : user.Team.Trim()
            };
            pick.PropertyChanged += (_, args) => OnBorrowPickChanged(pick, args.PropertyName);
            Model.Dialog.BorrowPicks.Add(pick);
        }

        var view = System.Windows.Data.CollectionViewSource.GetDefaultView(Model.Dialog.BorrowPicks);
        if (view is System.Windows.Data.ListCollectionView list)
        {
            if (list.GroupDescriptions.Count == 0)
            {
                list.GroupDescriptions.Add(new PropertyGroupDescription(nameof(APEX_M_BorrowPick.TeamName)));
            }

            if (list.SortDescriptions.Count == 0)
            {
                list.SortDescriptions.Add(new System.ComponentModel.SortDescription(nameof(APEX_M_BorrowPick.TeamName), System.ComponentModel.ListSortDirection.Ascending));
                list.SortDescriptions.Add(new System.ComponentModel.SortDescription("User.Name", System.ComponentModel.ListSortDirection.Ascending));
            }
        }

        view.Refresh();
        BorrowPersonCommand.NotifyCanExecuteChanged();
    }

    private void OnBorrowPickChanged(APEX_M_BorrowPick pick, string? propertyName)
    {
        if (propertyName != nameof(APEX_M_BorrowPick.IsPicked) || _borrowPickQuiet)
        {
            return;
        }

        if (pick.IsPicked)
        {
            _borrowPickQuiet = true;
            foreach (var other in Model.Dialog.BorrowPicks)
            {
                if (!ReferenceEquals(other, pick))
                {
                    other.IsPicked = false;
                }
            }

            _borrowPickQuiet = false;
        }

        BorrowPersonCommand.NotifyCanExecuteChanged();
    }

    private bool CanBorrowUser(APEX_M_UserItem user)
    {
        if (user.IsDeleted || user.Id == App.CurrentUser?.Id)
        {
            return false;
        }

        var role = F_Permission.NormalizeRole(user.UserRole);
        return role is not ("Admin" or "AdminApp" or "Assistant");
    }

    private APEX_M_UserItem? BorrowApprover(APEX_M_UserItem borrowed)
    {
        var team = Model.Users.Where(user =>
            !user.IsDeleted
            && !string.IsNullOrWhiteSpace(borrowed.Team)
            && string.Equals(user.Team, borrowed.Team, StringComparison.OrdinalIgnoreCase)).ToList();
        if (team.Count == 0)
        {
            team.Add(borrowed);
        }

        var leaders = team.Where(user => F_Permission.NormalizeRole(user.UserRole) == "Leader").ToList();
        var admins = team.Where(user => F_Permission.NormalizeRole(user.UserRole) == "Admin").ToList();
        var borrowedIsLeader = F_Permission.NormalizeRole(borrowed.UserRole) == "Leader";
        if (borrowedIsLeader && team.Count == 1)
        {
            return borrowed;
        }

        if (borrowedIsLeader)
        {
            return admins.FirstOrDefault();
        }

        if (leaders.Count == 1 && admins.Count == 0)
        {
            return leaders[0];
        }

        if (leaders.Count >= 2)
        {
            return admins.FirstOrDefault();
        }

        return admins.FirstOrDefault() ?? leaders.FirstOrDefault();
    }

    [RelayCommand]
    private void EditTask(APEX_M_TaskItem? task)
    {
        if (task is null || !task.CanEdit)
        {
            return;
        }

        FillForm(task, F_Lang.Get("L.EditTask"), isEdit: true, duplicate: false);
    }

    [RelayCommand]
    private void DuplicateTask(APEX_M_TaskItem? task)
    {
        if (task is null || !task.CanDuplicate)
        {
            return;
        }

        FillForm(task, F_Lang.Get("L.DuplicateTask"), isEdit: false, duplicate: true);
    }

    private void FillForm(APEX_M_TaskItem task, string title, bool isEdit, bool duplicate)
    {
        ResetForm();
        Model.Dialog.IsFilesOpen = false;
        Model.Dialog.IsFormFilesOpen = false;
        Model.Dialog.IsEdit = isEdit;
        Model.Dialog.IsDuplicateMode = duplicate;
        Model.Dialog.DuplicateParentId = duplicate ? task.Id : null;
        Model.Dialog.EditTarget = isEdit ? task : null;
        Model.Dialog.FormTitle = title;
        Model.Dialog.DuplicateSupport = "_";
        Model.Dialog.FormFiles.Clear();
        Model.Dialog.Form.PropertyChanged -= OnFormPropertyChanged;

        var start = task.PlannedStart?.LocalDateTime ?? DateTime.Now;
        var end = task.PlannedEnd?.LocalDateTime ?? start.AddHours(8);
        var countWeekend = task.HoursOt > 0
            || !string.IsNullOrWhiteSpace(task.OtNote)
            || start.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday
            || end.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;

        var days = F_Date.WorkDays(start.Date, end.Date, countWeekend);

        var project = Model.Projects.FirstOrDefault(item => item.Id == task.ProjectId)
            ?? (task.ProjectKey is not null ? Model.Projects.FirstOrDefault(item => string.Equals(item.Key, task.ProjectKey, StringComparison.OrdinalIgnoreCase)) : null)
            ?? (task.ProjectTitle is not null ? Model.Projects.FirstOrDefault(item => string.Equals(item.Title, task.ProjectTitle, StringComparison.OrdinalIgnoreCase)) : null);

        if (project is not null && !Model.Projects.Contains(project))
        {
            Model.Projects.Add(project);
        }

        var assigned = Model.Users.FirstOrDefault(item => item.Id == task.AssignedToId)
            ?? App.User?.Users?.FirstOrDefault(item => item.Id == task.AssignedToId)
            ?? task.AssignedToUser
            ?? (task.AssignedToName is not null ? Model.Users.FirstOrDefault(item => string.Equals(item.Name, task.AssignedToName, StringComparison.OrdinalIgnoreCase)) : null);

        if (assigned is not null && !Model.Users.Contains(assigned))
        {
            Model.Users.Add(assigned);
        }

        var form = new APEX_M_TaskForm
        {
            Name = duplicate ? ((task.Name ?? string.Empty) + "_") : task.Name,
            Detail = task.Detail,
            Project = project,
            AssignedTo = assigned,
            Folder = !string.IsNullOrWhiteSpace(task.Folder) ? task.Folder : "YYMMDD",
            Area = task.Area,
            CheckOnly = duplicate ? true : task.CheckOnly,
            CountWeekend = countWeekend,
            PlannedStart = start.Date,
            HourStart = start.Hour,
            MinutesStart = start.Minute,
            HourEnd = end.Hour,
            MinutesEnd = end.Minute,
            Day = days,
            PlannedEnd = end.Date,
            HoursPlanned = task.HoursPlanned ?? F_Date.WorkHours(start, end, countWeekend)
        };

        form.PlannedEnd = end.Date;
        form.HoursPlanned = task.HoursPlanned ?? F_Date.WorkHours(start, end, countWeekend);

        Model.Dialog.ProjectSearch = form.Project?.Title ?? task.ProjectTitle ?? task.ProjectKey ?? string.Empty;
        Model.Dialog.UserSearch = form.AssignedTo?.Name ?? task.AssignedToName ?? string.Empty;
        Model.Dialog.Form = form;
        Model.Dialog.Form.PropertyChanged += OnFormPropertyChanged;

        if (!_projectUsersLoaded)
        {
            _ = LoadProjectUsersAsync(CancellationToken.None);
        }

        DialogUsersView.Refresh();
        RefreshAssigneeTasks();
        SeedFolders();
        Model.Dialog.LockAssignee = false;
        Model.Dialog.IsFormOpen = true;
        SaveTaskCommand.NotifyCanExecuteChanged();
    }

    [RelayCommand]
    private async Task AddFormFileAsync(CancellationToken cancellationToken)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true };
        if (dialog.ShowDialog() != true)
        {
            return;
        }

        foreach (var path in dialog.FileNames)
        {
            Model.Dialog.FormFiles.Add(new APEX_M_TaskFileItem
            {
                Id = Guid.NewGuid(),
                FileName = Path.GetFileName(path),
                StorageKey = path,
                CreatedAt = DateTimeOffset.Now,
                FileGroup = "New"
            });
        }
    }

    [RelayCommand]
    private void RemoveFormFile(APEX_M_TaskFileItem? file)
    {
        if (file is not null)
        {
            Model.Dialog.FormFiles.Remove(file);
        }
    }

    [RelayCommand]
    private void OpenProgress(APEX_M_TaskItem? task)
    {
        if (task is null || !task.EnableProgressPopup)
        {
            return;
        }

        Model.Dialog.ProgressTarget = task;
        Model.Dialog.ProgressDraft = task.Progress;
    }

    [RelayCommand]
    private void CloseProgress()
    {
        Model.Dialog.IsProgressOpen = false;
        if (Model.Dialog.ProgressTarget is { } task)
        {
            task.IsProgressPopupOpen = false;
        }
    }

    [RelayCommand]
    private async Task SaveProgressPopupAsync(CancellationToken cancellationToken)
    {
        var task = Model.Dialog.ProgressTarget;
        if (task is null)
        {
            return;
        }

        task.Progress = Model.Dialog.ProgressDraft;
        await SaveProgressAsync(task, cancellationToken);
        Model.Dialog.IsProgressOpen = false;
        task.IsProgressPopupOpen = false;
    }

    [RelayCommand]
    private void OpenPerformance(APEX_M_TaskItem? task)
    {
        if (task is null || !task.EnablePerformancePopup)
        {
            return;
        }

        Model.Dialog.PerformanceTarget = task;
        Model.Dialog.PerformanceText = task.ReviewComment ?? string.Empty;
        Model.Dialog.PerformanceEdit = false;
    }

    [RelayCommand]
    private void ClosePerformance()
    {
        Model.Dialog.IsPerformanceOpen = false;
        if (Model.Dialog.PerformanceTarget is { } task)
        {
            task.IsPerformancePopupOpen = false;
        }
    }

    [RelayCommand]
    private async Task SavePerformanceAsync(CancellationToken cancellationToken)
    {
        var task = Model.Dialog.PerformanceTarget;
        if (task is null)
        {
            return;
        }

        if (!Model.Dialog.PerformanceEdit)
        {
            Model.Dialog.IsPerformanceOpen = false;
            task.IsPerformancePopupOpen = false;
            return;
        }

        var text = Model.Dialog.PerformanceText?.Trim();
        await F_Supabase.PatchTaskAsync(task.Id, new Dictionary<string, object?>
        {
            ["review_comment"] = text,
            ["update_by_id"] = App.CurrentUser?.Id
        }, cancellationToken);
        task.ReviewComment = text;
        Model.Dialog.IsPerformanceOpen = false;
        task.IsPerformancePopupOpen = false;
    }

    [RelayCommand]
    private void DownloadFile(APEX_M_TaskFileItem? file)
    {
        if (file is not null)
        {
            F_File.SaveWithName(file.FileName, file.StorageKey);
        }
    }

    [RelayCommand]
    private void DownloadChatMedia(APEX_M_TaskChatItem? item)
    {
        if (item is not null)
        {
            F_File.SaveWithName(item.FileName, item.FileData);
        }
    }
}
