using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Threading;
using APEXApp.DebugFeatures.TaskMindmap.Models;
using APEXApp.DebugFeatures.TaskMindmap.ViewModels;

namespace APEXApp.DebugFeatures.TaskMindmap.Views;

public partial class TaskMindmapCanvasView : UserControl
{
    private Point _lastMousePosition;
    private bool _isPanning;

    public TaskMindmapCanvasView()
    {
        InitializeComponent();
        DataContextChanged += OnDataContextChanged;
    }

    private void OnDataContextChanged(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (e.OldValue is TaskMindmapViewModel oldVm)
        {
            oldVm.RequestZoomChange -= OnRequestZoomChange;
        }
        if (e.NewValue is TaskMindmapViewModel newVm)
        {
            newVm.RequestZoomChange += OnRequestZoomChange;
        }
    }

    private void OnRequestZoomChange(double newScale)
    {
        ZoomSmooth(newScale);
    }

    private void ZoomSmooth(double newScale, Point? focalPointInViewer = null)
    {
        if (DataContext is not TaskMindmapViewModel vm) return;

        var oldScale = vm.ZoomScale;
        if (Math.Abs(oldScale - newScale) < 0.001) return;

        // Focal point defaults to center of current viewport (tâm khung nhìn)
        var focalX = focalPointInViewer?.X ?? (MapScrollViewer.ViewportWidth / 2.0);
        var focalY = focalPointInViewer?.Y ?? (MapScrollViewer.ViewportHeight / 2.0);

        // Content coordinates before zoom
        var contentX = MapScrollViewer.HorizontalOffset + focalX;
        var contentY = MapScrollViewer.VerticalOffset + focalY;

        var unscaledX = contentX / oldScale;
        var unscaledY = contentY / oldScale;

        vm.ZoomScale = newScale;

        // Adjust scroll offset to keep focal point invariant without screen jumping
        Dispatcher.BeginInvoke(new Action(() =>
        {
            var newContentX = unscaledX * newScale;
            var newContentY = unscaledY * newScale;

            var newScrollX = newContentX - focalX;
            var newScrollY = newContentY - focalY;

            MapScrollViewer.ScrollToHorizontalOffset(Math.Max(0, newScrollX));
            MapScrollViewer.ScrollToVerticalOffset(Math.Max(0, newScrollY));
        }), DispatcherPriority.Loaded);
    }

    private void OnBoardMouseDown(object sender, MouseButtonEventArgs e)
    {
        // Pan on Middle Click or Right Click or Left Click on canvas background
        var isCanvasBackground = e.OriginalSource == MapBoard || e.OriginalSource is Canvas;

        if (e.ChangedButton == MouseButton.Left && isCanvasBackground)
        {
            if (DataContext is TaskMindmapViewModel vm)
            {
                vm.SelectTask(null);
            }
        }

        if (e.ChangedButton == MouseButton.Middle || e.ChangedButton == MouseButton.Right ||
            (e.ChangedButton == MouseButton.Left && isCanvasBackground))
        {
            _isPanning = true;
            _lastMousePosition = e.GetPosition(MapScrollViewer);
            MapBoard.CaptureMouse();
            Cursor = Cursors.SizeAll;
            e.Handled = true;
        }
    }

    private void OnBoardMouseMove(object sender, MouseEventArgs e)
    {
        if (!_isPanning)
        {
            return;
        }

        var currentPosition = e.GetPosition(MapScrollViewer);
        var deltaX = currentPosition.X - _lastMousePosition.X;
        var deltaY = currentPosition.Y - _lastMousePosition.Y;

        MapScrollViewer.ScrollToHorizontalOffset(MapScrollViewer.HorizontalOffset - deltaX);
        MapScrollViewer.ScrollToVerticalOffset(MapScrollViewer.VerticalOffset - deltaY);

        _lastMousePosition = currentPosition;
    }

    private void OnBoardMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (_isPanning)
        {
            _isPanning = false;
            MapBoard.ReleaseMouseCapture();
            Cursor = Cursors.Arrow;
            e.Handled = true;
        }
    }

    private void OnMapMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (Keyboard.Modifiers.HasFlag(ModifierKeys.Control))
        {
            if (DataContext is TaskMindmapViewModel vm)
            {
                var targetScale = e.Delta > 0
                    ? Math.Min(2.5, vm.ZoomScale + 0.15)
                    : Math.Max(0.3, vm.ZoomScale - 0.15);

                var mouseInViewer = e.GetPosition(MapScrollViewer);
                ZoomSmooth(targetScale, mouseInViewer);
                e.Handled = true;
            }
        }
    }

    private void OnCardSelected(object sender, RoutedEventArgs e)
    {
        var item = (e.Source as MindmapTaskItem)
            ?? (e.OriginalSource as FrameworkElement)?.DataContext as MindmapTaskItem
            ?? (sender as FrameworkElement)?.DataContext as MindmapTaskItem;

        if (item != null && DataContext is TaskMindmapViewModel vm)
        {
            vm.SelectTask(item);
            // No screen jumping!
        }
    }

    private void OnCardToggleExpand(object sender, RoutedEventArgs e)
    {
        var item = (e.Source as MindmapTaskItem)
            ?? (e.OriginalSource as FrameworkElement)?.DataContext as MindmapTaskItem
            ?? (sender as FrameworkElement)?.DataContext as MindmapTaskItem;

        if (item != null && DataContext is TaskMindmapViewModel vm)
        {
            vm.OnNodeToggleExpand(item);
        }
    }
}
