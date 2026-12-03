using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using APEXApp.DebugFeatures.TaskMindmap.ViewModels;
using APEXApp.ViewModels;

namespace APEXApp.DebugFeatures.TaskMindmap.Views;

public partial class TaskMindmapHostView : UserControl
{
    private readonly Action? _onToggleOriginalUi;
    public TaskMindmapViewModel ViewModel { get; }

    public TaskMindmapHostView(Action? onToggleOriginalUi = null)
    {
        InitializeComponent();
        _onToggleOriginalUi = onToggleOriginalUi;
        ViewModel = new TaskMindmapViewModel();
        DataContext = ViewModel;
    }

    public void Bind(TaskViewModel taskVm)
    {
        ViewModel.Bind(taskVm);
        OriginalContentContainer.DataContext = taskVm;
    }

    public void SetOriginalContent(UIElement? content)
    {
        OriginalContentContainer.Content = content;
    }

    public UIElement? ReleaseOriginalContent()
    {
        var content = OriginalContentContainer.Content as UIElement;
        OriginalContentContainer.Content = null;
        return content;
    }

    private void OnToggleOriginalUiClicked(object sender, RoutedEventArgs e)
    {
        _onToggleOriginalUi?.Invoke();
    }
}

public class IntToBoolConverter : IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, CultureInfo culture)
    {
        if (value is int intVal && parameter is not null && int.TryParse(parameter.ToString(), out var target))
        {
            return intVal == target;
        }
        return false;
    }

    public object ConvertBack(object value, Type targetType, object parameter, CultureInfo culture)
    {
        if (value is bool b && b && parameter is not null && int.TryParse(parameter.ToString(), out var target))
        {
            return target;
        }
        return Binding.DoNothing;
    }
}

public class IntToVisConverter : IValueConverter
{
    public object Convert(object value, Type targetType, object parameter, CultureInfo culture)
    {
        if (value is int intVal && parameter is not null && int.TryParse(parameter.ToString(), out var target))
        {
            return intVal == target ? Visibility.Visible : Visibility.Collapsed;
        }
        return Visibility.Collapsed;
    }

    public object ConvertBack(object value, Type targetType, object parameter, CultureInfo culture) => Binding.DoNothing;
}

public class NullableBoolToVisConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var targetStr = parameter?.ToString()?.Trim().ToLowerInvariant();
        if (value is bool b)
        {
            if (targetStr == "true" && b) return Visibility.Visible;
            if (targetStr == "false" && !b) return Visibility.Visible;
            if (targetStr == "notmindmap") return Visibility.Visible;
            return Visibility.Collapsed;
        }

        if (value is null)
        {
            if (targetStr is "null" or "{x:null}") return Visibility.Visible;
            if (targetStr == "notmindmap") return Visibility.Collapsed;
            return Visibility.Collapsed;
        }

        return Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) => Binding.DoNothing;
}
