using APEXApp.Models;

namespace APEXApp.Functions;

public static class F_Presence
{
    private static readonly HashSet<Guid> Online = [];
    private static readonly Dictionary<Guid, HashSet<Guid>> UserActiveTasks = [];
    private static readonly Dictionary<Guid, Guid> TaskToUser = [];

    public static event Action? Changed;

    public static Guid Self { get; set; }

    public static bool IsOnline(Guid id) => id != Guid.Empty && (id == Self || Online.Contains(id));

    public static bool IsUserBusy(Guid userId)
    {
        if (userId == Guid.Empty)
        {
            return false;
        }

        lock (UserActiveTasks)
        {
            return UserActiveTasks.TryGetValue(userId, out var set) && set.Count > 0;
        }
    }

    public static void TrackTask(Guid taskId, Guid userId, int status, bool isDeleted)
    {
        if (taskId == Guid.Empty)
        {
            return;
        }

        lock (UserActiveTasks)
        {
            if (TaskToUser.TryGetValue(taskId, out var oldUserId) && oldUserId != userId)
            {
                if (UserActiveTasks.TryGetValue(oldUserId, out var oldSet))
                {
                    oldSet.Remove(taskId);
                }
                TaskToUser.Remove(taskId);
            }

            var isActive = !isDeleted && (status == 2 || status == 4);
            if (isActive && userId != Guid.Empty)
            {
                if (!UserActiveTasks.TryGetValue(userId, out var set))
                {
                    set = [];
                    UserActiveTasks[userId] = set;
                }
                set.Add(taskId);
                TaskToUser[taskId] = userId;
            }
            else
            {
                if (userId != Guid.Empty && UserActiveTasks.TryGetValue(userId, out var set))
                {
                    set.Remove(taskId);
                }
                TaskToUser.Remove(taskId);
            }
        }
    }

    public static void UntrackTask(Guid taskId)
    {
        if (taskId == Guid.Empty)
        {
            return;
        }

        lock (UserActiveTasks)
        {
            if (TaskToUser.Remove(taskId, out var userId))
            {
                if (UserActiveTasks.TryGetValue(userId, out var set))
                {
                    set.Remove(taskId);
                }
            }
        }
    }

    public static void NotifyChanged()
    {
        var app = System.Windows.Application.Current;
        if (app is null || app.Dispatcher.CheckAccess())
        {
            Changed?.Invoke();
        }
        else
        {
            app.Dispatcher.BeginInvoke(new Action(() => Changed?.Invoke()));
        }
    }

    public static void Replace(IEnumerable<Guid> ids)
    {
        Online.Clear();
        foreach (var id in ids)
        {
            if (id != Guid.Empty)
            {
                Online.Add(id);
            }
        }

        if (Self != Guid.Empty)
        {
            Online.Add(Self);
        }

        Changed?.Invoke();
    }

    public static void Join(Guid id)
    {
        if (id == Guid.Empty || !Online.Add(id))
        {
            return;
        }

        Changed?.Invoke();
    }

    public static void Leave(Guid id)
    {
        if (id == Guid.Empty || id == Self || !Online.Remove(id))
        {
            return;
        }

        Changed?.Invoke();
    }

    public static APEX_M_UserStatus Resolve(Guid id, bool away, bool busy, string? layout)
    {
        if (string.Equals(layout, "delete", StringComparison.OrdinalIgnoreCase))
        {
            return APEX_M_UserStatus.Delete;
        }

        if (!IsOnline(id))
        {
            return APEX_M_UserStatus.Offline;
        }

        if (away || string.Equals(layout, "leave", StringComparison.OrdinalIgnoreCase))
        {
            return APEX_M_UserStatus.Leave;
        }

        var isBusy = busy || IsUserBusy(id);
        return isBusy ? APEX_M_UserStatus.Busy : APEX_M_UserStatus.Free;
    }
}
