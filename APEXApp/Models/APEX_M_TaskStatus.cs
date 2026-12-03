using APEXApp.Functions;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_M_TaskStatus : ObservableObject
{
    public int? Status { get; }

    [ObservableProperty]
    private string name = "";

    [ObservableProperty]
    private bool isChecked;

    public APEX_M_TaskStatus(int? status, string label, bool isChecked = true)
    {
        Status = status;
        Name = label;
        IsChecked = isChecked;
    }

    public static IReadOnlyList<APEX_M_TaskStatus> CreateFilters() =>
    [
        new(null, F_Lang.Get("L.All"), false),
        new(0, F_Lang.Get("L.Complete"), false),
        new(1, F_Lang.Get("L.New")),
        new(2, F_Lang.Get("L.Start")),
        new(3, F_Lang.Get("L.Checked")),
        new(4, F_Lang.Get("L.ReChecked")),
        new(5, F_Lang.Get("L.Hold"))
    ];

    public static string Label(int status) =>
        status switch
        {
            0 => F_Lang.Get("L.Complete"),
            1 => F_Lang.Get("L.New"),
            2 => F_Lang.Get("L.Start"),
            3 => F_Lang.Get("L.Checked"),
            4 => F_Lang.Get("L.ReChecked"),
            5 => F_Lang.Get("L.Hold"),
            _ => status.ToString()
        };
}
