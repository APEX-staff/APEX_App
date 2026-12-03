using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using APEXApp.Models;
using APEXApp.ViewModels;
using Microsoft.Web.WebView2.Core;

namespace APEXApp.Views;

public partial class MessageView : UserControl
{
    private MessageViewModel? _vm;
    private double _infoKeep = 260;

    public MessageView()
    {
        InitializeComponent();
        Loaded += OnLoaded;
        DataContextChanged += OnDataContextChanged;
        Hook(DataContext as MessageViewModel);
    }

    private void OnDataContextChanged(object sender, DependencyPropertyChangedEventArgs e) =>
        Hook(e.NewValue as MessageViewModel);

    private void Hook(MessageViewModel? vm)
    {
        if (_vm is not null)
        {
            _vm.PropertyChanged -= OnVmChanged;
            _vm.Model.PropertyChanged -= OnModelChanged;
        }

        _vm = vm;
        if (_vm is null)
        {
            return;
        }

        _vm.PropertyChanged += OnVmChanged;
        _vm.Model.PropertyChanged += OnModelChanged;
        ApplyInfoColumn();
    }

    private void OnVmChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(MessageViewModel.Model))
        {
            Hook(_vm);
        }
    }

    private void OnModelChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(APEX_M_Message.IsInfoOpen) or null)
        {
            ApplyInfoColumn();
        }
    }

    private void ApplyInfoColumn()
    {
        if (InfoCol is null)
        {
            return;
        }

        var open = _vm?.Model.IsInfoOpen == true;
        if (open)
        {
            InfoCol.MinWidth = 200;
            InfoCol.MaxWidth = 400;
            var width = InfoCol.Width;
            if (width.GridUnitType != GridUnitType.Pixel || width.Value < 200 || width.Value > 400)
            {
                InfoCol.Width = new GridLength(_infoKeep);
            }
        }
        else
        {
            if (InfoCol.Width.GridUnitType == GridUnitType.Pixel && InfoCol.Width.Value >= 200)
            {
                _infoKeep = Math.Clamp(InfoCol.Width.Value, 200, 400);
            }

            InfoCol.MinWidth = 0;
            InfoCol.Width = new GridLength(0);
        }
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        Loaded -= OnLoaded;
        ApplyInfoColumn();
        try
        {
            await CallWeb.EnsureCoreWebView2Async();
            CallWeb.CoreWebView2.PermissionRequested += (_, args) =>
            {
                args.Handled = true;
                args.State = CoreWebView2PermissionState.Allow;
            };
        }
        catch
        {
        }
    }
}
