using System.Collections.ObjectModel;
using System.Windows.Media;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_UserItem : ObservableObject
{
    [ObservableProperty]
    private Guid id;

    [ObservableProperty]
    private string? name;

    [ObservableProperty]
    private string? email;

    [ObservableProperty]
    private int projectCount;

    public ObservableCollection<APEX_M_ProjectItem> Projects { get; } = [];

    public bool HasProjects => Projects.Count > 0;

    [ObservableProperty]
    private string? weekTimeTip;

    [ObservableProperty]
    private string? team;

    [ObservableProperty]
    private string? position;

    [ObservableProperty]
    private string? location;

    [ObservableProperty]
    private string? userRole;

    public ObservableCollection<string> Roles { get; } = [];

    [ObservableProperty]
    private DateTimeOffset? createdAt;

    [ObservableProperty]
    private string? image;

    [ObservableProperty]
    private string initials = "?";

    [ObservableProperty]
    private bool hasImage;

    [ObservableProperty]
    private Brush avatarBackground = Brushes.Gray;

    [ObservableProperty]
    private Brush avatarForeground = Brushes.White;

    [ObservableProperty]
    private string? layout;

    [ObservableProperty]
    private APEX_M_UserStatus status = APEX_M_UserStatus.Free;

    public bool IsDeleted =>
        string.Equals(Layout, "delete", StringComparison.OrdinalIgnoreCase)
        || string.Equals(Status.Code, APEX_M_UserStatus.Delete.Code, StringComparison.OrdinalIgnoreCase);

    [ObservableProperty]
    private bool isAdminGroup;

    [ObservableProperty]
    private bool isAdminApp;

    [ObservableProperty]
    private bool hasMenu;

    [ObservableProperty]
    private bool isRowBusy;

    public bool ShowMenuButton => HasMenu && !IsRowBusy;

    public override string ToString() => Name ?? Email ?? string.Empty;

    partial void OnLayoutChanged(string? value) => OnPropertyChanged(nameof(IsDeleted));

    partial void OnStatusChanged(APEX_M_UserStatus value) => OnPropertyChanged(nameof(IsDeleted));

    partial void OnHasMenuChanged(bool value) => OnPropertyChanged(nameof(ShowMenuButton));

    public void SetProjects(IEnumerable<APEX_M_ProjectItem> projects)
    {
        Projects.Clear();
        foreach (var project in projects)
        {
            Projects.Add(project);
        }

        ProjectCount = Projects.Count;
        OnPropertyChanged(nameof(HasProjects));
    }

    partial void OnIsRowBusyChanged(bool value) => OnPropertyChanged(nameof(ShowMenuButton));
}
