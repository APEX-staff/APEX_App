using APEXApp.Functions;
using APEXApp.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp;

public partial class APEXViewModel : ObservableObject
{
    [ObservableProperty]
    private APEX_M _aPEX_M = new();

    [ObservableProperty]
    private APEX_VM _aPEX_VM = new();

    public APEXViewModel()
    {
        APEX_VM.AttachModels(APEX_M);
        _ = APEX_VM.UserViewModel.LoadCommand.ExecuteAsync(null);
        _ = APEX_VM.SetupViewModel.LoadStatusColorsAsync();
    }

    [RelayCommand]
    private void DismissToast(APEX_M_Toast? toast)
    {
        if (toast is not null)
        {
            F_Toast.Dismiss(APEX_M, toast);
        }
    }
}
