using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using APEXApp.DebugFeatures.TaskMindmap.Models;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.ViewModels;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.DebugFeatures.TaskMindmap.ViewModels;

public partial class TaskMindmapViewModel : ObservableObject
{
    private const double NodeWidth = 290.0;
    private const double NodeHeight = 98.0;
    private const double HorizontalGap = 80.0;
    private const double VerticalGap = 28.0;

    private readonly List<MindmapTaskItem> _allTasks = [];
    private TaskViewModel? _taskVm;

    public event Action<double>? RequestZoomChange;

    [ObservableProperty]
    private MindmapTaskItem? selectedTask;

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string statusMessage = "Đang tải dữ liệu...";

    /// <summary>
    /// View mode with 3 states:
    /// true  = 1. Bảng dữ liệu (Table)
    /// false = 2. Thẻ lưới (Grid Card)
    /// null  = 3. Sơ đồ tư duy (Mindmap)
    /// </summary>
    [ObservableProperty]
    private bool? viewMode = null; // Default to Mindmap

    [ObservableProperty]
    private int layoutOrientation; // 0 = Horizontal (Ngang), 1 = Vertical (Dọc)

    [ObservableProperty]
    private int totalTaskCount;

    [ObservableProperty]
    private int rootTaskCount;

    [ObservableProperty]
    private double canvasWidth = 2000;

    [ObservableProperty]
    private double canvasHeight = 1200;

    [ObservableProperty]
    private double zoomScale = 1.0;

    public ObservableCollection<MindmapTaskItem> RootTasks { get; } = [];

    public ObservableCollection<MindmapTaskItem> AllFilteredTasks { get; } = [];

    public ObservableCollection<MindmapTaskItem> MindmapNodes { get; } = [];

    public ObservableCollection<MindmapConnection> MindmapConnections { get; } = [];

    // Commands forwarded from TaskViewModel for card actions
    public System.Windows.Input.ICommand? OpenChatCommand => _taskVm?.OpenChatCommand;
    public System.Windows.Input.ICommand? OpenProgressCommand => _taskVm?.OpenProgressCommand;
    public System.Windows.Input.ICommand? OpenPerformanceCommand => _taskVm?.OpenPerformanceCommand;
    public System.Windows.Input.ICommand? StartTaskCommand => _taskVm?.StartTaskCommand;
    public System.Windows.Input.ICommand? CheckTaskCommand => _taskVm?.CheckTaskCommand;
    public System.Windows.Input.ICommand? RecheckTaskCommand => _taskVm?.RecheckTaskCommand;
    public System.Windows.Input.ICommand? CompleteTaskCommand => _taskVm?.CompleteTaskCommand;
    public System.Windows.Input.ICommand? HoldTaskCommand => _taskVm?.HoldTaskCommand;
    public System.Windows.Input.ICommand? ReactLikeCommand => _taskVm?.ReactLikeCommand;

    public string ViewModeTooltip => ViewMode switch
    {
        true => "Chế độ xem: Bảng (Table) [1/3] • Bấm để chuyển sang Thẻ lưới",
        false => "Chế độ xem: Thẻ lưới (Grid Card) [2/3] • Bấm để chuyển sang Sơ đồ Mindmap",
        null => "Chế độ xem: Sơ đồ Mindmap [3/3] • Bấm để chuyển sang Bảng"
    };

    partial void OnViewModeChanged(bool? value)
    {
        OnPropertyChanged(nameof(ViewModeTooltip));
        if (_taskVm != null)
        {
            if (value == true)
            {
                _taskVm.Model.IsGridView = false;
            }
            else if (value == false)
            {
                _taskVm.Model.IsGridView = true;
            }
            else
            {
                CalculateMindmapLayout();
            }
        }
    }

