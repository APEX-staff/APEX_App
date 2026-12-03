using System.Collections.ObjectModel;
using System.Windows.Media;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Leave : ObservableObject
{
    public ObservableCollection<APEX_M_LeaveItem> Items { get; } = [];

    [ObservableProperty]
    private bool isMine = true;

    [ObservableProperty]
    private bool isGridView;

    [ObservableProperty]
    private int year = DateTime.Today.Year;

    [ObservableProperty]
    private string searchText = "";

    [ObservableProperty]
    private string balanceText = "";

    [ObservableProperty]
    private double balanceWidth;

    [ObservableProperty]
    private Brush balanceBrush = Brushes.Gray;

    [ObservableProperty]
    private bool isRejectOpen;

    [ObservableProperty]
    private string rejectNote = "";

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private bool showApproved;

    [ObservableProperty]
    private bool isBalanceOpen;

    public ObservableCollection<APEX_M_LeaveQuota> Quotas { get; } = [];

    [ObservableProperty]
    private bool isFormOpen;

    [ObservableProperty]
    private string listHint = "";

    public List<APEX_M_LeaveCover> Coverage { get; } = [];

    public bool IsAway(Guid userId, DateTimeOffset moment) =>
        Coverage.Any(item =>
            item.UserId == userId
            && item.Status == "approved"
            && item.Start <= moment
            && item.End >= moment);
}

public sealed class APEX_M_LeaveQuota
{
    public APEX_M_UserItem? User { get; init; }

    public string Team { get; init; } = "-";

    public string Name { get; init; } = "";

    public double Left { get; init; }

    public double Value { get; init; }

    public Brush Brush { get; init; } = Brushes.Gray;

    public string LeftText { get; init; } = "0";
}

public sealed class APEX_M_LeaveCover
{
    public Guid UserId { get; init; }

    public DateTime Day { get; init; }

    public string Status { get; init; } = "";

    public DateTimeOffset Start { get; init; }

    public DateTimeOffset End { get; init; }

    public string Kind { get; init; } = "";
}

public partial class APEX_M_LeaveItem : ObservableObject
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public Guid? ApproverId { get; set; }

    public string? CcId { get; set; }

    [ObservableProperty]
    private string kind = "annual";

    [ObservableProperty]
    private string reason = "";

    [ObservableProperty]
    private string status = "draft";

    [ObservableProperty]
    private string reply = "";

    public DateTimeOffset CreatedAt { get; set; }

    public string? MailState { get; set; }

    public ObservableCollection<APEX_M_LeaveSpan> Spans { get; } = [];

    [ObservableProperty]
    private APEX_M_UserItem? user;

    [ObservableProperty]
    private APEX_M_UserItem? approver;

    [ObservableProperty]
    private APEX_M_UserItem? cc;

    public ObservableCollection<APEX_M_UserItem> CcUsers { get; } = [];

    [ObservableProperty]
    private string ccExtraText = "";

    [ObservableProperty]
    private string ccSummaryTip = "";

    [ObservableProperty]
    private bool hasMultipleCc;

    public IReadOnlyList<Guid> GetCcIds()
    {
        if (string.IsNullOrWhiteSpace(CcId))
        {
            return [];
        }

        var list = new List<Guid>();
        var parts = CcId.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        foreach (var part in parts)
        {
            if (Guid.TryParse(part, out var id))
            {
                list.Add(id);
            }
        }
        return list;
    }

    public bool IsCc(Guid userId)
    {
        if (string.IsNullOrWhiteSpace(CcId))
        {
            return false;
        }

        var parts = CcId.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        foreach (var part in parts)
        {
            if (Guid.TryParse(part, out var id) && id == userId)
            {
                return true;
            }
        }
        return false;
    }

    [ObservableProperty]
    private string kindLabel = "";

    [ObservableProperty]
    private string statusLabel = "";

    [ObservableProperty]
    private string whenText = "";

    [ObservableProperty]
    private string hoursText = "";

    [ObservableProperty]
    private string teamPercent = "";

    [ObservableProperty]
    private double teamValue;

    [ObservableProperty]
    private Brush teamBrush = Brushes.Gray;

    [ObservableProperty]
    private bool hasDetail;

    [ObservableProperty]
    private bool isFrozen;

    [ObservableProperty]
    private string overlapText = "";

    [ObservableProperty]
    private string approverText = "";

    [ObservableProperty]
    private APEX_M_LeaveGroup group = APEX_M_LeaveGroup.Draft;

    [ObservableProperty]
    private Brush statusBrush = Brushes.Gray;

    [ObservableProperty]
    private bool canEdit;

    [ObservableProperty]
    private bool canSend;

    [ObservableProperty]
    private bool canDecide;

    [ObservableProperty]
    private bool canWithdraw;

    [ObservableProperty]
    private bool canDelete;

    [ObservableProperty]
    private bool isRowBusy;
}

