using System.Collections.ObjectModel;
using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Notify : ObservableObject
{
    public ObservableCollection<APEX_M_NotifyItem> Items { get; } = [];

    public ObservableCollection<APEX_M_NotifyItem> Banner { get; } = [];

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private int unreadCount;

    [ObservableProperty]
    private bool isBorrowReviewOpen;

    [ObservableProperty]
    private APEX_M_NotifyItem? borrowReview;
}

public partial class APEX_M_NotifyItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private DateTimeOffset createdAt;

    [ObservableProperty]
    private Guid sendToId;

    [ObservableProperty]
    private Guid? createById;

    [ObservableProperty]
    private string? fromName;

    [ObservableProperty]
    private string? kind;

    [ObservableProperty]
    private string? title;

    [ObservableProperty]
    private string? body;

    [ObservableProperty]
    private bool isRead;

    [ObservableProperty]
    private Guid? taskId;

    [ObservableProperty]
    private Guid? roomId;

    [ObservableProperty]
    private Guid? lineId;

    [ObservableProperty]
    private Guid? borrowId;

    [ObservableProperty]
    private bool isFocused;

    [ObservableProperty]
    private FontWeight fontWeight = FontWeights.Bold;

    public string KindLabel => Kind switch
    {
        "message" => "Chat",
        "task_assign" => "Task",
        "task_complete" => "Done",
        "task_check" => "Check",
        "task_recheck" => "Recheck",
        "task_start" => "Start",
        "task_chat" => "Task chat",
        "task_file" => "File",
        "borrow" => "Borrow",
        "borrow_yes" => "Borrow Approved",
        "borrow_no" => "Borrow Denied",
        "leave" => "Leave",
        "timesheet" => "TimeSheet",
        "assign" => "Task Assign",
        "like" => "Like",
        "share" => "Share",
        "received" => "Received",
        _ => Kind ?? "Info"
    };

    public string SourceTab
    {
        get
        {
            if (string.Equals(Kind, "leave", StringComparison.OrdinalIgnoreCase))
            {
                return "Leave";
            }

            if (string.Equals(Kind, "timesheet", StringComparison.OrdinalIgnoreCase))
            {
                return "TimeSheet";
            }

            if (string.Equals(Kind, "message", StringComparison.OrdinalIgnoreCase) || RoomId is Guid)
            {
                return "Message";
            }

            if (TaskId is Guid
                || (Kind != null && (Kind.StartsWith("task", StringComparison.OrdinalIgnoreCase)
                    || Kind is "assign" or "like" or "share" or "borrow" or "borrow_yes" or "borrow_no")))
            {
                return "Task";
            }

            if ((Title != null && Title.Contains("timesheet", StringComparison.OrdinalIgnoreCase))
                || (Body != null && Body.Contains("timesheet", StringComparison.OrdinalIgnoreCase)))
            {
                return "TimeSheet";
            }

            return "Other";
        }
    }

    public bool IsBorrow => string.Equals(Kind, "borrow", StringComparison.OrdinalIgnoreCase);

    public string TimeLabel => Functions.F_Message.Age(CreatedAt);

    public bool IsMessage => Kind == "message" && RoomId is Guid;

    public bool IsTask => TaskId is Guid;

    partial void OnIsReadChanged(bool value) =>
        FontWeight = value ? FontWeights.Normal : FontWeights.Bold;

    partial void OnKindChanged(string? value)
    {
        OnPropertyChanged(nameof(KindLabel));
        OnPropertyChanged(nameof(IsMessage));
        OnPropertyChanged(nameof(IsTask));
        OnPropertyChanged(nameof(IsBorrow));
        OnPropertyChanged(nameof(SourceTab));
    }

    partial void OnRoomIdChanged(Guid? value)
    {
        OnPropertyChanged(nameof(IsMessage));
        OnPropertyChanged(nameof(SourceTab));
    }

    partial void OnTaskIdChanged(Guid? value)
    {
        OnPropertyChanged(nameof(IsTask));
        OnPropertyChanged(nameof(SourceTab));
    }

    partial void OnTitleChanged(string? value) => OnPropertyChanged(nameof(SourceTab));

    partial void OnBodyChanged(string? value) => OnPropertyChanged(nameof(SourceTab));

    partial void OnCreatedAtChanged(DateTimeOffset value) => OnPropertyChanged(nameof(TimeLabel));
}
