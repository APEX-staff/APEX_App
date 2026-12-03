using System.Collections.ObjectModel;
using System.Windows.Media;
using APEXApp.Functions;
using APEXApp.Models;
using APEXApp.Supabase.Functions;
using APEXApp.Supabase.Models;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace APEXApp.ViewModels;

public partial class SetupViewModel
{
    private bool _statusLoaded;

    public bool IsStatus => SetupPage == "Status";

    public ObservableCollection<APEX_M_StatusColorItem> TaskStatusColors { get; } = [];

    public ObservableCollection<APEX_M_StatusColorItem> UserStatusColors { get; } = [];

    [RelayCommand]
    private void ShowStatus()
    {
        if (!CanEditSheetSetup)
        {
            return;
        }

        SetupPage = "Status";
    }

    public async Task LoadStatusColorsAsync()
    {
        try
        {
            var rows = await F_Supabase.GetStatusColorsAsync();

            void Apply()
            {
                TaskStatusColors.Clear();
                UserStatusColors.Clear();

                if (rows.Count == 0)
                {
                    SeedDefaultStatusItems();
                }
                else
                {
                    foreach (var row in rows.Where(r => r.Category == "task").OrderBy(r => r.OrderNum))
                    {
                        var item = CreateStatusColorItem(row.Id, row.Category, row.Code, row.Name, row.Color, row.OrderNum);
                        TaskStatusColors.Add(item);
                        ApplyColorToRuntime(item);
                    }

                    foreach (var row in rows.Where(r => r.Category == "user").OrderBy(r => r.OrderNum))
                    {
                        var item = CreateStatusColorItem(row.Id, row.Category, row.Code, row.Name, row.Color, row.OrderNum);
                        UserStatusColors.Add(item);
                        ApplyColorToRuntime(item);
                    }

                    // If any default is missing, ensure it
                    EnsureMissingDefaults();
                }
            }

            var dispatcher = System.Windows.Application.Current?.Dispatcher;
            if (dispatcher is not null && !dispatcher.CheckAccess())
            {
                dispatcher.Invoke(Apply);
            }
            else
            {
                Apply();
            }

            _statusLoaded = true;
        }
        catch
        {
            // Fallback to defaults if table not created yet
            void Fallback()
            {
                if (TaskStatusColors.Count == 0 && UserStatusColors.Count == 0)
                {
                    SeedDefaultStatusItems();
                }
            }

            var dispatcher = System.Windows.Application.Current?.Dispatcher;
            if (dispatcher is not null && !dispatcher.CheckAccess())
            {
                dispatcher.Invoke(Fallback);
            }
            else
            {
                Fallback();
            }
        }
    }

    private void SeedDefaultStatusItems()
    {
        var defaultTasks = new[]
        {
            ("0", "Complete", "#15803D"),
            ("1", "New", "#22C55E"),
            ("2", "Start", "#7E22CE"),
            ("3", "Checked", "#C2410C"),
            ("4", "ReChecked", "#1D4ED8"),
            ("5", "Hold", "#DC2626")
        };

        for (int i = 0; i < defaultTasks.Length; i++)
        {
            var (code, name, hex) = defaultTasks[i];
            var item = CreateStatusColorItem(Guid.Empty, "task", code, name, hex, i);
            TaskStatusColors.Add(item);
        }

        var defaultUsers = new[]
        {
            ("Free", "Free", "#2E7D32"),
            ("Busy", "Busy", "#C62828"),
            ("Leave", "Leave", "#FB8C00"),
            ("Offline", "Offline", "#607D8B"),
            ("Delete", "Delete", "#616161")
        };

        for (int i = 0; i < defaultUsers.Length; i++)
        {
            var (code, name, hex) = defaultUsers[i];
            var item = CreateStatusColorItem(Guid.Empty, "user", code, name, hex, i);
            UserStatusColors.Add(item);
        }
    }