    [RelayCommand]
    public void CycleViewMode()
    {
        // Strictly cycle: true (Table) -> false (Grid Card) -> null (Mindmap) -> true (Table)...
        if (ViewMode == true)
        {
            ViewMode = false;
        }
        else if (ViewMode == false)
        {
            ViewMode = null;
        }
        else
        {
            ViewMode = true;
        }
    }

    public TaskMindmapViewModel()
    {
    }

    public void Bind(TaskViewModel taskVm)
    {
        if (_taskVm is not null)
        {
            _taskVm.FilterChanged -= OnTaskVmFilterChanged;
            _taskVm.Model.PropertyChanged -= OnTaskModelPropertyChanged;
        }

        _taskVm = taskVm;
        _taskVm.FilterChanged += OnTaskVmFilterChanged;
        _taskVm.Model.PropertyChanged += OnTaskModelPropertyChanged;

        // Apply initial view mode
        if (ViewMode == true)
        {
            _taskVm.Model.IsGridView = false;
        }
        else if (ViewMode == false)
        {
            _taskVm.Model.IsGridView = true;
        }

        RebuildFromTaskVm();
    }

    private void OnTaskModelPropertyChanged(object? sender, System.ComponentModel.PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(APEXApp.Models.APEX_M_Task.IsGridView) && _taskVm != null)
        {
            if (ViewMode != null)
            {
                ViewMode = !_taskVm.Model.IsGridView;
            }
        }
    }

    private void OnTaskVmFilterChanged()
    {
        var app = Application.Current;
        if (app is not null && !app.Dispatcher.CheckAccess())
        {
            app.Dispatcher.BeginInvoke(new Action(RebuildFromTaskVm));
            return;
        }

        RebuildFromTaskVm();
    }

    [RelayCommand]
    public void RefreshData()
    {
        if (_taskVm is not null)
        {
            if (_taskVm.RefreshCommand.CanExecute(null))
            {
                _taskVm.RefreshCommand.Execute(null);
            }
        }
    }

    public void RebuildFromTaskVm()
    {
        if (_taskVm is null)
        {
            return;
        }

        var allItems = _taskVm.Model.Tasks;
        if (allItems.Count == 0)
        {
            RootTasks.Clear();
            MindmapNodes.Clear();
            MindmapConnections.Clear();
            TotalTaskCount = 0;
            RootTaskCount = 0;
            return;
        }

        var filtered = _taskVm.FilteredTasks();
        var filteredIds = new HashSet<Guid>(filtered.Select(t => t.Id));

        // Find all matched tasks AND all their ancestors to maintain tree integrity
        var visibleIds = new HashSet<Guid>(filteredIds);
        var byId = allItems.ToDictionary(t => t.Id);

        foreach (var id in filteredIds)
        {
            if (byId.TryGetValue(id, out var item))
            {
                var pId = item.ParentId;
                while (pId is Guid pid && byId.TryGetValue(pid, out var parent))
                {
                    visibleIds.Add(parent.Id);
                    pId = parent.ParentId;
                }
            }
        }

        // Map APEX_M_TaskItem to MindmapTaskItem
        var taskItemsMap = new Dictionary<Guid, MindmapTaskItem>();
        var usersDict = _taskVm.Model.Users.ToDictionary(u => u.Id);
        _allTasks.Clear();

        foreach (var src in allItems)
        {
            if (src.IsDeleted)
            {
                continue;
            }

            var assignerUser = src.AssignedByUser
                ?? (src.AssignedById is Guid abId && usersDict.TryGetValue(abId, out var abUser) ? abUser : null)
                ?? (src.CreateById is Guid cbId && usersDict.TryGetValue(cbId, out var cbUser) ? cbUser : null);

            var assignerName = !string.IsNullOrWhiteSpace(src.AssignedByName) && src.AssignedByName != "-"
                ? src.AssignedByName
                : (assignerUser?.Name ?? "-");

            var assignerInitials = assignerUser?.Initials
                ?? (!string.IsNullOrWhiteSpace(assignerName) && assignerName != "-" ? assignerName[..1].ToUpperInvariant() : "?");

            assignerUser ??= new APEX_M_UserItem
            {
                Id = src.AssignedById ?? Guid.Empty,
                Name = assignerName,
                Initials = assignerInitials
            };

            var assigneeUser = src.AssignedToUser
                ?? (src.AssignedToId is Guid atId && usersDict.TryGetValue(atId, out var atUser) ? atUser : null);

            var assigneeName = !string.IsNullOrWhiteSpace(src.AssignedToName) && src.AssignedToName != "-"
                ? src.AssignedToName
                : (assigneeUser?.Name ?? "Chưa gán");

            var assigneeInitials = assigneeUser?.Initials
                ?? (!string.IsNullOrWhiteSpace(assigneeName) && assigneeName != "Chưa gán" ? assigneeName[..1].ToUpperInvariant() : "?");

            assigneeUser ??= new APEX_M_UserItem
            {
                Id = src.AssignedToId ?? Guid.Empty,
                Name = assigneeName,
                Initials = assigneeInitials
            };

            var item = new MindmapTaskItem
            {
                Id = src.Id,
                TaskItem = src,
                ParentId = src.ParentId,
                RootId = src.RootId,
                Depth = src.Depth,
                Name = string.IsNullOrWhiteSpace(src.Name) ? "(Không có tên)" : src.Name,
                Detail = src.Detail,
                Status = src.Status,
                ProjectId = src.ProjectId,
                ProjectName = src.ProjectName ?? "-",
                ProjectKey = src.ProjectKey ?? "-",
                AssignedById = src.AssignedById,
                AssignedByUser = assignerUser,
                AssignerName = assignerName,
                AssignerInitials = assignerInitials,
                AssignerImage = assignerUser.Image,
                AssignedToId = src.AssignedToId,
                AssignedToUser = assigneeUser,
                AssigneeName = assigneeName,
                AssigneeInitials = assigneeInitials,
                AssigneeImage = assigneeUser.Image,
                PlannedStart = src.PlannedStart,
                PlannedEnd = src.PlannedEnd,
                StartedAt = src.StartedAt,
                CheckedAt = src.CheckedAt,
                CompletedAt = src.CompletedAt,
                HoursPlanned = src.HoursPlanned ?? 0,
                HoursComplete = src.HoursComplete ?? 0,
                HoursOt = src.HoursOt ?? 0,
                CheckOnly = src.CheckOnly,
                IsDeleted = false,
                IsExpanded = true,
                IsVisible = visibleIds.Contains(src.Id)
            };

            taskItemsMap[item.Id] = item;
            _allTasks.Add(item);
        }

        // Link parent & children
        foreach (var item in _allTasks)
        {
            if (item.ParentId is Guid pid && taskItemsMap.TryGetValue(pid, out var parent) && parent != item)
            {
                item.Parent = parent;
                parent.Children.Add(item);
            }
        }

        // Set levels
        foreach (var item in _allTasks.Where(t => t.Parent is null))
        {
            SetLevelRecursively(item, 0, item.Id);
        }

        // Roots for visible tasks
        RootTasks.Clear();
        var roots = _allTasks
            .Where(t => t.IsVisible && (t.Parent is null || !t.Parent.IsVisible))
            .OrderBy(t => t.ProjectKey)
            .ThenBy(t => t.Name)
            .ToList();

        foreach (var r in roots)
        {
            RootTasks.Add(r);
        }

        TotalTaskCount = _allTasks.Count(t => t.IsVisible);
        RootTaskCount = RootTasks.Count;

        // Populate AllFilteredTasks for Grid Card view
        AllFilteredTasks.Clear();
        foreach (var task in _allTasks.Where(t => t.IsVisible))
        {
            AllFilteredTasks.Add(task);
        }

        if (SelectedTask != null && taskItemsMap.TryGetValue(SelectedTask.Id, out var reselected))
        {
            SelectedTask = reselected;
            SelectedTask.IsSelected = true;
        }
        else
        {
            SelectedTask = null;
        }

        CalculateMindmapLayout();
    }

    private static void SetLevelRecursively(MindmapTaskItem item, int level, Guid rootId)
    {
        item.Level = level;
        item.Depth = level;
        item.RootId = rootId;
        foreach (var child in item.Children)
        {
            SetLevelRecursively(child, level + 1, rootId);
        }
    }

    [RelayCommand]
    public void SwitchOrientation(string modeStr)
    {
        if (int.TryParse(modeStr, out var m))
        {
            LayoutOrientation = m;
            CalculateMindmapLayout();
        }
    }

    [RelayCommand]
    public void SwitchView(string mode)
    {
        if (int.TryParse(mode, out var m))
        {
            ViewMode = m switch
            {
                0 => true,   // Table
                1 => false,  // Grid Card
                _ => null    // Mindmap
            };
            if (ViewMode == null)
            {
                CalculateMindmapLayout();
            }
        }
    }

    [RelayCommand]
    public void ExpandAll()
    {
        foreach (var task in _allTasks)
        {
            task.IsExpanded = true;
        }
        CalculateMindmapLayout();
    }

    [RelayCommand]
    public void CollapseAll()
    {
        foreach (var task in _allTasks)
        {
            task.IsExpanded = false;
        }
        CalculateMindmapLayout();
    }

    public void SelectTask(MindmapTaskItem? task)
    {
        if (SelectedTask == task && task != null)
        {
            return;
        }

        foreach (var t in _allTasks)
        {
            if (t != task && t.IsSelected)
            {
                t.IsSelected = false;
            }
        }

        SelectedTask = task;
        if (SelectedTask != null)
        {
            SelectedTask.IsSelected = true;
        }
    }

    [RelayCommand]
    public void ZoomIn()
    {
        var target = Math.Min(2.5, ZoomScale + 0.15);
        if (RequestZoomChange != null)
        {
            RequestZoomChange.Invoke(target);
        }
        else
        {
            ZoomScale = target;
        }
    }

    [RelayCommand]
    public void ZoomOut()
    {
        var target = Math.Max(0.3, ZoomScale - 0.15);
        if (RequestZoomChange != null)
        {
            RequestZoomChange.Invoke(target);
        }
        else
        {
            ZoomScale = target;
        }
    }

    [RelayCommand]
    public void ResetZoom()
    {
        if (RequestZoomChange != null)
        {
            RequestZoomChange.Invoke(1.0);
        }
        else
        {
            ZoomScale = 1.0;
        }
    }

    public void OnNodeToggleExpand(MindmapTaskItem item)
    {
        CalculateMindmapLayout();
    }

    public void CalculateMindmapLayout()
    {
        MindmapNodes.Clear();
        MindmapConnections.Clear();

        if (RootTasks.Count == 0)
        {
            CanvasWidth = 800;
            CanvasHeight = 600;
            return;
        }

        if (LayoutOrientation == 1)
        {
            // Vertical Layout (Top to Bottom)
            var currentX = 50.0;
            var maxX = 0.0;
            var maxY = 0.0;

            foreach (var root in RootTasks)
            {
                var subtreeWidth = MeasureSubtreeWidth(root);
                LayoutNodeVertical(root, currentX, 50.0, subtreeWidth, ref maxX, ref maxY);
                currentX += subtreeWidth + HorizontalGap * 1.5;
            }

            CanvasWidth = Math.Max(1200, maxX + NodeWidth + 100);
            CanvasHeight = Math.Max(800, maxY + NodeHeight + 100);
        }
        else
        {
            // Horizontal Layout (Left to Right)
            var currentY = 50.0;
            var maxX = 0.0;
            var maxY = 0.0;

            foreach (var root in RootTasks)
            {
                var subtreeHeight = MeasureSubtreeHeight(root);
                LayoutNode(root, 50.0, currentY, subtreeHeight, ref maxX, ref maxY);
                currentY += subtreeHeight + VerticalGap * 1.5;
            }

            CanvasWidth = Math.Max(1200, maxX + NodeWidth + 100);
            CanvasHeight = Math.Max(800, maxY + NodeHeight + 100);
        }
    }

    private double MeasureSubtreeWidth(MindmapTaskItem node)
    {
        if (!node.IsExpanded || !node.HasChildren)
        {
            return NodeWidth;
        }

        var visibleChildren = node.Children.Where(c => c.IsVisible).ToList();
        if (visibleChildren.Count == 0)
        {
            return NodeWidth;
        }

        var total = 0.0;
        foreach (var child in visibleChildren)
        {
            total += MeasureSubtreeWidth(child) + HorizontalGap;
        }

        return Math.Max(NodeWidth, total - HorizontalGap);
    }

    private void LayoutNodeVertical(
        MindmapTaskItem node,
        double x,
        double y,
        double allocatedWidth,
        ref double maxX,
        ref double maxY)
    {
        node.X = x + (allocatedWidth - NodeWidth) / 2.0;
        node.Y = y;
        node.Width = NodeWidth;
        node.Height = NodeHeight;
        node.NotifyPositionChanged();

        MindmapNodes.Add(node);

        if (node.X > maxX) maxX = node.X;
        if (node.Y > maxY) maxY = node.Y;

        if (!node.IsExpanded || !node.HasChildren)
        {
            return;
        }

        var visibleChildren = node.Children.Where(c => c.IsVisible).ToList();
        var childX = x;
        var childY = y + NodeHeight + VerticalGap * 2.5;

        foreach (var child in visibleChildren)
        {
            var childSubtreeWidth = MeasureSubtreeWidth(child);
            LayoutNodeVertical(child, childX, childY, childSubtreeWidth, ref maxX, ref maxY);

            var connection = new MindmapConnection(node, child, isVertical: true);
            MindmapConnections.Add(connection);

            childX += childSubtreeWidth + HorizontalGap;
        }
    }

    private double MeasureSubtreeHeight(MindmapTaskItem node)
    {
        if (!node.IsExpanded || !node.HasChildren)
        {
            return NodeHeight;
        }

        var visibleChildren = node.Children.Where(c => c.IsVisible).ToList();
        if (visibleChildren.Count == 0)
        {
            return NodeHeight;
        }

        var total = 0.0;
        foreach (var child in visibleChildren)
        {
            total += MeasureSubtreeHeight(child) + VerticalGap;
        }

        return Math.Max(NodeHeight, total - VerticalGap);
    }

    private void LayoutNode(
        MindmapTaskItem node,
        double x,
        double y,
        double allocatedHeight,
        ref double maxX,
        ref double maxY)
    {
        node.X = x;
        // Center node vertically inside its allocated subtree height
        node.Y = y + (allocatedHeight - NodeHeight) / 2.0;
        node.Width = NodeWidth;
        node.Height = NodeHeight;
        node.NotifyPositionChanged();

        MindmapNodes.Add(node);

        if (node.X > maxX) maxX = node.X;
        if (node.Y > maxY) maxY = node.Y;

        if (!node.IsExpanded || !node.HasChildren)
        {
            return;
        }

        var visibleChildren = node.Children.Where(c => c.IsVisible).ToList();
        var childX = x + NodeWidth + HorizontalGap;
        var childY = y;

        foreach (var child in visibleChildren)
        {
            var childSubtreeHeight = MeasureSubtreeHeight(child);
            LayoutNode(child, childX, childY, childSubtreeHeight, ref maxX, ref maxY);

            // Create arrow connection
            var connection = new MindmapConnection(node, child);
            MindmapConnections.Add(connection);

            childY += childSubtreeHeight + VerticalGap;
        }
    }
}
