using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_Toast : ObservableObject
{
    [ObservableProperty]
    private Guid id = Guid.NewGuid();

    [ObservableProperty]
    private string message = string.Empty;

    [ObservableProperty]
    private bool isFocused;
}
