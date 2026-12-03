using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_UserDialog : ObservableObject
{
    [ObservableProperty]
    private bool isFormOpen;

    [ObservableProperty]
    private bool isDeleteOpen;

    [ObservableProperty]
    private bool isEdit;

    [ObservableProperty]
    private string formTitle = "Add User";

    [ObservableProperty]
    private string roleText = "User";

    public ObservableCollection<APEX_M_RoleOption> RoleOptions { get; } = [];

    [ObservableProperty]
    private APEX_M_UserItem form = new();

    [ObservableProperty]
    private APEX_M_UserItem? editTarget;

    [ObservableProperty]
    private APEX_M_UserItem? deleteTarget;
}
