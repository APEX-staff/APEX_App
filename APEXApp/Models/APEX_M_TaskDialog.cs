using System.Collections.ObjectModel;
using APEXApp.Functions;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_TaskDialog : ObservableObject
{
    [ObservableProperty]
    private bool isFormOpen;

    [ObservableProperty]
    private string formTitle = "New Task";

    [ObservableProperty]
    private bool isEdit;

    [ObservableProperty]
    private bool isDuplicateMode;

    [ObservableProperty]
    private Guid? duplicateParentId;

    [ObservableProperty]
    private bool isFormFilesOpen;

    public int FormFileCount => FormFiles.Count;

    [ObservableProperty]
    private string duplicateSupport = "_";

    [ObservableProperty]
    private APEX_M_TaskItem? editTarget;

    [ObservableProperty]
    private APEX_M_TaskForm form = new();

    [ObservableProperty]
    private bool isFilesOpen;

    [ObservableProperty]
    private APEX_M_TaskItem? fileTarget;

    public ObservableCollection<APEX_M_TaskFileItem> Files { get; } = [];

    public ObservableCollection<APEX_M_TaskFileGroup> FileGroups { get; } = [];

    public ObservableCollection<APEX_M_TaskFileItem> FormFiles { get; } = [];

    public ObservableCollection<APEX_M_TaskItem> AssigneeTasks { get; } = [];

    public ObservableCollection<APEX_M_TaskItem> OverlapBusyTasks { get; } = [];

    public APEX_M_TaskDialog()
    {
        FormFiles.CollectionChanged += (_, _) => OnPropertyChanged(nameof(FormFileCount));
    }

    [ObservableProperty]
    private bool isHoldConfirmOpen;

    [ObservableProperty]
    private bool isProgressOpen;

    [ObservableProperty]
    private APEX_M_TaskItem? progressTarget;

    [ObservableProperty]
    private double progressDraft;

    [ObservableProperty]
    private bool isPerformanceOpen;

    [ObservableProperty]
    private APEX_M_TaskItem? performanceTarget;

    [ObservableProperty]
    private string performanceText = string.Empty;

    [ObservableProperty]
    private bool performanceEdit;

    [ObservableProperty]
    private string projectSearch = string.Empty;

    [ObservableProperty]
    private string userSearch = string.Empty;

    [ObservableProperty]
    private bool isCommentOpen;

    [ObservableProperty]
    private APEX_M_TaskItem? commentTarget;

    [ObservableProperty]
    private string commentText = "Very good!";

    [ObservableProperty]
    private bool isDeleteOpen;

    [ObservableProperty]
    private APEX_M_TaskItem? deleteTarget;

    [ObservableProperty]
    private bool isShareOpen;

    [ObservableProperty]
    private APEX_M_TaskItem? shareTarget;

    [ObservableProperty]
    private bool shareReadOnly;

    [ObservableProperty]
    private string shareMessage = "";

    [ObservableProperty]
    private string shareSearch = "";

    public ObservableCollection<APEX_M_SharePick> SharePicks { get; } = [];

    [ObservableProperty]
    private bool borrowOpen;

    [ObservableProperty]
    private string borrowReason = "";

    [ObservableProperty]
    private Guid? borrowRequestId;

    public ObservableCollection<APEX_M_BorrowPick> BorrowPicks { get; } = [];

    [ObservableProperty]
    private bool lockAssignee;

    public bool CanPickAssignee => !LockAssignee;

    partial void OnLockAssigneeChanged(bool value) => OnPropertyChanged(nameof(CanPickAssignee));
}

public partial class APEX_M_TaskForm : ObservableObject
{
    [ObservableProperty]
    private string? name;

    [ObservableProperty]
    private string? detail;

    [ObservableProperty]
    private Guid? projectId;

    [ObservableProperty]
    private Guid? assignedToId;

    [ObservableProperty]
    private APEX_M_ProjectItem? project;

    [ObservableProperty]
    private APEX_M_UserItem? assignedTo;

    [ObservableProperty]
    private string? folder = "YYMMDD";

    [ObservableProperty]
    private double? area;

    [ObservableProperty]
    private bool checkOnly = true;

    [ObservableProperty]
    private bool countWeekend;

    [ObservableProperty]
    private double? hoursPlanned = 8;

    [ObservableProperty]
    private int day = 1;

    [ObservableProperty]
    private int hourStart = 8;

    [ObservableProperty]
    private int minutesStart;

    [ObservableProperty]
    private int hourEnd = 17;

    [ObservableProperty]
    private int minutesEnd;

    [ObservableProperty]
    private DateTime? plannedStart = DateTime.Today;

    [ObservableProperty]
    private DateTime? plannedEnd = DateTime.Today;

    partial void OnProjectChanged(APEX_M_ProjectItem? value) =>
        ProjectId = value?.Id;

    partial void OnAssignedToChanged(APEX_M_UserItem? value) =>
        AssignedToId = value?.Id;

    partial void OnDayChanged(int value) => Functions.F_Date.RefreshEnd(this);

    partial void OnPlannedStartChanged(DateTime? value) => Functions.F_Date.RefreshEnd(this);
}

