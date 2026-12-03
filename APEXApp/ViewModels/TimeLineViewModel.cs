using APEXApp.Models;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.ViewModels;

public partial class TimeLineViewModel : ObservableObject
{
    [ObservableProperty]
    private APEX_M_TimeLine model = new();
}
