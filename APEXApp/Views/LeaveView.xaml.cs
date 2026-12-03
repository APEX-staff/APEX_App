using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using APEXApp.Models;
using APEXApp.ViewModels;

namespace APEXApp.Views;

public partial class LeaveView : UserControl
{
    private LeaveViewModel? _model;

    public LeaveView()
    {
        InitializeComponent();
        DataContextChanged += (_, _) => Watch();
        Loaded += (_, _) => ApplyColumns();
        Watch();
    }

    private void Watch()
    {
        if (_model is not null)
        {
            _model.PropertyChanged -= OnModelChanged;
        }

        _model = DataContext as LeaveViewModel;
        if (_model is not null)
        {
            _model.PropertyChanged += OnModelChanged;
        }

        ApplyColumns();
    }

    private void OnModelChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(LeaveViewModel.ShowUser) or nameof(LeaveViewModel.ShowApprover) or null)
        {
            ApplyColumns();
        }
    }

    private void ApplyColumns()
    {
        if (_model is null)
        {
            return;
        }

        UserColumn.Visibility = _model.ShowUser ? Visibility.Visible : Visibility.Collapsed;
        ApproverColumn.Visibility = _model.ShowApprover ? Visibility.Visible : Visibility.Collapsed;
    }

    private void ClockLostFocus(object sender, RoutedEventArgs e)
    {
        if (sender is TextBox box && box.DataContext is APEX_M_LeaveSpan span)
        {
            span.FinishClock();
        }
    }
}
