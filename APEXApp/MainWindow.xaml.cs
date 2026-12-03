using System.Drawing;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using APEXApp.Functions;
using APEXApp.Models;
using WinForms = System.Windows.Forms;
using MediaColor = System.Windows.Media.Color;

namespace APEXApp;

public partial class MainWindow : Window
{
    private WinForms.NotifyIcon? _tray;
    private DispatcherTimer? _holidayTimer;
    private readonly Random _holidayRng = new();

    public void SetHolidayFx(string theme)
    {
        if (HolidayLayer is null)
        {
            return;
        }

        HolidayLayer.Children.Clear();
        _holidayTimer?.Stop();
        if (!F_Holiday.IsSnow(theme) && !F_Holiday.IsPetal(theme) && !F_Holiday.IsSpark(theme) && !F_Holiday.IsEmber(theme))
        {
            return;
        }

        var fill = F_Holiday.IsSnow(theme)
            ? new SolidColorBrush(MediaColor.FromArgb(180, 255, 255, 255))
            : F_Holiday.IsSpark(theme)
                ? new SolidColorBrush(MediaColor.FromArgb(200, 250, 204, 21))
                : F_Holiday.IsEmber(theme)
                    ? new SolidColorBrush(MediaColor.FromArgb(180, 249, 115, 22))
                    : new SolidColorBrush(MediaColor.FromArgb(160, 220, 38, 38));
        for (var i = 0; i < 28; i++)
        {
            var size = 4 + _holidayRng.Next(6);
            HolidayLayer.Children.Add(new Ellipse
            {
                Width = size,
                Height = size,
                Fill = fill,
                Tag = 1 + _holidayRng.NextDouble() * 2
            });
        }

        _holidayTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(40) };
        _holidayTimer.Tick += (_, _) =>
        {
            var w = Math.Max(HolidayLayer.ActualWidth, 1);
            var h = Math.Max(HolidayLayer.ActualHeight, 1);
            foreach (var child in HolidayLayer.Children.OfType<Ellipse>())
            {
                var y = Canvas.GetTop(child);
                if (double.IsNaN(y) || y > h)
                {
                    Canvas.SetLeft(child, _holidayRng.NextDouble() * w);
                    Canvas.SetTop(child, -10);
                    continue;
                }

                Canvas.SetTop(child, y + (child.Tag as double? ?? 2));
                Canvas.SetLeft(child, Canvas.GetLeft(child) + Math.Sin(y / 30) * 0.6);
            }
        };
        _holidayTimer.Start();
    }
    private APEX_M_NotifyItem? _balloonItem;

    public MainWindow()
    {
        InitializeComponent();
        InitTray();
        Loaded += (_, _) =>
        {
            if (DataContext is APEXViewModel vm)
            {
                vm.APEX_M.RefreshBar();
            }
        };
        Closed += (_, _) =>
        {
            _tray?.Dispose();
            if (DataContext is APEXViewModel vm && vm.APEX_M.CurrentUser is not null)
            {
                APEXApp.Supabase.Functions.F_Supabase.StopClock();
                APEXApp.Supabase.Functions.F_Live.Leave();
            }
        };
    }

    public void Balloon(APEX_M_NotifyItem item)
    {
        if (_tray is null)
        {
            return;
        }

        _balloonItem = item;
        _tray.BalloonTipTitle = string.IsNullOrWhiteSpace(item.Title) ? "APEXApp" : item.Title;
        _tray.BalloonTipText = string.IsNullOrWhiteSpace(item.Body) ? "You have a new notification" : item.Body;
        _tray.BalloonTipIcon = WinForms.ToolTipIcon.Info;
        _tray.ShowBalloonTip(4000);
    }

    private void InitTray()
    {
        var path = System.IO.Path.Combine(AppContext.BaseDirectory, "Logo", "png", "favicon.ico");
        _tray = new WinForms.NotifyIcon
        {
            Visible = true,
            Text = "APEXApp",
            Icon = File.Exists(path) ? new Icon(path) : SystemIcons.Application
        };
        _tray.DoubleClick += (_, _) => Dispatcher.BeginInvoke(BringToFront);
        _tray.BalloonTipClicked += (_, _) => Dispatcher.BeginInvoke(OpenBalloon);
    }

    private void BringToFront()
    {
        Show();
        if (WindowState == WindowState.Minimized)
        {
            WindowState = WindowState.Normal;
        }

        Activate();
        Topmost = true;
        Topmost = false;
    }

    private void OpenBalloon()
    {
        BringToFront();
        var item = _balloonItem;
        _balloonItem = null;
        if (item is null || DataContext is not APEXViewModel vm)
        {
            return;
        }

        _ = vm.APEX_VM.NotifyViewModel.OpenCommand.ExecuteAsync(item);
    }

    private void OnSnackbarGotFocus(object sender, RoutedEventArgs e) =>
        SetToastFocus(sender, true);

    private void OnSnackbarLostFocus(object sender, RoutedEventArgs e) =>
        SetToastFocus(sender, false);

    private void OnSnackbarMouseEnter(object sender, System.Windows.Input.MouseEventArgs e) =>
        SetToastFocus(sender, true);

    private void OnSnackbarMouseLeave(object sender, System.Windows.Input.MouseEventArgs e) =>
        SetToastFocus(sender, false);

    private static void SetToastFocus(object sender, bool value)
    {
        if (sender is FrameworkElement { DataContext: APEX_M_Toast toast })
        {
            toast.IsFocused = value;
        }
    }

    private void OnBannerGotFocus(object sender, RoutedEventArgs e) =>
        SetBannerFocus(sender, true);

    private void OnBannerLostFocus(object sender, RoutedEventArgs e) =>
        SetBannerFocus(sender, false);

    private void OnBannerMouseEnter(object sender, System.Windows.Input.MouseEventArgs e) =>
        SetBannerFocus(sender, true);

    private void OnBannerMouseLeave(object sender, System.Windows.Input.MouseEventArgs e) =>
        SetBannerFocus(sender, false);

    private static void SetBannerFocus(object sender, bool value)
    {
        if (sender is FrameworkElement { DataContext: APEX_M_NotifyItem item })
        {
            item.IsFocused = value;
        }
    }
}
