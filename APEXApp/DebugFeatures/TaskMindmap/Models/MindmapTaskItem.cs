using System;
using System.Collections.ObjectModel;
using System.Windows;
using System.Windows.Media;
using APEXApp.Models;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.DebugFeatures.TaskMindmap.Models;

public partial class MindmapTaskItem : ObservableObject
{
    public Guid Id { get; set; }
    public Guid? ParentId { get; set; }
    public Guid RootId { get; set; }
    public int Depth { get; set; }

    [ObservableProperty]
    private APEX_M_TaskItem? taskItem;

    [ObservableProperty]
    private APEX_M_UserItem? assignedToUser;

    [ObservableProperty]
    private APEX_M_UserItem? assignedByUser;

    [ObservableProperty]
    private string name = string.Empty;

    [ObservableProperty]
    private string? detail;

    [ObservableProperty]
    private int status = 1;

    [ObservableProperty]
    private Guid? projectId;

    [ObservableProperty]
    private string projectName = "-";

    [ObservableProperty]
    private string projectKey = "-";

    [ObservableProperty]
    private Guid? assignedById;

    [ObservableProperty]
    private string assignerName = "-";

    [ObservableProperty]
    private string assignerInitials = "?";

    [ObservableProperty]
    private string? assignerImage;

    [ObservableProperty]
    private Guid? assignedToId;

    [ObservableProperty]
    private string assigneeName = "-";

    [ObservableProperty]
    private string assigneeInitials = "?";

    [ObservableProperty]
    private string? assigneeImage;

    [ObservableProperty]
    private DateTimeOffset? plannedStart;

    [ObservableProperty]
    private DateTimeOffset? plannedEnd;

    [ObservableProperty]
    private DateTimeOffset? startedAt;

    [ObservableProperty]
    private DateTimeOffset? checkedAt;

    [ObservableProperty]
    private DateTimeOffset? completedAt;

    [ObservableProperty]
    private double hoursPlanned;

    [ObservableProperty]
    private double hoursComplete;

    [ObservableProperty]
    private double hoursOt;

    [ObservableProperty]
    private bool checkOnly;

    [ObservableProperty]
    private bool isDeleted;

    [ObservableProperty]
    private int level;

    [ObservableProperty]
    private bool isExpanded = true;

    [ObservableProperty]
    private bool isSelected;

    [ObservableProperty]
    private bool isVisible = true;

    // Mindmap layout coordinates (Canvas)
    [ObservableProperty]
    private double x;

    [ObservableProperty]
    private double y;

    [ObservableProperty]
    private double width = 290;

    [ObservableProperty]
    private double height = 98;

    public MindmapTaskItem? Parent { get; set; }

    public ObservableCollection<MindmapTaskItem> Children { get; } = [];

    public bool HasChildren => Children.Count > 0;

    public int ChildrenCount => Children.Count;

    public string ExpandChevron => IsExpanded ? "▼" : "▶";

    public Visibility ExpandChevronVisibility => HasChildren ? Visibility.Visible : Visibility.Hidden;

    partial void OnIsExpandedChanged(bool value)
    {
        OnPropertyChanged(nameof(ExpandChevron));
    }

    public Point ConnectionStartPoint => new(X + Width, Y + Height / 2.0);

    public Point ConnectionEndPoint => new(X, Y + Height / 2.0);

    public Point VerticalConnectionStartPoint => new(X + Width / 2.0, Y + Height);

    public Point VerticalConnectionEndPoint => new(X + Width / 2.0, Y);

    public string StatusName => Status switch
    {
        0 => "Completed",
        1 => "New",
        2 => "Started",
        3 => "Checked",
        4 => "Rechecked",
        5 => "Held",
        _ => "Unknown"
    };

    public Brush StatusBrush => Status switch
    {
        0 => new SolidColorBrush(Color.FromRgb(46, 125, 50)),   // Green
        1 => new SolidColorBrush(Color.FromRgb(33, 150, 243)),  // Blue
        2 => new SolidColorBrush(Color.FromRgb(255, 152, 0)),  // Orange
        3 => new SolidColorBrush(Color.FromRgb(156, 39, 176)), // Purple
        4 => new SolidColorBrush(Color.FromRgb(0, 188, 212)),  // Cyan
        5 => new SolidColorBrush(Color.FromRgb(244, 67, 54)),  // Red
        _ => new SolidColorBrush(Color.FromRgb(158, 158, 158)) // Grey
    };

    public Brush StatusBadgeBackground => Status switch
    {
        0 => new SolidColorBrush(Color.FromArgb(40, 46, 125, 50)),
        1 => new SolidColorBrush(Color.FromArgb(40, 33, 150, 243)),
        2 => new SolidColorBrush(Color.FromArgb(40, 255, 152, 0)),
        3 => new SolidColorBrush(Color.FromArgb(40, 156, 39, 176)),
        4 => new SolidColorBrush(Color.FromArgb(40, 0, 188, 212)),
        5 => new SolidColorBrush(Color.FromArgb(40, 244, 67, 54)),
        _ => new SolidColorBrush(Color.FromArgb(40, 158, 158, 158))
    };

    public Brush StatusBackground => TaskItem?.StatusBackground ?? StatusBrush;

    public string DeadlineText => TaskItem?.DeadlineText ?? TimeRangeText;

    public double? HoursReport => TaskItem?.HoursReport ?? (HoursComplete > 0 ? HoursComplete : null);

    public string AreaTip => TaskItem?.AreaTip ?? "Area :";

    public string NoteTip => TaskItem?.NoteTip ?? "Note :";

    public string Tooltip => TaskItem?.Tooltip ?? Detail ?? "";

    public string OtTooltip => TaskItem?.OtTooltip ?? "";

    public bool EnableProgressPopup => TaskItem?.EnableProgressPopup ?? false;

    public bool EnablePerformancePopup => TaskItem?.EnablePerformancePopup ?? false;

    public string TimeRangeText
    {
        get
        {
            var start = PlannedStart?.LocalDateTime.ToString("dd/MM HH:mm") ?? "-";
            var end = PlannedEnd?.LocalDateTime.ToString("dd/MM HH:mm") ?? "-";
            return $"{start} ~ {end}";
        }
    }

    public string HoursText
    {
        get
        {
            if (HoursComplete > 0)
            {
                return $"{HoursComplete:0.#}h / {HoursPlanned:0.#}h";
            }
            return $"{HoursPlanned:0.#}h";
        }
    }

    public void NotifyPositionChanged()
    {
        OnPropertyChanged(nameof(ConnectionStartPoint));
        OnPropertyChanged(nameof(ConnectionEndPoint));
        OnPropertyChanged(nameof(VerticalConnectionStartPoint));
        OnPropertyChanged(nameof(VerticalConnectionEndPoint));
        OnPropertyChanged(nameof(StatusBackground));
        OnPropertyChanged(nameof(DeadlineText));
        OnPropertyChanged(nameof(HoursReport));
        OnPropertyChanged(nameof(Tooltip));
    }
}
