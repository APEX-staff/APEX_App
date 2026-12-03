using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_User : ObservableObject
{
    public ObservableCollection<APEX_M_UserItem> Users { get; } = [];

    public IReadOnlyList<APEX_M_UserStatus> Statuses { get; } = APEX_M_UserStatus.All;

    public APEX_M_UserDialog Dialog { get; } = new();

    public ObservableCollection<string> Teams { get; } = [];

    public ObservableCollection<string> Positions { get; } = [];

    public ObservableCollection<string> AssignableRoles { get; } = [];

    [ObservableProperty]
    private string searchText = string.Empty;

    [ObservableProperty]
    private bool isGridView;

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string? error;
}
