using System.Collections.ObjectModel;
using System.Windows;
using System.Windows.Media;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_TimeSheet : ObservableObject
{
    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private bool isUserMode;

    [ObservableProperty]
    private int year = DateTime.Today.Year;

    [ObservableProperty]
    private int week = 1;

    [ObservableProperty]
    private string weekLabel = string.Empty;

    [ObservableProperty]
    private string monHeader = "Mon";

    [ObservableProperty]
    private string tueHeader = "Tue";

    [ObservableProperty]
    private string wedHeader = "Wed";

    [ObservableProperty]
    private string thuHeader = "Thu";

    [ObservableProperty]
    private string friHeader = "Fri";

    [ObservableProperty]
    private string satHeader = "Sat";

    [ObservableProperty]
    private string sunHeader = "Sun";

    [ObservableProperty]
    private APEX_M_UserItem? selectedUser;

    [ObservableProperty]
    private string userSearch = string.Empty;

    public ObservableCollection<APEX_M_TimeSheetRow> Rows { get; } = [];

    public ObservableCollection<APEX_M_ProjectItem> Projects { get; } = [];

    public ObservableCollection<APEX_M_TimeSheetTypeItem> Types { get; } = [];

    public ObservableCollection<APEX_M_UserItem> Users { get; } = [];
}

public partial class APEX_M_TimeSheetTypeItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private string name = string.Empty;

    public override string ToString() => Name;
}

public partial class APEX_M_TimeSheetRow : ObservableObject
{
    public Guid? StoredId { get; set; }

    [ObservableProperty]
    private APEX_M_UserItem? user;

    [ObservableProperty]
    private string teamName = string.Empty;

    [ObservableProperty]
    private string userGroup = string.Empty;

    [ObservableProperty]
    private string userName = string.Empty;

    [ObservableProperty]
    private APEX_M_ProjectItem? project;

    [ObservableProperty]
    private string projectSearch = string.Empty;

    [ObservableProperty]
    private APEX_M_TimeSheetTypeItem? selectedType;

    [ObservableProperty]
    private string? mon;

    [ObservableProperty]
    private string? tue;

    [ObservableProperty]
    private string? wed;

    [ObservableProperty]
    private string? thu;

    [ObservableProperty]
    private string? fri;

    [ObservableProperty]
    private string? sat;

    [ObservableProperty]
    private string? sun;

    [ObservableProperty]
    private string kind = string.Empty;

    [ObservableProperty]
    private string weekText = string.Empty;

    public bool IsTotal { get; init; }

    public ObservableCollection<APEX_M_TimeTipLine> TaskLines { get; } = [];

    partial void OnSelectedTypeChanged(APEX_M_TimeSheetTypeItem? value)
    {
        if (value is not null)
        {
            Kind = value.Id.ToString();
        }
    }

    partial void OnProjectChanged(APEX_M_ProjectItem? value)
    {
        var title = value?.Title ?? string.Empty;
        if (!string.Equals(ProjectSearch, title, StringComparison.OrdinalIgnoreCase))
        {
            ProjectSearch = title;
        }
    }
}

public sealed class APEX_M_TimeTipLine
{
    public ObservableCollection<APEX_M_TimeTipPiece> Pieces { get; } = [];
}

public sealed class APEX_M_TimeTipPiece
{
    public string Text { get; init; } = "";

    public Brush Brush { get; init; } = Brushes.Black;

    public FontWeight Weight { get; init; } = FontWeights.Normal;
}
