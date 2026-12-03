using APEX.Core.Services;
using APEX.Mobile.Services;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEX.Mobile.ViewModels;

public partial class LoginViewModel(AuthService auth, AppSession session) : ObservableObject
{
    [ObservableProperty]
    private string login = "";

    [ObservableProperty]
    private string error = "";

    [ObservableProperty]
    private bool isBusy;

    [RelayCommand]
    private async Task SignInAsync()
    {
        if (IsBusy)
        {
            return;
        }

        IsBusy = true;
        Error = "";
        try
        {
            var user = await auth.SignInAsync(Login);
            session.SignIn(user);
            App.ShowShell();
        }
        catch (Exception ex)
        {
            Error = ex.Message;
        }
        finally
        {
            IsBusy = false;
        }
    }
}
