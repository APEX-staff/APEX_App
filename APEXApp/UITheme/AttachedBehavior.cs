using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Data;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Media.Media3D;
using System.Windows.Threading;
using APEXApp.Models;
using APEXApp.ViewModels;
using CommunityToolkit.Mvvm.Input;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace APEXApp.UITheme;

public static class AttachedBehavior
{
    #region Command

    public static readonly DependencyProperty CommandSpinnerProperty =
        DependencyProperty.RegisterAttached(
            "CommandSpinner",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnCommandSpinnerChanged));

    public static void SetCommandSpinner(DependencyObject element, bool value) =>
        element.SetValue(CommandSpinnerProperty, value);

    public static bool GetCommandSpinner(DependencyObject element) =>
        (bool)element.GetValue(CommandSpinnerProperty);

    private static readonly DependencyProperty SpinnerCommandProperty =
        DependencyProperty.RegisterAttached("SpinnerCommand", typeof(object), typeof(AttachedBehavior));

    private static void OnCommandSpinnerChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not ButtonBase button)
        {
            return;
        }

        if (e.NewValue is true)
        {
            button.Loaded += OnSpinnerLoaded;
            if (button.IsLoaded)
            {
                WatchSpinner(button);
            }
        }
    }

    private static void OnSpinnerLoaded(object sender, RoutedEventArgs e)
    {
        if (sender is ButtonBase button)
        {
            WatchSpinner(button);
        }
    }

    private static void WatchSpinner(ButtonBase button)
    {
        DependencyPropertyDescriptor.FromProperty(ButtonBase.CommandProperty, typeof(ButtonBase))
            .RemoveValueChanged(button, OnSpinnerCommandChanged);
        DependencyPropertyDescriptor.FromProperty(ButtonBase.CommandProperty, typeof(ButtonBase))
            .AddValueChanged(button, OnSpinnerCommandChanged);
        BindSpinner(button, button.Command);
    }

    private static void OnSpinnerCommandChanged(object? sender, EventArgs e)
    {
        if (sender is ButtonBase button)
        {
            BindSpinner(button, button.Command);
        }
    }

    private static void BindSpinner(ButtonBase button, ICommand? command)
    {
        if (button.GetValue(SpinnerCommandProperty) is SpinnerLink previous)
        {
            previous.Detach();
        }

        if (BindingOperations.GetBindingExpression(button, ThemeProperties.IsSpinnerProperty) is not null)
        {
            button.ClearValue(SpinnerCommandProperty);
            return;
        }

        if (command is not INotifyPropertyChanged notify)
        {
            button.ClearValue(SpinnerCommandProperty);
            return;
        }

        var link = new SpinnerLink(button, notify);
        button.SetValue(SpinnerCommandProperty, link);
        link.Attach();
    }

    private sealed class SpinnerLink
    {
        private readonly ButtonBase _button;
        private readonly INotifyPropertyChanged _source;
        private bool _armed;

        public SpinnerLink(ButtonBase button, INotifyPropertyChanged source)
        {
            _button = button;
            _source = source;
        }

        public void Attach()
        {
            _source.PropertyChanged += OnChanged;
            _button.Click += OnClick;
        }

        public void Detach()
        {
            _source.PropertyChanged -= OnChanged;
            _button.Click -= OnClick;
        }

        private void OnClick(object sender, RoutedEventArgs e) => _armed = true;

        private void OnChanged(object? sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName is null or "IsRunning")
            {
                Apply();
            }
        }

        private void Apply()
        {
            var running = _source.GetType().GetProperty("IsRunning")?.GetValue(_source) is true;
            if (!running)
            {
                _armed = false;
            }

            _button.SetValue(ThemeProperties.IsSpinnerProperty, running && _armed);
        }
    }

    public static readonly DependencyProperty CloseParentToggleProperty =
        DependencyProperty.RegisterAttached(
            "CloseParentToggle",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnCloseParentToggleChanged));

    public static void SetCloseParentToggle(DependencyObject element, bool value) =>
        element.SetValue(CloseParentToggleProperty, value);

    public static bool GetCloseParentToggle(DependencyObject element) =>
        (bool)element.GetValue(CloseParentToggleProperty);

    private static void OnCloseParentToggleChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not ButtonBase button)
        {
            return;
        }

        button.Click -= OnCloseParentToggleClick;
        if (e.NewValue is true)
        {
            button.Click += OnCloseParentToggleClick;
        }
    }

    private static void OnCloseParentToggleClick(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement start && start.TemplatedParent is ToggleButton owner)
        {
            owner.IsChecked = false;
            return;
        }

        if (sender is not DependencyObject origin)
        {
            return;
        }

        for (DependencyObject? current = origin; current is not null; current = LogicalTreeHelper.GetParent(current) ?? (current is Visual ? VisualTreeHelper.GetParent(current) : null))
        {
            if (current is Popup popup)
            {
                popup.IsOpen = false;
                if (popup.PlacementTarget is ToggleButton target)
                {
                    target.IsChecked = false;
                }

                if (popup.TemplatedParent is ToggleButton templated)
                {
                    templated.IsChecked = false;
                }

                return;
            }
        }
    }

    #endregion

    #region Popup

    public static readonly DependencyProperty DismissOnClickAwayProperty =
        DependencyProperty.RegisterAttached(
            "DismissOnClickAway",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnDismissOnClickAwayChanged));

    public static void SetDismissOnClickAway(Popup element, bool value) =>
        element.SetValue(DismissOnClickAwayProperty, value);

    public static bool GetDismissOnClickAway(Popup element) =>
        (bool)element.GetValue(DismissOnClickAwayProperty);

    private static void OnDismissOnClickAwayChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not Popup popup)
        {
            return;
        }

        popup.Opened -= OnDismissPopupOpened;
        popup.Closed -= OnDismissPopupClosed;
        if (e.NewValue is true)
        {
            popup.Opened += OnDismissPopupOpened;
            popup.Closed += OnDismissPopupClosed;
        }
    }

    private static readonly List<Popup> DismissPopups = [];

    private static void OnDismissPopupOpened(object? sender, EventArgs e)
    {
        if (sender is not Popup popup || GetHostWindow(popup) is not { } window)
        {
            return;
        }

        if (!DismissPopups.Contains(popup))
        {
            DismissPopups.Add(popup);
        }

        window.PreviewMouseDown -= OnDismissWindowPreviewMouseDown;
        window.Deactivated -= OnDismissWindowDeactivated;
        window.PreviewMouseDown += OnDismissWindowPreviewMouseDown;
        window.Deactivated += OnDismissWindowDeactivated;
    }

    private static void OnDismissPopupClosed(object? sender, EventArgs e)
    {
        if (sender is not Popup popup)
        {
            return;
        }

        DismissPopups.Remove(popup);
        if (GetHostWindow(popup) is not { } window)
        {
            return;
        }

        if (DismissPopups.Exists(open => GetHostWindow(open) == window && open.IsOpen))
        {
            return;
        }

        window.PreviewMouseDown -= OnDismissWindowPreviewMouseDown;
        window.Deactivated -= OnDismissWindowDeactivated;
    }

    private static void OnDismissWindowDeactivated(object? sender, EventArgs e)
    {
        if (sender is not Window window)
        {
            return;
        }

        foreach (var popup in DismissPopups.Where(item => item.IsOpen && GetHostWindow(item) == window).ToArray())
        {
            ClosePopup(popup);
        }
    }

    private static void OnDismissWindowPreviewMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (sender is not Window window || e.OriginalSource is not DependencyObject source)
        {
            return;
        }

        foreach (var popup in DismissPopups.Where(item => item.IsOpen && GetHostWindow(item) == window).ToArray())
        {
            if (IsClickInsidePopup(popup, source))
            {
                continue;
            }

            ClosePopup(popup);
        }
    }

    private static Window? GetHostWindow(Popup popup) =>
        Window.GetWindow(popup.PlacementTarget) ?? Window.GetWindow(popup);

    private static bool IsClickInsidePopup(Popup popup, DependencyObject source)
    {
        if (popup.Child is not null && IsDescendant(popup.Child, source))
        {
            return true;
        }

        if (popup.PlacementTarget is DependencyObject target && IsDescendant(target, source))
        {
            return true;
        }

        for (DependencyObject? current = source; current is not null; current = GetParent(current))
        {
            if (current is Popup other && other != popup && other.IsOpen && popup.Child is not null)
            {
                if (other.PlacementTarget is DependencyObject placed && IsDescendant(popup.Child, placed))
                {
                    return true;
                }

                var combo = FindAncestor<ComboBox>(other.PlacementTarget);
                if (combo is not null && IsDescendant(popup.Child, combo))
                {
                    return true;
                }
            }

            if (current is ComboBoxItem)
            {
                return true;
            }
        }

        return false;
    }

    private static void ClosePopup(Popup popup)
    {
        popup.IsOpen = false;
        if (popup.PlacementTarget is ToggleButton button)
        {
            button.IsChecked = false;
        }
    }

    private static bool IsDescendant(DependencyObject root, DependencyObject? node)
    {
        for (DependencyObject? current = node; current is not null; current = GetParent(current))
        {
            if (current == root)
            {
                return true;
            }
        }

        return false;
    }

    private static T? FindAncestor<T>(DependencyObject? node)
        where T : DependencyObject
    {
        for (DependencyObject? current = node; current is not null; current = GetParent(current))
        {
            if (current is T match)
            {
                return match;
            }
        }

        return default;
    }

    private static DependencyObject? GetParent(DependencyObject node) =>
        LogicalTreeHelper.GetParent(node) ?? (node is Visual or Visual3D ? VisualTreeHelper.GetParent(node) : null);

    #endregion

    #region Function

    public static readonly DependencyProperty KeepComboOpenProperty =
        DependencyProperty.RegisterAttached(
            "KeepComboOpen",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnKeepComboOpenChanged));

    public static void SetKeepComboOpen(DependencyObject element, bool value) =>
        element.SetValue(KeepComboOpenProperty, value);

    public static bool GetKeepComboOpen(DependencyObject element) =>
        (bool)element.GetValue(KeepComboOpenProperty);

    private static void OnKeepComboOpenChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not System.Windows.Controls.CheckBox box)
        {
            return;
        }

        box.PreviewMouseLeftButtonDown -= OnKeepComboOpenDown;
        if (e.NewValue is true)
        {
            box.PreviewMouseLeftButtonDown += OnKeepComboOpenDown;
        }
    }

    private static void OnKeepComboOpenDown(object sender, System.Windows.Input.MouseButtonEventArgs e)
    {
        if (sender is not System.Windows.Controls.CheckBox box)
        {
            return;
        }

        e.Handled = true;
        box.IsChecked = box.IsChecked != true;
    }

    #endregion

    #region FileDrop

    public static readonly DependencyProperty FileDropCommandProperty =
        DependencyProperty.RegisterAttached(
            "FileDropCommand",
            typeof(ICommand),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnFileDropCommandChanged));

    public static void SetFileDropCommand(DependencyObject element, ICommand? value) =>
        element.SetValue(FileDropCommandProperty, value);

    public static ICommand? GetFileDropCommand(DependencyObject element) =>
        (ICommand?)element.GetValue(FileDropCommandProperty);

    private static void OnFileDropCommandChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not UIElement element)
        {
            return;
        }

        element.AllowDrop = e.NewValue is ICommand;
        element.Drop -= OnFileDrop;
        element.DragOver -= OnFileDragOver;
        if (e.NewValue is ICommand)
        {
            element.Drop += OnFileDrop;
            element.DragOver += OnFileDragOver;
        }
    }

    private static void OnFileDragOver(object sender, DragEventArgs e)
    {
        if (e.Data.GetDataPresent(DataFormats.FileDrop))
        {
            e.Effects = DragDropEffects.Copy;
            e.Handled = true;
        }
    }

    private static void OnFileDrop(object sender, DragEventArgs e)
    {
        if (sender is not DependencyObject node)
        {
            return;
        }

        var command = GetFileDropCommand(node);
        if (command is null || !e.Data.GetDataPresent(DataFormats.FileDrop))
        {
            return;
        }

        var files = e.Data.GetData(DataFormats.FileDrop) as string[] ?? [];
        if (command.CanExecute(files))
        {
            command.Execute(files);
        }
    }

    public static readonly DependencyProperty ItemFileDropCommandProperty =
        DependencyProperty.RegisterAttached(
            "ItemFileDropCommand",
            typeof(ICommand),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnItemFileDropCommandChanged));

    public static void SetItemFileDropCommand(DependencyObject element, ICommand? value) =>
        element.SetValue(ItemFileDropCommandProperty, value);

    public static ICommand? GetItemFileDropCommand(DependencyObject element) =>
        (ICommand?)element.GetValue(ItemFileDropCommandProperty);

    private static void OnItemFileDropCommandChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not UIElement element)
        {
            return;
        }

        element.AllowDrop = e.NewValue is ICommand;
        element.Drop -= OnItemFileDrop;
        element.DragOver -= OnFileDragOver;
        if (e.NewValue is ICommand)
        {
            element.Drop += OnItemFileDrop;
            element.DragOver += OnFileDragOver;
        }
    }

    private static void OnItemFileDrop(object sender, DragEventArgs e)
    {
        if (sender is not FrameworkElement node)
        {
            return;
        }

        var command = GetItemFileDropCommand(node);
        if (command is null || !e.Data.GetDataPresent(DataFormats.FileDrop))
        {
            return;
        }

        var files = e.Data.GetData(DataFormats.FileDrop) as string[] ?? [];
        var drop = new APEX_M_FileDrop(files, node.DataContext);
        if (command.CanExecute(drop))
        {
            command.Execute(drop);
        }
    }

    #endregion

    #region PreviewCommand

    public static readonly DependencyProperty PreviewCommandProperty =
        DependencyProperty.RegisterAttached(
            "PreviewCommand",
            typeof(ICommand),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnPreviewCommandChanged));

    public static void SetPreviewCommand(DependencyObject element, ICommand? value) =>
        element.SetValue(PreviewCommandProperty, value);

    public static ICommand? GetPreviewCommand(DependencyObject element) =>
        (ICommand?)element.GetValue(PreviewCommandProperty);

    public static readonly DependencyProperty PreviewCommandParameterProperty =
        DependencyProperty.RegisterAttached(
            "PreviewCommandParameter",
            typeof(object),
            typeof(AttachedBehavior),
            new PropertyMetadata(null));

    public static void SetPreviewCommandParameter(DependencyObject element, object? value) =>
        element.SetValue(PreviewCommandParameterProperty, value);

    public static object? GetPreviewCommandParameter(DependencyObject element) =>
        element.GetValue(PreviewCommandParameterProperty);

    private static void OnPreviewCommandChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not UIElement element)
        {
            return;
        }

        element.PreviewMouseLeftButtonDown -= OnPreviewCommandDown;
        if (e.NewValue is ICommand)
        {
            element.PreviewMouseLeftButtonDown += OnPreviewCommandDown;
        }
    }

    private static void OnPreviewCommandDown(object sender, MouseButtonEventArgs e)
    {
        if (sender is not DependencyObject node)
        {
            return;
        }

        var command = GetPreviewCommand(node);
        var parameter = GetPreviewCommandParameter(node);
        if (command is null)
        {
            return;
        }

        if (command is IAsyncRelayCommand asyncCommand)
        {
            if (!asyncCommand.CanExecute(parameter))
            {
                return;
            }

            _ = asyncCommand.ExecuteAsync(parameter);
            e.Handled = true;
            return;
        }

        if (!command.CanExecute(parameter))
        {
            return;
        }

        command.Execute(parameter);
        e.Handled = true;
    }

    #endregion

    #region FocusCaretEnd

    public static readonly DependencyProperty FocusCaretEndProperty =
        DependencyProperty.RegisterAttached(
            "FocusCaretEnd",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnFocusCaretEndChanged));

    public static void SetFocusCaretEnd(DependencyObject element, bool value) =>
        element.SetValue(FocusCaretEndProperty, value);

    public static bool GetFocusCaretEnd(DependencyObject element) =>
        (bool)element.GetValue(FocusCaretEndProperty);

    private static void OnFocusCaretEndChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not TextBox box)
        {
            return;
        }

        box.IsVisibleChanged -= OnFocusCaretEndVisible;
        if (e.NewValue is true)
        {
            box.IsVisibleChanged += OnFocusCaretEndVisible;
            FocusCaret(box);
        }
    }

    private static void OnFocusCaretEndVisible(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (sender is TextBox box)
        {
            FocusCaret(box);
        }
    }

    private static void FocusCaret(TextBox box)
    {
        if (box.Visibility != Visibility.Visible)
        {
            return;
        }

        box.Dispatcher.BeginInvoke(() =>
        {
            box.Focus();
            Keyboard.Focus(box);
            box.CaretIndex = box.Text?.Length ?? 0;
        }, DispatcherPriority.Input);
    }

    #endregion

    #region LostFocusCommand

    public static readonly DependencyProperty LostFocusCommandProperty =
        DependencyProperty.RegisterAttached(
            "LostFocusCommand",
            typeof(ICommand),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnLostFocusCommandChanged));

    public static void SetLostFocusCommand(DependencyObject element, ICommand? value) =>
        element.SetValue(LostFocusCommandProperty, value);

    public static ICommand? GetLostFocusCommand(DependencyObject element) =>
        (ICommand?)element.GetValue(LostFocusCommandProperty);

    public static readonly DependencyProperty LostFocusCommandParameterProperty =
        DependencyProperty.RegisterAttached(
            "LostFocusCommandParameter",
            typeof(object),
            typeof(AttachedBehavior),
            new PropertyMetadata(null));

    public static void SetLostFocusCommandParameter(DependencyObject element, object? value) =>
        element.SetValue(LostFocusCommandParameterProperty, value);

    public static object? GetLostFocusCommandParameter(DependencyObject element) =>
        element.GetValue(LostFocusCommandParameterProperty);

    private static void OnLostFocusCommandChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not UIElement element)
        {
            return;
        }

        element.LostFocus -= OnLostFocusCommand;
        if (e.NewValue is ICommand)
        {
            element.LostFocus += OnLostFocusCommand;
        }
    }

    private static void OnLostFocusCommand(object sender, RoutedEventArgs e)
    {
        if (sender is not DependencyObject node)
        {
            return;
        }

        var command = GetLostFocusCommand(node);
        var parameter = GetLostFocusCommandParameter(node);
        if (command is IAsyncRelayCommand asyncCommand)
        {
            if (asyncCommand.CanExecute(parameter))
            {
                _ = asyncCommand.ExecuteAsync(parameter);
            }

            return;
        }

        if (command?.CanExecute(parameter) == true)
        {
            command.Execute(parameter);
        }
    }

    #endregion

    #region TagText

    public static readonly DependencyProperty TagTextProperty =
        DependencyProperty.RegisterAttached(
            "TagText",
            typeof(string),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnTagTextChanged));

    public static void SetTagText(DependencyObject element, string? value) =>
        element.SetValue(TagTextProperty, value);

    public static string? GetTagText(DependencyObject element) =>
        (string?)element.GetValue(TagTextProperty);

    private static void OnTagTextChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not TextBlock block)
        {
            return;
        }

        block.Inlines.Clear();
        var text = e.NewValue as string ?? "";
        if (text.Length == 0)
        {
            return;
        }

        var brush = TryFindBrush(block, "MsgTag") ?? Brushes.DodgerBlue;
        var start = 0;
        foreach (Match match in Regex.Matches(text, @"@[\p{L}\p{N}._\-]+"))
        {
            if (match.Index > start)
            {
                block.Inlines.Add(new Run(text[start..match.Index]));
            }

            var tag = new Run(match.Value) { Foreground = brush, Cursor = Cursors.Hand };
            tag.MouseLeftButtonDown += (_, args) =>
            {
                args.Handled = true;
                var vm = FindDataContext<MessageViewModel>(block);
                vm?.JumpToTag(match.Value.TrimStart('@'));
            };
            block.Inlines.Add(tag);
            start = match.Index + match.Length;
        }

        if (start < text.Length)
        {
            block.Inlines.Add(new Run(text[start..]));
        }
    }

    private static Brush? TryFindBrush(FrameworkElement element, string key) =>
        element.TryFindResource(key) as Brush;

    private static T? FindDataContext<T>(DependencyObject node)
        where T : class
    {
        while (node is not null)
        {
            if (node is FrameworkElement { DataContext: T value })
            {
                return value;
            }

            node = VisualTreeHelper.GetParent(node);
        }

        return null;
    }

    #endregion

    #region BringItemIntoView

    public static readonly DependencyProperty BringItemIntoViewProperty =
        DependencyProperty.RegisterAttached(
            "BringItemIntoView",
            typeof(object),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnBringItemIntoViewChanged));

    public static void SetBringItemIntoView(DependencyObject element, object? value) =>
        element.SetValue(BringItemIntoViewProperty, value);

    public static object? GetBringItemIntoView(DependencyObject element) =>
        element.GetValue(BringItemIntoViewProperty);

    private static void OnBringItemIntoViewChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (e.NewValue is null || d is not ItemsControl items)
        {
            return;
        }

        items.Dispatcher.BeginInvoke(() =>
        {
            items.UpdateLayout();
            if (items.ItemContainerGenerator.ContainerFromItem(e.NewValue) is FrameworkElement element)
            {
                element.BringIntoView();
            }
        }, DispatcherPriority.Loaded);
    }

    #endregion

    #region StickChat

    public static readonly DependencyProperty StickChatProperty =
        DependencyProperty.RegisterAttached(
            "StickChat",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnStickChatChanged));

    public static void SetStickChat(DependencyObject element, bool value) =>
        element.SetValue(StickChatProperty, value);

    public static bool GetStickChat(DependencyObject element) =>
        (bool)element.GetValue(StickChatProperty);

    public static readonly DependencyProperty IsAwayFromEndProperty =
        DependencyProperty.RegisterAttached(
            "IsAwayFromEnd",
            typeof(bool),
            typeof(AttachedBehavior),
            new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.BindsTwoWayByDefault));

    public static void SetIsAwayFromEnd(DependencyObject element, bool value) =>
        element.SetValue(IsAwayFromEndProperty, value);

    public static bool GetIsAwayFromEnd(DependencyObject element) =>
        (bool)element.GetValue(IsAwayFromEndProperty);

    public static readonly DependencyProperty JumpToEndProperty =
        DependencyProperty.RegisterAttached(
            "JumpToEnd",
            typeof(DependencyObject),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnJumpToEndChanged));

    public static void SetJumpToEnd(DependencyObject element, DependencyObject? value) =>
        element.SetValue(JumpToEndProperty, value);

    public static DependencyObject? GetJumpToEnd(DependencyObject element) =>
        (DependencyObject?)element.GetValue(JumpToEndProperty);

    private static readonly DependencyProperty KeepChatDownProperty =
        DependencyProperty.RegisterAttached(
            "KeepChatDown",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(true));

    private static void OnStickChatChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is ScrollViewer viewer)
        {
            viewer.ScrollChanged -= OnStickChatScroll;
            viewer.Loaded -= OnStickChatLoaded;
            if (e.NewValue is true)
            {
                viewer.ScrollChanged += OnStickChatScroll;
                viewer.Loaded += OnStickChatLoaded;
                if (viewer.IsLoaded)
                {
                    HookChatItems(viewer);
                }
            }

            return;
        }

        if (d is not ListBox list)
        {
            return;
        }

        list.Loaded -= OnStickChatListLoaded;
        if (e.NewValue is true)
        {
            list.Loaded += OnStickChatListLoaded;
            if (list.IsLoaded)
            {
                OnStickChatListLoaded(list, new RoutedEventArgs());
            }
        }
    }

    private static void OnStickChatListLoaded(object sender, RoutedEventArgs e)
    {
        if (sender is not ListBox list)
        {
            return;
        }

        var viewer = FindChild<ScrollViewer>(list);
        if (viewer is not null && !GetStickChat(viewer))
        {
            SetStickChat(viewer, true);
        }
    }

    private static void OnStickChatLoaded(object sender, RoutedEventArgs e)
    {
        if (sender is ScrollViewer viewer)
        {
            HookChatItems(viewer);
            viewer.ScrollToEnd();
        }
    }

    private static void HookChatItems(ScrollViewer viewer)
    {
        var items = FindChild<ItemsControl>(viewer);
        if (items is null)
        {
            return;
        }

        items.DataContextChanged -= OnChatItemsContext;
        items.DataContextChanged += OnChatItemsContext;
        DependencyPropertyDescriptor.FromProperty(ItemsControl.ItemsSourceProperty, typeof(ItemsControl))
            ?.AddValueChanged(items, OnChatItemsSource);
    }

    private static void OnChatItemsContext(object sender, DependencyPropertyChangedEventArgs e) =>
        PinChatEnd(sender);

    private static void OnChatItemsSource(object? sender, EventArgs e) => PinChatEnd(sender);

    private static void PinChatEnd(object? sender)
    {
        if (sender is not DependencyObject node)
        {
            return;
        }

        var viewer = node as ScrollViewer ?? FindAncestor<ScrollViewer>(node);
        if (viewer is null)
        {
            return;
        }

        viewer.SetValue(KeepChatDownProperty, true);
        viewer.Dispatcher.BeginInvoke(() =>
        {
            viewer.ScrollToEnd();
            SetIsAwayFromEnd(viewer, false);
        }, DispatcherPriority.Loaded);
    }

    private static void OnStickChatScroll(object sender, ScrollChangedEventArgs e)
    {
        if (sender is not ScrollViewer viewer)
        {
            return;
        }

        var keep = (bool)viewer.GetValue(KeepChatDownProperty);
        if (e.ExtentHeightChange > 0 && keep)
        {
            viewer.ScrollToEnd();
        }
        else if (e.ExtentHeightChange == 0 && e.VerticalChange != 0)
        {
            keep = viewer.ScrollableHeight - viewer.VerticalOffset < 48;
            viewer.SetValue(KeepChatDownProperty, keep);
        }

        var away = viewer.ScrollableHeight > 8
            && viewer.ScrollableHeight - viewer.VerticalOffset >= 48;
        SetIsAwayFromEnd(viewer, away);
        if (viewer.TemplatedParent is DependencyObject owner)
        {
            SetIsAwayFromEnd(owner, away);
        }
    }

    private static void OnJumpToEndChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not ButtonBase button)
        {
            return;
        }

        button.Click -= OnJumpToEndClick;
        if (e.NewValue is DependencyObject)
        {
            button.Click += OnJumpToEndClick;
        }
    }

    private static void OnJumpToEndClick(object sender, RoutedEventArgs e)
    {
        if (sender is not DependencyObject node)
        {
            return;
        }

        var target = GetJumpToEnd(node);
        var viewer = target as ScrollViewer ?? (target is not null ? FindChild<ScrollViewer>(target) : null);
        if (viewer is null)
        {
            return;
        }

        viewer.SetValue(KeepChatDownProperty, true);
        viewer.ScrollToEnd();
        SetIsAwayFromEnd(viewer, false);
        if (target is not null && !ReferenceEquals(target, viewer))
        {
            SetIsAwayFromEnd(target, false);
        }
    }

    #endregion

    #region MatchDataGridWidth

    public static readonly DependencyProperty MatchDataGridWidthProperty =
        DependencyProperty.RegisterAttached(
            "MatchDataGridWidth",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false, OnMatchDataGridWidthChanged));

    public static void SetMatchDataGridWidth(DependencyObject element, bool value) =>
        element.SetValue(MatchDataGridWidthProperty, value);

    public static bool GetMatchDataGridWidth(DependencyObject element) =>
        (bool)element.GetValue(MatchDataGridWidthProperty);

    private static void OnMatchDataGridWidthChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not FrameworkElement element)
        {
            return;
        }

        element.Loaded -= OnMatchDataGridWidthLoaded;
        if (e.NewValue is true)
        {
            element.Loaded += OnMatchDataGridWidthLoaded;
            if (element.IsLoaded)
            {
                OnMatchDataGridWidthLoaded(element, new RoutedEventArgs());
            }
        }
    }

    private static void OnMatchDataGridWidthLoaded(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement element)
        {
            return;
        }

        var grid = FindParent<DataGrid>(element);
        if (grid is null)
        {
            return;
        }

        void Sync()
        {
            var header = FindChild<System.Windows.Controls.Primitives.DataGridColumnHeadersPresenter>(grid);
            var width = header is { ActualWidth: > 0 } ? header.ActualWidth : grid.ActualWidth;
            if (width > 0)
            {
                element.Width = width;
                element.MinWidth = width;
            }
        }

        grid.SizeChanged -= GridSizeChanged;
        grid.SizeChanged += GridSizeChanged;
        Sync();

        void GridSizeChanged(object? _, SizeChangedEventArgs __) => Sync();
    }

    private static T? FindParent<T>(DependencyObject node)
        where T : DependencyObject
    {
        var current = node;
        while (current is not null)
        {
            if (current is T match)
            {
                return match;
            }

            current = VisualTreeHelper.GetParent(current);
        }

        return null;
    }

    private static T? FindChild<T>(DependencyObject node)
        where T : DependencyObject
    {
        var count = VisualTreeHelper.GetChildrenCount(node);
        for (var i = 0; i < count; i++)
        {
            var child = VisualTreeHelper.GetChild(node, i);
            if (child is T match)
            {
                return match;
            }

            var nested = FindChild<T>(child);
            if (nested is not null)
            {
                return nested;
            }
        }

        return null;
    }

    #endregion

    #region RemoteImage

    public static readonly DependencyProperty RemoteUriProperty =
        DependencyProperty.RegisterAttached(
            "RemoteUri",
            typeof(string),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnRemoteUriChanged));

    public static void SetRemoteUri(DependencyObject element, string? value) =>
        element.SetValue(RemoteUriProperty, value);

    public static string? GetRemoteUri(DependencyObject element) =>
        (string?)element.GetValue(RemoteUriProperty);

    public static readonly DependencyProperty DecodeWidthProperty =
        DependencyProperty.RegisterAttached(
            "DecodeWidth",
            typeof(int),
            typeof(AttachedBehavior),
            new PropertyMetadata(0));

    public static void SetDecodeWidth(DependencyObject element, int value) =>
        element.SetValue(DecodeWidthProperty, value);

    public static int GetDecodeWidth(DependencyObject element) =>
        (int)element.GetValue(DecodeWidthProperty);

    public static readonly DependencyProperty IsRemoteBusyProperty =
        DependencyProperty.RegisterAttached(
            "IsRemoteBusy",
            typeof(bool),
            typeof(AttachedBehavior),
            new PropertyMetadata(false));

    public static void SetIsRemoteBusy(DependencyObject element, bool value) =>
        element.SetValue(IsRemoteBusyProperty, value);

    public static bool GetIsRemoteBusy(DependencyObject element) =>
        (bool)element.GetValue(IsRemoteBusyProperty);

    private static readonly DependencyProperty LoadTokenProperty =
        DependencyProperty.RegisterAttached(
            "LoadToken",
            typeof(int),
            typeof(AttachedBehavior),
            new PropertyMetadata(0));

    private static async void OnRemoteUriChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not System.Windows.Controls.Image image)
        {
            return;
        }

        var token = (int)image.GetValue(LoadTokenProperty) + 1;
        image.SetValue(LoadTokenProperty, token);
        image.Source = null;
        var uri = e.NewValue as string;
        if (string.IsNullOrWhiteSpace(uri))
        {
            SetIsRemoteBusy(image, false);
            return;
        }

        SetIsRemoteBusy(image, true);
        var width = GetDecodeWidth(image);
        var cached = APEXApp.Functions.F_Cache.Peek(uri);
        if (cached is not null)
        {
            ApplyBitmap(image, token, cached, width);
            return;
        }

        var local = await APEXApp.Functions.F_Cache.GetAsync(uri);
        if ((int)image.GetValue(LoadTokenProperty) != token)
        {
            return;
        }

        ApplyBitmap(image, token, local ?? uri, width);
    }

    private static void ApplyBitmap(System.Windows.Controls.Image image, int token, string uri, int width)
    {
        BitmapImage? bitmap;
        try
        {
            bitmap = APEXApp.Functions.F_Image.ToBitmap(uri, width);
        }
        catch
        {
            SetIsRemoteBusy(image, false);
            return;
        }

        if ((int)image.GetValue(LoadTokenProperty) != token)
        {
            return;
        }

        image.Source = bitmap;
        if (bitmap is null)
        {
            SetIsRemoteBusy(image, false);
            return;
        }

        if (bitmap.IsDownloading)
        {
            bitmap.DownloadCompleted += (_, _) => image.Dispatcher.BeginInvoke(() =>
            {
                if ((int)image.GetValue(LoadTokenProperty) == token)
                {
                    SetIsRemoteBusy(image, false);
                }
            });
            bitmap.DownloadFailed += (_, _) => image.Dispatcher.BeginInvoke(() =>
            {
                if ((int)image.GetValue(LoadTokenProperty) == token)
                {
                    SetIsRemoteBusy(image, false);
                }
            });
        }
        else
        {
            SetIsRemoteBusy(image, false);
        }
    }

    public static readonly DependencyProperty MediaUriProperty =
        DependencyProperty.RegisterAttached(
            "MediaUri",
            typeof(string),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnMediaUriChanged));

    public static void SetMediaUri(DependencyObject element, string? value) =>
        element.SetValue(MediaUriProperty, value);

    public static string? GetMediaUri(DependencyObject element) =>
        (string?)element.GetValue(MediaUriProperty);

    private static void OnMediaUriChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not MediaElement media)
        {
            return;
        }

        media.Stop();
        media.Source = null;
        var path = e.NewValue as string;
        if (string.IsNullOrWhiteSpace(path))
        {
            return;
        }

        media.Source = new Uri(path, UriKind.RelativeOrAbsolute);
        media.Play();
    }

    public static readonly DependencyProperty WebUriProperty =
        DependencyProperty.RegisterAttached(
            "WebUri",
            typeof(string),
            typeof(AttachedBehavior),
            new PropertyMetadata(null, OnWebUriChanged));

    public static void SetWebUri(DependencyObject element, string? value) =>
        element.SetValue(WebUriProperty, value);

    public static string? GetWebUri(DependencyObject element) =>
        (string?)element.GetValue(WebUriProperty);

    private static async void OnWebUriChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not WebView2 web)
        {
            return;
        }

        var url = e.NewValue as string;
        try
        {
            await web.EnsureCoreWebView2Async();
            Directory.CreateDirectory(APEXApp.Functions.F_Cache.Root);
            web.CoreWebView2.SetVirtualHostNameToFolderMapping(
                APEXApp.Functions.F_Cache.Host,
                APEXApp.Functions.F_Cache.Root,
                CoreWebView2HostResourceAccessKind.Allow);
            web.CoreWebView2.Navigate(string.IsNullOrWhiteSpace(url) ? "about:blank" : url);
        }
        catch
        {
        }
    }

    #endregion
}
