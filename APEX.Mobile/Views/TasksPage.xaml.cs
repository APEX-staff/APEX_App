using APEX.Mobile.ViewModels;

namespace APEX.Mobile.Views;

public partial class TasksPage : ContentPage
{
    public TasksPage() : this(App.Services.GetRequiredService<TasksViewModel>())
    {
    }

    public TasksPage(TasksViewModel vm)
    {
        InitializeComponent();
        BindingContext = vm;
    }

    protected override void OnAppearing()
    {
        base.OnAppearing();
        if (BindingContext is TasksViewModel vm)
        {
            _ = vm.LoadCommand.ExecuteAsync(null);
        }
    }
}
