using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Project : ObservableObject
{
    public ObservableCollection<APEX_M_ProjectItem> Projects { get; } = [];

    public APEX_M_ProjectDialog Dialog { get; } = new();

    public ObservableCollection<string> RevitVersions { get; } = [];

    [ObservableProperty]
    private string searchText = string.Empty;

    [ObservableProperty]
    private bool isGridView;

    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string? error;
}
