using System.Collections;
using APEXApp.Models;

namespace APEXApp.Functions;

public sealed class F_TaskSort : IComparer
{
    public static F_TaskSort Instance { get; } = new();

    public int Compare(object? x, object? y)
    {
        if (ReferenceEquals(x, y))
        {
            return 0;
        }

        if (x is not APEX_M_TaskItem left)
        {
            return -1;
        }

        if (y is not APEX_M_TaskItem right)
        {
            return 1;
        }

        var check = right.CheckOnly.CompareTo(left.CheckOnly);
        if (check != 0)
        {
            return check;
        }

        var project = string.Compare(left.ProjectGroupTitle, right.ProjectGroupTitle, StringComparison.OrdinalIgnoreCase);
        if (project != 0)
        {
            return project;
        }

        var root = left.RootId.CompareTo(right.RootId);
        if (root != 0)
        {
            return root;
        }

        var depth = left.Depth.CompareTo(right.Depth);
        if (depth != 0)
        {
            return depth;
        }

        return string.Compare(left.Name, right.Name, StringComparison.OrdinalIgnoreCase);
    }
}