public partial class APEX_M_LeaveSpan : ObservableObject
{
    public Guid Id { get; set; }

    [ObservableProperty]
    private DateTime startDate = DateTime.Today;

    [ObservableProperty]
    private string part = "full";

    [ObservableProperty]
    private string startTime = "08:30";

    [ObservableProperty]
    private string endTime = "17:30";

    public bool CanEditTime => Part == "custom";

    partial void OnStartTimeChanged(string value) => ApplyClock(value, formatted => StartTime = formatted);

    partial void OnEndTimeChanged(string value) => ApplyClock(value, formatted => EndTime = formatted);

    public void FinishClock()
    {
        var start = FormatClock(StartTime, allowShort: true);
        var end = FormatClock(EndTime, allowShort: true);
        if (start is not null && start != StartTime)
        {
            StartTime = start;
        }

        if (end is not null && end != EndTime)
        {
            EndTime = end;
        }
    }

    private void ApplyClock(string value, Action<string> write)
    {
        var formatted = FormatClock(value, allowShort: false);
        if (formatted is not null && formatted != value)
        {
            write(formatted);
        }
    }

    public static string? FormatClock(string? raw, bool allowShort)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }

        var text = raw.Trim();
        if (text.Contains(':'))
        {
            var parts = text.Split(':');
            if (parts.Length != 2
                || parts[1].Length < 2
                || !int.TryParse(parts[0], out var hour)
                || !int.TryParse(parts[1], out var minute)
                || hour is < 0 or > 23
                || minute is < 0 or > 59)
            {
                return null;
            }

            return $"{hour:00}:{minute:00}";
        }

        var digits = new string(text.Where(char.IsDigit).ToArray());
        if (digits.Length == 4 || (allowShort && digits.Length == 3))
        {
            var hourText = digits.Length == 3 ? digits[..1] : digits[..2];
            var minuteText = digits.Length == 3 ? digits[1..] : digits[2..];
            if (int.TryParse(hourText, out var hour)
                && int.TryParse(minuteText, out var minute)
                && hour is >= 0 and <= 23
                && minute is >= 0 and <= 59)
            {
                return $"{hour:00}:{minute:00}";
            }
        }

        return null;
    }

    public string DateText => StartDate.ToString("dd/MM/yyyy");

    partial void OnPartChanged(string value)
    {
        switch (value)
        {
            case "morning":
                StartTime = "08:30";
                EndTime = "12:30";
                break;
            case "afternoon":
                StartTime = "13:30";
                EndTime = "17:30";
                break;
            case "full":
                StartTime = "08:30";
                EndTime = "17:30";
                break;
        }

        OnPropertyChanged(nameof(CanEditTime));
    }

    partial void OnStartDateChanged(DateTime value) => OnPropertyChanged(nameof(DateText));

    public DateTimeOffset StartAt { get; set; }

    public DateTimeOffset EndAt { get; set; }

    public string WhenText =>
        StartAt.ToLocalTime().ToString("dd/MM/yyyy HH:mm") + " - " + EndAt.ToLocalTime().ToString("HH:mm");
}

public partial class APEX_M_LeaveForm : ObservableObject
{
    public Guid? Id { get; set; }

    [ObservableProperty]
    private string kind = "annual";

    [ObservableProperty]
    private string reason = "";

    [ObservableProperty]
    private APEX_M_UserItem? approver;

    [ObservableProperty]
    private APEX_M_UserItem? cc;

    public ObservableCollection<APEX_M_LeaveSpan> Spans { get; } = [];
}

public sealed class APEX_M_LeaveKind
{
    public string Code { get; init; } = "";

    public string Label { get; init; } = "";
}

public sealed class APEX_M_LeaveGroup : IComparable
{
    public static APEX_M_LeaveGroup Draft { get; } = new(0);

    public static APEX_M_LeaveGroup Pending { get; } = new(1);

    public static APEX_M_LeaveGroup Rejected { get; } = new(2);

    public static APEX_M_LeaveGroup Approved { get; } = new(3);

    public int Order { get; }

    public string Label { get; set; } = "";

    private APEX_M_LeaveGroup(int order) => Order = order;

    public int CompareTo(object? obj) => Order.CompareTo(obj is APEX_M_LeaveGroup other ? other.Order : 0);

    public override bool Equals(object? obj) => obj is APEX_M_LeaveGroup other && Order == other.Order;

    public override int GetHashCode() => Order;
}

public partial class APEX_M_LeaveDayCell : ObservableObject
{
    public DateTime Date { get; init; }

    public string Text { get; init; } = "";

    public bool InMonth { get; init; }

    [ObservableProperty]
    private bool isSelected;

    [ObservableProperty]
    private bool isToday;
}

public partial class APEX_M_LeaveCcPick : ObservableObject
{
    [ObservableProperty]
    private APEX_M_UserItem user = new();

    [ObservableProperty]
    private bool isPicked;
}
