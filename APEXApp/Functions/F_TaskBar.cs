using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace APEXApp.Functions;

public static class F_TaskBar
{
    public static ImageSource? UpdateTaskbarBadge(int work, int notify)
    {
        // Tạm bỏ qua task, chỉ show notify thôi. Nếu không có (notify <= 0) thì khỏi show (return null).
        if (notify <= 0)
        {
            return null;
        }

        double size = 16;
        var grid = new Grid
        {
            Width = size,
            Height = size
        };

        // Vẽ nền tròn đỏ giống app cũ
        var brush = new SolidColorBrush(Color.FromRgb(237, 28, 36));
        brush.Freeze();
        grid.Children.Add(new System.Windows.Shapes.Ellipse
        {
            Fill = brush,
            Stroke = brush,
            Width = size,
            Height = size
        });

        var text = notify > 99 ? "+99" : notify.ToString();
        grid.Children.Add(new TextBlock
        {
            Text = text,
            FontSize = text.Length > 2 ? 7.5 : 10,
            FontWeight = FontWeights.Bold,
            Foreground = Brushes.White,
            TextAlignment = TextAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center
        });

        grid.Measure(new Size(size, size));
        grid.Arrange(new Rect(new Size(size, size)));

        var bmp = new RenderTargetBitmap((int)size, (int)size, 96, 96, PixelFormats.Pbgra32);
        bmp.Render(grid);
        bmp.Freeze();
        return bmp;
    }

    public static ImageSource? Badge(int count) => UpdateTaskbarBadge(0, count);

    public static ImageSource? Overlay(int work, int notify) => UpdateTaskbarBadge(work, notify);

    public static void Describe(int work, int notify)
    {
        var info = Application.Current?.MainWindow?.TaskbarItemInfo;
        if (info is null)
        {
            return;
        }

        info.Description = "Tasks: " + work + " · Notify: " + notify;
    }

    public static void Alert(APEXApp.Models.APEX_M_NotifyItem item)
    {
        Alert(item.Title, item.Body, item);
    }

    public static void Alert(string? title, string? body, APEXApp.Models.APEX_M_NotifyItem? item = null)
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.BeginInvoke(() => Alert(title, body, item));
            return;
        }

        var window = Application.Current?.MainWindow;
        if (window is null)
        {
            return;
        }

        var quiet = window.IsActive && window.WindowState != WindowState.Minimized;
        if (!quiet)
        {
            Flash(window);
        }

        if (window.TaskbarItemInfo is not null)
        {
            window.TaskbarItemInfo.Description = string.IsNullOrWhiteSpace(title)
                ? "New notification"
                : title + (string.IsNullOrWhiteSpace(body) ? "" : " — " + body);
        }

        if (!quiet)
        {
            if (window is MainWindow mw)
            {
                var notifyItem = item ?? new APEXApp.Models.APEX_M_NotifyItem
                {
                    Title = title ?? string.Empty,
                    Body = body ?? string.Empty
                };
                mw.Balloon(notifyItem);
            }
        }
    }

    public static void Flash(Window window)
    {
        var handle = new System.Windows.Interop.WindowInteropHelper(window).Handle;
        if (handle == IntPtr.Zero)
        {
            return;
        }

        var info = new FlashInfo
        {
            Size = (uint)Marshal.SizeOf<FlashInfo>(),
            Handle = handle,
            Flags = 3 | 12,
            Count = 5,
            Timeout = 0
        };
        _ = FlashWindowEx(ref info);
    }

    [DllImport("user32.dll")]
    private static extern bool FlashWindowEx(ref FlashInfo info);

    [StructLayout(LayoutKind.Sequential)]
    private struct FlashInfo
    {
        public uint Size;
        public IntPtr Handle;
        public uint Flags;
        public uint Count;
        public uint Timeout;
    }
}
