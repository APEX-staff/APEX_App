using System.Collections.ObjectModel;
using System.Windows;
using System.Windows.Media;
using APEXApp.Functions;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M : ObservableObject
{
    [ObservableProperty]
    private string titleApp = "APEXApp";

    public IReadOnlyList<SolidColorBrush> BackgroundsWhiteText { get; } = F_Color.CreateBackgroundsWhiteText();

    public IReadOnlyList<SolidColorBrush> BackgroundsBlackText { get; } = F_Color.CreateBackgroundsBlackText();

    [ObservableProperty]
    private APEX_M_UserItem? currentUser;

    [ObservableProperty]
    private bool canRead = true;

    [ObservableProperty]
    private bool canWrite = true;

    [ObservableProperty]
    private bool canDelete = true;

    [ObservableProperty]
    private bool canSeeAllUsers;

    [ObservableProperty]
    private bool canSeeDeletedUsers;

    [ObservableProperty]
    private bool canPurge;

    [ObservableProperty]
    private bool canManageAdmins;

    [ObservableProperty]
    private bool canOpenSetup;

    [ObservableProperty]
    private bool canInteract = true;

    [ObservableProperty]
    private bool canSeeAllTasks;

    [ObservableProperty]
    private bool canAddProject;

    [ObservableProperty]
    private bool canEditProject;

    [ObservableProperty]
    private bool canDeleteProject;

    [ObservableProperty]
    private bool canProjectMenu;

    [ObservableProperty]
    private bool canAddUser;

    [ObservableProperty]
    private bool canEditUser;

    [ObservableProperty]
    private bool canDeleteUser;

    [ObservableProperty]
    private bool canUserMenu;

    [ObservableProperty]
    private bool operatorIsAdminApp;

    [ObservableProperty]
    private APEX_M_Dashboard dashboard = new();

    [ObservableProperty]
    private APEX_M_Task task = new();

    [ObservableProperty]
    private APEX_M_TimeLine timeLine = new();

    [ObservableProperty]
    private APEX_M_User user = new();

    [ObservableProperty]
    private APEX_M_Project project = new();

    [ObservableProperty]
    private APEX_M_Plan plan = new();

    [ObservableProperty]
    private APEX_M_Message message = new();

    [ObservableProperty]
    private APEX_M_Notify notify = new();

    [ObservableProperty]
    private APEX_M_Leave leave = new();

    [ObservableProperty]
    private APEX_M_TimeSheet timeSheet = new();

    [ObservableProperty]
    private APEX_M_Settings settings = new();

    [ObservableProperty]
    private int badgeCount;

    [ObservableProperty]
    private int planBadge;

    [ObservableProperty]
    private int notifyBadge;

    [ObservableProperty]
    private int leaveBadge;

    [ObservableProperty]
    private ImageSource? appIcon;

    [ObservableProperty]
    private ImageSource? taskbarOverlay;

    [ObservableProperty]
    private string taskbarDescription = "APEXApp";

    [ObservableProperty]
    private string navKey = "Task";

    public ObservableCollection<APEX_M_Toast> Toasts { get; } = [];

    private int _taskOpen;

    private int _planOpen;

    public void SetTaskOpen(int value)
    {
        _taskOpen = value;
        BadgeCount = value;
    }

    public void SetPlanOpen(int value)
    {
        _planOpen = value;
        PlanBadge = value;
    }

    partial void OnBadgeCountChanged(int value) => RefreshBar();

    partial void OnPlanBadgeChanged(int value) => RefreshBar();

    partial void OnNotifyBadgeChanged(int value) => RefreshBar();

    public void RefreshBar()
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.BeginInvoke(RefreshBar);
            return;
        }

        var work = BadgeCount + PlanBadge;
        var notify = NotifyBadge;
        TaskbarDescription = $"Tasks: {work} · Notify: {notify}";
        TaskbarOverlay = F_TaskBar.UpdateTaskbarBadge(work, notify);
        F_TaskBar.Describe(work, notify);
    }
}
