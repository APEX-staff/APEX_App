using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_ProjectDialog : ObservableObject
{
    [ObservableProperty]
    private bool isFormOpen;

    [ObservableProperty]
    private bool isDeleteOpen;

    [ObservableProperty]
    private bool isEdit;

    [ObservableProperty]
    private string formTitle = "Add Project";

    [ObservableProperty]
    private APEX_M_ProjectItem form = new();

    [ObservableProperty]
    private APEX_M_ProjectItem? editTarget;

    [ObservableProperty]
    private APEX_M_ProjectItem? deleteTarget;

    public ObservableCollection<APEX_M_UserItem> Members { get; } = [];
}
