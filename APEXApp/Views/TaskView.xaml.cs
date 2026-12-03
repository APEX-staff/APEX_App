using System.Windows;
using System.Windows.Controls;
using APEXApp.ViewModels;
using APEXApp.DebugFeatures.TaskMindmap.Views;

namespace APEXApp.Views;

public partial class TaskView : UserControl
{
#if DEBUG
    private TaskMindmapHostView? _mindmapHost;
    private UIElement? _originalRow1;
    private Grid? _rootGrid;
    private bool _showingOriginal;
#endif

    public TaskView()
    {
        InitializeComponent();
#if DEBUG
        Loaded += OnDebugLoaded;
        DataContextChanged += OnDebugDataContextChanged;
#endif
    }

#if DEBUG
    private void OnDebugLoaded(object sender, RoutedEventArgs e)
    {
        SetupDebugMindmap();
    }

    private void OnDebugDataContextChanged(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (_mindmapHost is not null && e.NewValue is TaskViewModel vm)
        {
            _mindmapHost.Bind(vm);
        }
    }

    private void SetupDebugMindmap()
    {
        if (_mindmapHost is not null)
        {
            if (DataContext is TaskViewModel taskVm)
            {
                _mindmapHost.Bind(taskVm);
            }
            return;
        }

        // The root element in TaskView.xaml is a Grid with 2 rows: Row 0 (TaskFilterBar) and Row 1 (Content)
        if (Content is not Grid rootGrid || rootGrid.Children.Count < 2)
        {
            return;
        }

        _rootGrid = rootGrid;
        // rootGrid.Children[0] is views:TaskFilterBar (Kept untouched at Row 0!)
        // rootGrid.Children[1] is the original Row 1 Grid (DataGrid/CardView)
        _originalRow1 = rootGrid.Children[1];

        _mindmapHost = new TaskMindmapHostView(ToggleOriginalUi);
        Grid.SetRow(_mindmapHost, 1);

        rootGrid.Children.RemoveAt(1);
        _mindmapHost.SetOriginalContent(_originalRow1);
        rootGrid.Children.Add(_mindmapHost);

        if (DataContext is TaskViewModel vm)
        {
            _mindmapHost.Bind(vm);
        }
    }

    private void ToggleOriginalUi()
    {
        if (_rootGrid is null || _originalRow1 is null || _mindmapHost is null)
        {
            return;
        }

        _showingOriginal = !_showingOriginal;
        _rootGrid.Children.RemoveAt(1);

        if (_showingOriginal)
        {
            _mindmapHost.ReleaseOriginalContent();
            _rootGrid.Children.Add(_originalRow1);
        }
        else
        {
            _rootGrid.Children.Remove(_originalRow1);
            _mindmapHost.SetOriginalContent(_originalRow1);
            _rootGrid.Children.Add(_mindmapHost);
        }
    }
#endif
}
