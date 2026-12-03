using System.Windows.Media;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.Models;

public partial class APEX_M_StatusColorItem : ObservableObject
{
    public Guid Id { get; set; }

    public string Category { get; set; } = "";

    public string Code { get; set; } = "";

    [ObservableProperty]
    private string name = "";

    [ObservableProperty]
    private string hexColor = "#000000";

    [ObservableProperty]
    private SolidColorBrush previewBrush = Brushes.Gray;

    public int OrderNum { get; set; }

    public Action? Edited { get; set; }

    partial void OnHexColorChanged(string value)
    {
        UpdateBrush();
        Edited?.Invoke();
    }

    partial void OnNameChanged(string value)
    {
        Edited?.Invoke();
    }

    public void UpdateBrush()
    {
        try
        {
            var hex = HexColor.Trim();
            if (!hex.StartsWith("#"))
            {
                hex = "#" + hex;
            }

            if (hex.Length == 7 || hex.Length == 9)
            {
                var color = (Color)ColorConverter.ConvertFromString(hex);
                var brush = new SolidColorBrush(color);
                brush.Freeze();
                PreviewBrush = brush;
            }
        }
        catch
        {
        }
    }

    [RelayCommand]
    private void PickColor()
    {
        try
        {
            using var dlg = new System.Windows.Forms.ColorDialog();
            dlg.FullOpen = true;
            try
            {
                var hex = HexColor.Trim();
                if (!hex.StartsWith("#")) hex = "#" + hex;
                if (hex.Length == 7 || hex.Length == 9)
                {
                    var c = (Color)ColorConverter.ConvertFromString(hex);
                    dlg.Color = System.Drawing.Color.FromArgb(c.R, c.G, c.B);
                }
            }
            catch { }

            if (dlg.ShowDialog() == System.Windows.Forms.DialogResult.OK)
            {
                HexColor = $"#{dlg.Color.R:X2}{dlg.Color.G:X2}{dlg.Color.B:X2}";
            }
        }
        catch
        {
        }
    }
}
