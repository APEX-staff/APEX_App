using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;

namespace APEXApp.Views;

public partial class TimeSheetView : UserControl
{
    public TimeSheetView()
    {
        InitializeComponent();
    }

    private async void OnLoaded(object sender, System.Windows.RoutedEventArgs e)
    {
        if (DataContext is ViewModels.TimeSheetViewModel vm)
        {
            await vm.EnsureLoadedAsync();
        }
    }

    private void OnPeriodLostFocus(object sender, System.Windows.RoutedEventArgs e)
    {
        if (DataContext is ViewModels.TimeSheetViewModel vm)
        {
            vm.CommitPeriod(YearBox.Text, WeekBox.Text);
        }
    }

    private void OnPeriodKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key != Key.Enter)
        {
            return;
        }

        OnPeriodLostFocus(sender, e);
        e.Handled = true;
    }

    private void OnHourLostFocus(object sender, RoutedEventArgs e)
    {
        if (sender is TextBox box && box.DataContext is Models.APEX_M_TimeSheetRow row && !row.IsTotal)
        {
            var raw = box.Text?.Trim().Replace(',', '.');
            if (string.IsNullOrWhiteSpace(raw))
            {
                return;
            }

            if (double.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out var val) && val > 0)
            {
                var rounded = Math.Ceiling(val * 2.0) / 2.0;
                box.Text = rounded.ToString("0.##", CultureInfo.InvariantCulture);
            }
        }
    }
}
