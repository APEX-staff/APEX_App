using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_TaskItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private string? name;

    [ObservableProperty]
    private string? detail;

    [ObservableProperty]
    private string? folder;

    [ObservableProperty]
    private Guid? projectId;

    [ObservableProperty]
    private string projectName = "-";

    [ObservableProperty]
    private string? projectKey;

    [ObservableProperty]
    private string projectTitle = "-";

    [ObservableProperty]
    private string projectGroupTitle = "-";

    [ObservableProperty]
    private string? projectImage;

    [ObservableProperty]
    private string projectInitials = "?";

    [ObservableProperty]
    private bool projectHasImage;

    [ObservableProperty]
    private System.Windows.Media.Brush projectAvatarBackground = System.Windows.Media.Brushes.Gray;

    [ObservableProperty]
    private System.Windows.Media.Brush projectAvatarForeground = System.Windows.Media.Brushes.White;

    [ObservableProperty]
    private string? projectRevit;

    [ObservableProperty]
    private DateTimeOffset? projectCreatedAt;

    [ObservableProperty]
    private Guid? parentId;

    [ObservableProperty]
    private Guid? assignedToId;

    [ObservableProperty]
    private APEX_M_UserItem? assignedToUser;

    [ObservableProperty]
    private string? assignedToName;

    [ObservableProperty]
    private Guid? createById;

    [ObservableProperty]
    private Guid? assignedById;

    [ObservableProperty]
    private string? assignedByName;

    [ObservableProperty]
    private int status;

    [ObservableProperty]
    private string statusName = "New";

    [ObservableProperty]
    private bool checkOnly;

    [ObservableProperty]
    private bool isCurrentOnlyCheck;

    [ObservableProperty]
    private double? hoursPlanned;

    [ObservableProperty]
    private double? hoursComplete;

    [ObservableProperty]
    private double? hoursReport;

    [ObservableProperty]
    private double? hoursOt;

    [ObservableProperty]
    private string? otNote;

    [ObservableProperty]
    private string? borrowInfo;

    public System.Collections.ObjectModel.ObservableCollection<APEX_M_TaskFileItem> PendingFiles { get; } = [];

    public int FileBadge => UnreadFileCount > 0 ? UnreadFileCount : PendingFiles.Count;

    public void TouchFiles() => OnPropertyChanged(nameof(FileBadge));

    partial void OnUnreadFileCountChanged(int value) => OnPropertyChanged(nameof(FileBadge));

    [ObservableProperty]
    private double? area;

    [ObservableProperty]
    private string noteTip = "Note :";

    [ObservableProperty]
    private string areaTip = "Area :";

    [ObservableProperty]
    private double holdHoursTotal;

    [ObservableProperty]
    private int depth;

    [ObservableProperty]
    private Guid rootId;

    [ObservableProperty]
    private string? layout;

    [ObservableProperty]
    private DateTimeOffset? createdAt;

    [ObservableProperty]
    private DateTimeOffset? plannedStart;

    [ObservableProperty]
    private DateTimeOffset? plannedEnd;

    [ObservableProperty]
    private DateTimeOffset? startedAt;

    [ObservableProperty]
    private DateTimeOffset? completedAt;

    [ObservableProperty]
    private DateTimeOffset? checkedAt;

    [ObservableProperty]
    private double progress;

    [ObservableProperty]
    private double performance;

    [ObservableProperty]
    private System.Windows.Media.Brush performanceForeground = System.Windows.Media.Brushes.Gray;

    [ObservableProperty]
    private int unreadChatCount;

    [ObservableProperty]
    private int unreadFileCount;

    [ObservableProperty]
    private string? reviewComment;

    [ObservableProperty]
    private string tooltip = string.Empty;

    [ObservableProperty]
    private bool showStart;

    [ObservableProperty]
    private bool enableStart;

    [ObservableProperty]
    private bool showCheck;

    [ObservableProperty]
    private bool enableCheck;

    [ObservableProperty]
    private bool showRecheck;

    [ObservableProperty]
    private bool enableRecheck;

    [ObservableProperty]
    private bool showComplete;

    [ObservableProperty]
    private bool enableComplete;

    [ObservableProperty]
    private bool showHold;

    [ObservableProperty]
    private bool enableHold;

    public bool IsHeld => Status == 5;

    public bool CanHoldNow => Status != 0;

    [ObservableProperty]
    private System.Windows.Media.Brush statusBackground = System.Windows.Media.Brushes.Transparent;

    [ObservableProperty]
    private bool canStart;

    [ObservableProperty]
    private bool canCheck;

    [ObservableProperty]
    private bool canRecheck;

    [ObservableProperty]
    private bool canComplete;

    [ObservableProperty]
    private bool canHold;

    [ObservableProperty]
    private bool hasMenu;

    [ObservableProperty]
    private bool isRowBusy;

    [ObservableProperty]
    private APEX_M_UserItem? assignedByUser;

    [ObservableProperty]
    private string deadlineText = "-";

    [ObservableProperty]
    private bool canEdit;

    [ObservableProperty]
    private bool canDuplicate;

    [ObservableProperty]
    private bool canDelete;

    [ObservableProperty]
    private bool enableProgressPopup;

    [ObservableProperty]
    private bool enablePerformancePopup;

    [ObservableProperty]
    private bool enableFile = true;

    [ObservableProperty]
    private bool showFileAdd = true;

    [ObservableProperty]
    private bool showLike = true;

    [ObservableProperty]
    private bool showChat = true;

    [ObservableProperty]
    private bool showFiles = true;

    [ObservableProperty]
    private bool enableRowExtras = true;

    [ObservableProperty]
    private System.Windows.Media.Brush? progressForeground;

    [ObservableProperty]
    private bool hasLike;

    [ObservableProperty]
    private bool isSharedWithMe;

    [ObservableProperty]
    private bool shareReadOnly;

    [ObservableProperty]
    private bool canShare;

    [ObservableProperty]
    private bool isProgressPopupOpen;

    [ObservableProperty]
    private bool isPerformancePopupOpen;

    public System.Collections.ObjectModel.ObservableCollection<APEX_M_TaskHoldItem> HoldHistory { get; } = [];

    public bool ShowMenuButton => HasMenu && !IsRowBusy;

    [ObservableProperty]
    private bool isReactionOpen;

    [ObservableProperty]
    private string? myReactionKind;

    [ObservableProperty]
    private string reactionEmoji = "👍";

    [ObservableProperty]
    private string? partnerReactionKind;

    [ObservableProperty]
    private string partnerReactionEmoji = "";

    public bool ShowPartnerReaction => !string.IsNullOrWhiteSpace(PartnerReactionKind);

    [ObservableProperty]
    private System.Windows.Media.Brush likeForeground = System.Windows.Media.Brushes.Black;

    [ObservableProperty]
    private string? hoursTooltip;

    [ObservableProperty]
    private string? otTooltip;

    [ObservableProperty]
    private string? holdTooltip;

    public bool IsDeleted =>
        string.Equals(Layout, "delete", StringComparison.OrdinalIgnoreCase);

    public Thickness Indent => new(Depth * 16, 0, 0, 0);

    partial void OnStatusChanged(int value)
    {
        OnPropertyChanged(nameof(IsHeld));
        OnPropertyChanged(nameof(CanHoldNow));
    }

    partial void OnLayoutChanged(string? value) => OnPropertyChanged(nameof(IsDeleted));

    partial void OnDepthChanged(int value) => OnPropertyChanged(nameof(Indent));

    partial void OnHasMenuChanged(bool value) => OnPropertyChanged(nameof(ShowMenuButton));

    partial void OnIsRowBusyChanged(bool value) => OnPropertyChanged(nameof(ShowMenuButton));

    partial void OnPartnerReactionKindChanged(string? value) => OnPropertyChanged(nameof(ShowPartnerReaction));



    partial void OnPlannedStartChanged(DateTimeOffset? value)
    {
        OnPropertyChanged(nameof(PlanRangeText));
        OnPropertyChanged(nameof(PlanRangeTooltip));
    }

    partial void OnPlannedEndChanged(DateTimeOffset? value)
    {
        OnPropertyChanged(nameof(PlanRangeText));
        OnPropertyChanged(nameof(PlanRangeTooltip));
    }

    public string PlanRangeText
    {
        get
        {
            if (PlannedStart is not DateTimeOffset s && PlannedEnd is not DateTimeOffset e)
            {
                return "-";
            }

            if (PlannedStart is DateTimeOffset start && PlannedEnd is DateTimeOffset end)
            {
                var localStart = start.ToLocalTime();
                var localEnd = end.ToLocalTime();
                if (localStart.Date == localEnd.Date)
                {
                    return $"{localStart:HH:mm} - {localEnd:HH:mm} ({localStart:dd/MM/yyyy})";
                }

                return $"{localStart:HH:mm dd/MM} - {localEnd:HH:mm dd/MM/yyyy}";
            }

            if (PlannedStart is DateTimeOffset onlyStart)
            {
                return $"{onlyStart.ToLocalTime():HH:mm dd/MM/yyyy} - ...";
            }

            return $"... - {PlannedEnd!.Value.ToLocalTime():HH:mm dd/MM/yyyy}";
        }
    }

    public string PlanRangeTooltip
    {
        get
        {
            var startStr = PlannedStart.HasValue ? PlannedStart.Value.ToLocalTime().ToString("HH:mm dd/MM/yyyy") : "-";
            var endStr = PlannedEnd.HasValue ? PlannedEnd.Value.ToLocalTime().ToString("HH:mm dd/MM/yyyy") : "-";
            return $"Plan Start: {startStr}\nPlan End: {endStr}";
        }
    }
}
