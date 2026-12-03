using System.Collections.ObjectModel;
using System.Windows.Media;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Dashboard : ObservableObject
{
    public ObservableCollection<APEX_M_DashKpi> Kpis { get; } = [];

    public ObservableCollection<APEX_M_DashSlice> StatusSlices { get; } = [];

    public ObservableCollection<APEX_M_DashBar> ProjectBars { get; } = [];

    public ObservableCollection<APEX_M_DashBar> PerfBars { get; } = [];

    public ObservableCollection<APEX_M_DashRank> Podium { get; } = [];

    public ObservableCollection<APEX_M_DashRank> Ranking { get; } = [];

    public ObservableCollection<APEX_M_DashBar> FolderBars { get; } = [];

    public ObservableCollection<APEX_M_DashBar> WeekDays { get; } = [];

    public ObservableCollection<APEX_M_DashBar> HoursMix { get; } = [];

    public ObservableCollection<APEX_M_DashFeed> Feed { get; } = [];

    [ObservableProperty]
    private string clock = DateTime.Now.ToString("HH:mm:ss");

    [ObservableProperty]
    private string stamp = DateTime.Now.ToString("yyyy.MM.dd");

    [ObservableProperty]
    private string scopeText = "SCOPE · TASK TABLE";

    [ObservableProperty]
    private string sampleText = "0 TASKS IN FRAME";

    [ObservableProperty]
    private double confidence;

    [ObservableProperty]
    private string confidenceText = "0.0%";

    [ObservableProperty]
    private string confidenceHint = "Completion probability from filtered load.";

    [ObservableProperty]
    private double avgPerformance;

    [ObservableProperty]
    private double avgProgress;

    [ObservableProperty]
    private bool hasPeople;

    [ObservableProperty]
    private bool hasTasks;
}

public partial class APEX_M_DashKpi : ObservableObject
{
    [ObservableProperty]
    private string code = "";

    [ObservableProperty]
    private string label = "";

    [ObservableProperty]
    private string value = "0";

    [ObservableProperty]
    private string unit = "";

    [ObservableProperty]
    private double ring;

    [ObservableProperty]
    private Brush accent = Brushes.Gray;
}

public partial class APEX_M_DashSlice : ObservableObject
{
    [ObservableProperty]
    private string name = "";

    [ObservableProperty]
    private int count;

    [ObservableProperty]
    private double ratio;

    [ObservableProperty]
    private string percentText = "0%";

    [ObservableProperty]
    private Brush fill = Brushes.Gray;

    [ObservableProperty]
    private double startAngle;

    [ObservableProperty]
    private double endAngle;
}

public partial class APEX_M_DashBar : ObservableObject
{
    [ObservableProperty]
    private string name = "";

    [ObservableProperty]
    private string valueText = "";

    [ObservableProperty]
    private double ratio;

    [ObservableProperty]
    private double columnHeight;

    [ObservableProperty]
    private Brush fill = Brushes.Gray;
}

public partial class APEX_M_DashRank : ObservableObject
{
    [ObservableProperty]
    private int place;

    [ObservableProperty]
    private string placeText = "01";

    [ObservableProperty]
    private string name = "-";

    [ObservableProperty]
    private string team = "-";

    [ObservableProperty]
    private string scoreText = "0";

    [ObservableProperty]
    private string meta = "";

    [ObservableProperty]
    private double score;

    [ObservableProperty]
    private bool isPodium;

    [ObservableProperty]
    private string medal = "";

    [ObservableProperty]
    private Brush medalBrush = Brushes.Gray;

    [ObservableProperty]
    private double podiumHeight;

    [ObservableProperty]
    private APEX_M_UserItem? user;
}

public partial class APEX_M_DashFeed : ObservableObject
{
    [ObservableProperty]
    private string title = "-";

    [ObservableProperty]
    private string sub = "";

    [ObservableProperty]
    private string tag = "";

    [ObservableProperty]
    private Brush tagBrush = Brushes.Gray;
}
