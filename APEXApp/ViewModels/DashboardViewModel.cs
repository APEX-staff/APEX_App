using System.Windows.Threading;
using APEXApp.Functions;
using APEXApp.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class DashboardViewModel : ObservableObject
{
    [ObservableProperty]
    private APEX_M_Dashboard model = new();

    [ObservableProperty]
    private TaskViewModel? tasks;

    private DispatcherTimer? _clock;

    public void Bind(TaskViewModel source, APEX_M_Dashboard model)
    {
        if (Tasks is not null)
        {
            Tasks.FilterChanged -= Rebuild;
        }

        Tasks = source;
        Model = model;
        Tasks.FilterChanged += Rebuild;
        EnsureClock();
        Rebuild();
    }

    [RelayCommand]
    private void Rebuild()
    {
        if (Tasks is null)
        {
            return;
        }

        F_Dashboard.Rebuild(Model, Tasks.FilteredTasks(), Tasks.Model);
    }

    private void EnsureClock()
    {
        if (_clock is not null)
        {
            return;
        }

        _clock = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _clock.Tick += (_, _) =>
        {
            var now = DateTime.Now;
            Model.Clock = now.ToString("HH:mm:ss");
            Model.Stamp = now.ToString("yyyy.MM.dd");
        };
        _clock.Start();
    }
}
