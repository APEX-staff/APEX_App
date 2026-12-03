using System.Windows;

namespace APEXApp.UITheme;

public static class ComboBoxPick
{
    public static readonly DependencyProperty IsDropDownItemProperty =
        DependencyProperty.RegisterAttached(
            "IsDropDownItem",
            typeof(bool),
            typeof(ComboBoxPick),
            new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.Inherits));

    public static void SetIsDropDownItem(DependencyObject element, bool value) =>
        element.SetValue(IsDropDownItemProperty, value);

    public static bool GetIsDropDownItem(DependencyObject element) =>
        (bool)element.GetValue(IsDropDownItemProperty);
}