    private void EnsureMissingDefaults()
    {
        var defaultTasks = new[]
        {
            ("0", "Complete", "#15803D"),
            ("1", "New", "#22C55E"),
            ("2", "Start", "#7E22CE"),
            ("3", "Checked", "#C2410C"),
            ("4", "ReChecked", "#1D4ED8"),
            ("5", "Hold", "#DC2626")
        };

        for (int i = 0; i < defaultTasks.Length; i++)
        {
            var (code, name, hex) = defaultTasks[i];
            if (!TaskStatusColors.Any(t => t.Code == code))
            {
                TaskStatusColors.Add(CreateStatusColorItem(Guid.Empty, "task", code, name, hex, i));
            }
        }

        var defaultUsers = new[]
        {
            ("Free", "Free", "#2E7D32"),
            ("Busy", "Busy", "#C62828"),
            ("Leave", "Leave", "#FB8C00"),
            ("Offline", "Offline", "#607D8B"),
            ("Delete", "Delete", "#616161")
        };

        for (int i = 0; i < defaultUsers.Length; i++)
        {
            var (code, name, hex) = defaultUsers[i];
            if (!UserStatusColors.Any(u => u.Code == code))
            {
                UserStatusColors.Add(CreateStatusColorItem(Guid.Empty, "user", code, name, hex, i));
            }
        }
    }

    private APEX_M_StatusColorItem CreateStatusColorItem(Guid id, string category, string code, string name, string hex, int order)
    {
        var item = new APEX_M_StatusColorItem
        {
            Id = id,
            Category = category,
            Code = code,
            Name = name,
            HexColor = hex,
            OrderNum = order
        };
        item.UpdateBrush();
        return item;
    }

    [RelayCommand]
    private async Task SaveStatusColorsAsync()
    {
        try
        {
            foreach (var item in TaskStatusColors.Concat(UserStatusColors))
            {
                var hex = item.HexColor.Trim();
                if (!hex.StartsWith("#")) hex = "#" + hex;
                item.HexColor = hex;

                await F_Supabase.UpsertStatusColorAsync(new
                {
                    category = item.Category,
                    code = item.Code,
                    name = item.Name,
                    color = hex,
                    order_num = item.OrderNum
                });

                ApplyColorToRuntime(item);
            }

            F_Supabase.NotifyStatusColorsChanged();
            F_Toast.Push(App, F_Lang.Get("L.Save"));
        }
        catch (Exception ex)
        {
            F_Toast.Push(App, ex.Message);
        }
    }

    public void LiveStatusColor(F_LiveHit hit)
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(() => LiveStatusColor(hit));
            return;
        }

        var dto = F_Supabase.FromJson<APEX_StatusColorDto>(hit.Record);
        if (dto is null || dto.Id == Guid.Empty)
        {
            _ = LoadStatusColorsAsync();
            return;
        }

        var isTask = string.Equals(dto.Category, "task", StringComparison.OrdinalIgnoreCase);
        var targetList = isTask ? TaskStatusColors : UserStatusColors;
        var existing = targetList.FirstOrDefault(item => item.Id == dto.Id || item.Code == dto.Code);

        if (string.Equals(hit.Type, "DELETE", StringComparison.OrdinalIgnoreCase))
        {
            if (existing is not null)
            {
                targetList.Remove(existing);
            }
            return;
        }

        if (existing is null)
        {
            var newItem = CreateStatusColorItem(dto.Id, dto.Category, dto.Code, dto.Name, dto.Color, dto.OrderNum);
            targetList.Add(newItem);
            ApplyColorToRuntime(newItem);
        }
        else
        {
            existing.Id = dto.Id;
            existing.Name = dto.Name;
            existing.HexColor = dto.Color;
            existing.OrderNum = dto.OrderNum;
            existing.UpdateBrush();
            ApplyColorToRuntime(existing);
        }
    }

    private static void ApplyColorToRuntime(APEX_M_StatusColorItem item)
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is not null && !dispatcher.CheckAccess())
        {
            dispatcher.Invoke(() => ApplyColorToRuntime(item));
            return;
        }

        try
        {
            var hex = item.HexColor.Trim();
            if (!hex.StartsWith("#")) hex = "#" + hex;
            if (hex.Length != 7 && hex.Length != 9) return;
            var color = (Color)ColorConverter.ConvertFromString(hex);

            if (string.Equals(item.Category, "task", StringComparison.OrdinalIgnoreCase))
            {
                if (int.TryParse(item.Code, out var statusCode))
                {
                    F_Color.SetTaskStatusColor(statusCode, color);
                }
            }
            else if (string.Equals(item.Category, "user", StringComparison.OrdinalIgnoreCase))
            {
                APEX_M_UserStatus.SetStatusColor(item.Code, color);
            }
        }
        catch
        {
        }
    }
}
