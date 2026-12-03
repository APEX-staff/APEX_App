using APEX.Mobile.ViewModels;

namespace APEX.Mobile.Views;

public partial class AssignPage : ContentPage
{
    public AssignPage() : this(App.Services.GetRequiredService<AssignViewModel>())
    {
    }

    public AssignPage(AssignViewModel vm)
    {
        InitializeComponent();
        BindingContext = vm;
    }

    protected override void OnAppearing()
    {
        base.OnAppearing();
        if (BindingContext is AssignViewModel vm)
        {
            _ = vm.LoadCommand.ExecuteAsync(null);
        }
    }
}
