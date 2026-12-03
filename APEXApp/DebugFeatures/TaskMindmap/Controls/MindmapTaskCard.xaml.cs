using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using APEXApp.DebugFeatures.TaskMindmap.Models;

namespace APEXApp.DebugFeatures.TaskMindmap.Controls;

public partial class MindmapTaskCard : UserControl
{
    public static readonly RoutedEvent ToggleExpandRequestedEvent = EventManager.RegisterRoutedEvent(
        nameof(ToggleExpandRequested),
        RoutingStrategy.Bubble,
        typeof(RoutedEventHandler),
        typeof(MindmapTaskCard));

    public event RoutedEventHandler ToggleExpandRequested
    {
        add => AddHandler(ToggleExpandRequestedEvent, value);
        remove => RemoveHandler(ToggleExpandRequestedEvent, value);
    }

    public static readonly RoutedEvent CardSelectedEvent = EventManager.RegisterRoutedEvent(
        nameof(CardSelected),
        RoutingStrategy.Bubble,
        typeof(RoutedEventHandler),
        typeof(MindmapTaskCard));

    public event RoutedEventHandler CardSelected
    {
        add => AddHandler(CardSelectedEvent, value);
        remove => RemoveHandler(CardSelectedEvent, value);
    }

    public MindmapTaskCard()
    {
        InitializeComponent();
    }

    private void OnCardPreviewMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left)
        {
            return;
        }

        // If clicking on expand/collapse button, let the button handle it
        if (e.OriginalSource is DependencyObject dep)
        {
            var btn = FindParent<Button>(dep);
            if (btn != null)
            {
                return;
            }
        }

        if (DataContext is MindmapTaskItem item)
        {
            item.IsSelected = true;
            RaiseEvent(new RoutedEventArgs(CardSelectedEvent, item));
            e.Handled = true;
        }
    }

    private static T? FindParent<T>(DependencyObject child) where T : DependencyObject
    {
        DependencyObject? parent = child;
        while (parent != null)
        {
            if (parent is T typed) return typed;
            parent = System.Windows.Media.VisualTreeHelper.GetParent(parent);
        }
        return null;
    }

    private void OnToggleExpandClicked(object sender, RoutedEventArgs e)
    {
        e.Handled = true;
        if (DataContext is MindmapTaskItem item)
        {
            item.IsExpanded = !item.IsExpanded;
            RaiseEvent(new RoutedEventArgs(ToggleExpandRequestedEvent, item));
        }
    }
}