public partial class APEX_M_TaskChatItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private APEX_M_UserItem? user;

    [ObservableProperty]
    private string? userName;

    [ObservableProperty]
    private string? body;

    [ObservableProperty]
    private string? fileName;

    [ObservableProperty]
    private string? fileData;

    [ObservableProperty]
    private string? mime;

    [ObservableProperty]
    private DateTimeOffset createdAt;

    [ObservableProperty]
    private bool isMine;

    public bool HasFile => !string.IsNullOrWhiteSpace(FileName) || !string.IsNullOrWhiteSpace(FileData);

    public bool HasNonImageFile => HasFile && !IsImage;

    [ObservableProperty]
    private bool showUserCard = true;

    [ObservableProperty]
    private bool showAvatar = true;

    [ObservableProperty]
    private string editText = string.Empty;

    partial void OnFileNameChanged(string? value)
    {
        OnPropertyChanged(nameof(HasFile));
        OnPropertyChanged(nameof(IsImage));
        OnPropertyChanged(nameof(HasNonImageFile));
        OnPropertyChanged(nameof(Kind));
        OnPropertyChanged(nameof(Image));
    }

    partial void OnFileDataChanged(string? value)
    {
        OnPropertyChanged(nameof(HasFile));
        OnPropertyChanged(nameof(IsImage));
        OnPropertyChanged(nameof(HasNonImageFile));
        OnPropertyChanged(nameof(Kind));
        OnPropertyChanged(nameof(Image));
    }

    partial void OnMimeChanged(string? value)
    {
        OnPropertyChanged(nameof(IsImage));
        OnPropertyChanged(nameof(HasNonImageFile));
        OnPropertyChanged(nameof(Kind));
        OnPropertyChanged(nameof(Image));
    }

    public bool IsImage =>
        Functions.F_File.IsImage(FileName, Mime, FileData);

    public APEX_M_UserItem? Sender => User;

    public string Text => Body ?? string.Empty;

    public string TimeLabel =>
        CreatedAt == default ? string.Empty : CreatedAt.ToLocalTime().ToString("HH:mm");

    public string Kind => IsImage ? "image" : HasNonImageFile ? "file" : "text";

    public string? Image => IsImage ? FileData : null;

    public bool ShowTail => true;

    public bool Tight => false;

    public bool IsPinned => false;

    public bool IsEditing => false;

    public string? ReplyLabel => null;

    public string Duration => string.Empty;

    public string Reactions => string.Empty;

    partial void OnUserChanged(APEX_M_UserItem? value) => OnPropertyChanged(nameof(Sender));

    partial void OnBodyChanged(string? value) => OnPropertyChanged(nameof(Text));

    partial void OnCreatedAtChanged(DateTimeOffset value) => OnPropertyChanged(nameof(TimeLabel));

    [ObservableProperty]
    private string? reactionEmoji;

    [ObservableProperty]
    private string? myReactionKind;

    [ObservableProperty]
    private bool isReactionOpen;
}

public partial class APEX_M_TaskChatGroup : ObservableObject
{
    [ObservableProperty]
    private APEX_M_UserItem? user;

    [ObservableProperty]
    private bool isMine;

    public System.Collections.ObjectModel.ObservableCollection<APEX_M_TaskChatItem> Messages { get; } = [];
}

public partial class APEX_M_TaskFileGroup : ObservableObject
{
    [ObservableProperty]
    private string name = string.Empty;

    [ObservableProperty]
    private System.Windows.Media.Brush statusBrush = System.Windows.Media.Brushes.Gray;

    public ObservableCollection<APEX_M_TaskFileItem> Files { get; } = [];
}

public sealed class APEX_M_FileDrop
{
    public APEX_M_FileDrop(string[] paths, object? item)
    {
        Paths = paths;
        Item = item;
    }

    public string[] Paths { get; }

    public object? Item { get; }
}

public partial class APEX_M_TaskFileItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private string? fileName;

    [ObservableProperty]
    private string? storageKey;

    [ObservableProperty]
    private string? fileGroup;

    [ObservableProperty]
    private DateTimeOffset? createdAt;

    [ObservableProperty]
    private bool isPending;

    public bool IsImage => Functions.F_File.IsImage(FileName, null, StorageKey);

    partial void OnFileNameChanged(string? value) => OnPropertyChanged(nameof(IsImage));

    partial void OnStorageKeyChanged(string? value) => OnPropertyChanged(nameof(IsImage));
}

public partial class APEX_M_ChatAttachment : ObservableObject
{
    [ObservableProperty]
    private string? fileName;

    [ObservableProperty]
    private string? data;

    [ObservableProperty]
    private string? mime;

    public bool IsImage =>
        Mime?.StartsWith("image/", StringComparison.OrdinalIgnoreCase) == true
        || FileName is string name
            && (name.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".webp", StringComparison.OrdinalIgnoreCase)
                || name.EndsWith(".gif", StringComparison.OrdinalIgnoreCase));
}

public partial class APEX_M_TaskHoldItem : ObservableObject
{
    [ObservableProperty]
    private DateTimeOffset? start;

    [ObservableProperty]
    private DateTimeOffset? end;

    [ObservableProperty]
    private double hours;

    public string Detail =>
        F_TaskCalendar.Stamp(Start) + " → " + F_TaskCalendar.Stamp(End) + "  (" + Hours.ToString("0.##") + " h)";

    partial void OnStartChanged(DateTimeOffset? value) => OnPropertyChanged(nameof(Detail));

    partial void OnEndChanged(DateTimeOffset? value) => OnPropertyChanged(nameof(Detail));

    partial void OnHoursChanged(double value) => OnPropertyChanged(nameof(Detail));
}

public partial class APEX_M_SharePick : ObservableObject
{
    [ObservableProperty]
    private APEX_M_UserItem user = new();

    [ObservableProperty]
    private bool isPicked;
}

public partial class APEX_M_BorrowPick : ObservableObject
{
    [ObservableProperty]
    private APEX_M_UserItem user = new();

    public string TeamName { get; init; } = "-";

    [ObservableProperty]
    private bool isPicked;

    [ObservableProperty]
    private bool isPending;
}
