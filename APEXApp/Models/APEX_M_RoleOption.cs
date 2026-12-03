using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_RoleOption : ObservableObject
{
    public string Name { get; }

    [ObservableProperty]
    private bool isChecked;

    [ObservableProperty]
    private bool isEnabled = true;

    public APEX_M_RoleOption(string name, bool isChecked, bool isEnabled)
    {
        Name = name;
        this.isChecked = isChecked;
        this.isEnabled = isEnabled;
    }
}
