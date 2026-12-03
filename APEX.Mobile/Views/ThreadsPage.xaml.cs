using APEX.Mobile.ViewModels;

namespace APEX.Mobile.Views;

public partial class ThreadsPage : ContentPage
{
    public ThreadsPage() : this(App.Services.GetRequiredService<ThreadsViewModel>())
    {
    }

    public ThreadsPage(ThreadsViewModel vm)
    {
        InitializeComponent();
        BindingContext = vm;
    }

    protected override void OnAppearing()
    {
        base.OnAppearing();
        if (BindingContext is ThreadsViewModel vm)
        {
            _ = vm.LoadCommand.ExecuteAsync(null);
        }
    }
}
