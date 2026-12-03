using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Task : ObservableObject
{
    public ObservableCollection<APEX_M_TaskItem> Tasks { get; } = [];

    public ObservableCollection<APEX_M_ProjectItem> Projects { get; } = [];

    public ObservableCollection<APEX_M_UserItem> Users { get; } = [];

    public ObservableCollection<APEX_M_TaskStatus> StatusFilters { get; } = [];

    public ObservableCollection<string> Folders { get; } = [];

    public APEX_M_TaskDialog Dialog { get; } = new();

    [ObservableProperty]
    private string searchText = string.Empty;

    [ObservableProperty]
    private string projectSearch = string.Empty;

    [ObservableProperty]
    private APEX_M_ProjectItem? filterProject;

    [ObservableProperty]
    private bool isAssignedToMe = true;

    [ObservableProperty]
    private bool isAssignedByMe;

    private bool assignedSync;

    [ObservableProperty]
    private bool filterToday;

    [ObservableProperty]
    private int? filterWeek;

    [ObservableProperty]
    private int? filterMonth = DateTime.Now.Month;

    [ObservableProperty]
    private int? filterYear = DateTime.Now.Year;

    [ObservableProperty]
    private bool isGridView;

    [ObservableProperty]
    private APEX_M_TaskItem? selectedTask;

    [ObservableProperty]
    private bool isChatOpen;

    [ObservableProperty]
    private string chatDraft = string.Empty;

    public ObservableCollection<APEX_M_TaskChatItem> ChatMessages { get; } = [];

    public ObservableCollection<APEX_M_TaskChatGroup> ChatGroups { get; } = [];

    [ObservableProperty]
    private bool isImageViewerOpen;

    [ObservableProperty]
    private string? viewerImage;

    [ObservableProperty]
    private string? viewerMedia;

    [ObservableProperty]
    private string? viewerWeb;

    [ObservableProperty]
    private string viewerKind = "image";

    [ObservableProperty]
    private bool viewerBusy;

    [ObservableProperty]
    private int viewerIndex;

    [ObservableProperty]
    private string viewerLabel = "";

    [ObservableProperty]
    private bool viewerHasMany;

    public List<string> ViewerAlbum { get; set; } = [];

    public ObservableCollection<APEX_M_ChatAttachment> ChatAttachments { get; } = [];

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string? error;

    [ObservableProperty]
    private int openTaskCount;

    [ObservableProperty]
    private int unreadChatCount;

    [ObservableProperty]
    private int unreadFileCount;

    public APEX_M_Task()
    {
        foreach (var status in APEX_M_TaskStatus.CreateFilters())
        {
            StatusFilters.Add(status);
        }
    }

    partial void OnFilterProjectChanged(APEX_M_ProjectItem? value)
    {
        if (value is not null && !string.IsNullOrWhiteSpace(value.Key) && value.Key != "-")
        {
            var title = value.Title;
            if (!string.Equals(ProjectSearch, title, StringComparison.OrdinalIgnoreCase))
            {
                ProjectSearch = title;
            }
        }
        else if (value is null)
        {
            if (!string.IsNullOrEmpty(ProjectSearch))
            {
                ProjectSearch = string.Empty;
            }
        }
    }

    partial void OnIsAssignedToMeChanged(bool value)
    {
        if (assignedSync)
        {
            return;
        }

        assignedSync = true;
        IsAssignedByMe = !value;
        assignedSync = false;
    }

    partial void OnIsAssignedByMeChanged(bool value)
    {
        if (assignedSync)
        {
            return;
        }

        assignedSync = true;
        IsAssignedToMe = !value;
        assignedSync = false;
    }
}
