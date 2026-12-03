using System.Windows;
using System.Windows.Threading;
using APEXApp.Models;

namespace APEXApp.Functions;

public static class F_Toast
{
    public static void Push(APEX_M? app, string? message)
    {
        if (app is null || string.IsNullOrWhiteSpace(message))
        {
            return;
        }

        var toast = new APEX_M_Toast { Message = message.Trim() };
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher is null || dispatcher.CheckAccess())
        {
            app.Toasts.Add(toast);
            Arm(app, toast);
            return;
        }

        dispatcher.Invoke(() =>
        {
            app.Toasts.Add(toast);
            Arm(app, toast);
        });
    }

    public static void Dismiss(APEX_M app, APEX_M_Toast toast) =>
        app.Toasts.Remove(toast);

    private static void Arm(APEX_M app, APEX_M_Toast toast)
    {
        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(10) };
        timer.Tick += (_, _) =>
        {
            timer.Stop();
            if (!toast.IsFocused)
            {
                app.Toasts.Remove(toast);
            }
            else
            {
                Arm(app, toast);
            }
        };
        timer.Start();
    }
}
