using System.Windows;
using System.Windows.Controls;

namespace APEXApp.Views;

public partial class TaskFilterBar : UserControl
{
    public static readonly DependencyProperty ShowToolsProperty =
        DependencyProperty.Register(
            nameof(ShowTools),
            typeof(bool),
            typeof(TaskFilterBar),
            new PropertyMetadata(true));

    public bool ShowTools
    {
        get => (bool)GetValue(ShowToolsProperty);
        set => SetValue(ShowToolsProperty, value);
    }

    public TaskFilterBar()
    {
        InitializeComponent();
    }
}
