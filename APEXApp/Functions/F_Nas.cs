using System.IO;
using APEXApp.Models;
using APEXApp.Supabase.Functions;

namespace APEXApp.Functions;

public static class F_Nas
{
    public const string StageInput = @"00.INPUT\01.MARKUP";
    public const string StageDrawing = @"01.WIP\02.DRAWING";

    public static string ProjectFolder(string? projectKey, string? projectName)
    {
        var key = projectKey?.Trim();
        var name = projectName?.Trim();

        string folder;
        if (!string.IsNullOrWhiteSpace(key) && !string.IsNullOrWhiteSpace(name))
        {
            if (name.StartsWith($"[{key}]", StringComparison.OrdinalIgnoreCase))
            {
                folder = name;
            }
            else
            {
                folder = $"[{key}] {name}";
            }
        }
        else if (!string.IsNullOrWhiteSpace(key))
        {
            folder = $"[{key}]";
        }
        else if (!string.IsNullOrWhiteSpace(name))
        {
            folder = name;
        }
        else
        {
            folder = "NoProject";
        }

        return Clean(folder);
    }

    public static Task<string?> FolderAsync(APEX_M_TaskItem task, bool isCheckStage, CancellationToken cancellationToken = default) =>
        FolderAsync(TeamOf(task), task.ProjectKey, task.ProjectName, isCheckStage, task.Folder, isCheckStage ? (task.CheckedAt ?? task.CreatedAt) : task.CreatedAt, cancellationToken);

    public static async Task<string?> FolderAsync(
        string? teamName,
        string? projectKey,
        string? projectName,
        bool isCheckStage,
        string? taskType,
        DateTimeOffset? date = null,
        CancellationToken cancellationToken = default)
    {
        var teams = await F_Supabase.GetTeamsAsync(cancellationToken);
        var team = teams.FirstOrDefault(item => string.Equals(item.Name, teamName, StringComparison.OrdinalIgnoreCase));
        var root = team?.NasPath?.Trim();
        if (string.IsNullOrWhiteSpace(root))
        {
            return null;
        }

        var projectFolder = ProjectFolder(projectKey, projectName);
        var stageFolder = isCheckStage ? StageDrawing : StageInput;

        var day = (date ?? DateTimeOffset.Now).ToString("yyMMdd");
        var nowDay = DateTime.Now.ToString("yyMMdd");
        var type = string.IsNullOrWhiteSpace(taskType) ? "YYMMDD" : taskType.Trim();

        string folder;
        if (string.Equals(type, "YYMMDD", StringComparison.OrdinalIgnoreCase))
        {
            folder = Path.Combine(root, projectFolder, stageFolder, day);
            if (!Directory.Exists(folder) && Directory.Exists(Path.Combine(root, projectFolder, stageFolder, nowDay)))
            {
                folder = Path.Combine(root, projectFolder, stageFolder, nowDay);
            }
        }
        else
        {
            var cleanType = Clean(type);
            folder = Path.Combine(root, projectFolder, stageFolder, cleanType, day);
            if (!Directory.Exists(folder) && Directory.Exists(Path.Combine(root, projectFolder, stageFolder, cleanType, nowDay)))
            {
                folder = Path.Combine(root, projectFolder, stageFolder, cleanType, nowDay);
            }
        }

        try
        {
            Directory.CreateDirectory(folder);
        }
        catch
        {
        }
        return folder;
    }

    public static Task<string?> FolderAsync(string? teamName, string? taskType, CancellationToken cancellationToken = default) =>
        FolderAsync(teamName, null, null, false, taskType, null, cancellationToken);

    public static Task CopyAsync(
        APEX_M_TaskItem task,
        bool isCheckStage,
        IEnumerable<string?> localPaths,
        CancellationToken cancellationToken = default) =>
        CopyAsync(TeamOf(task), task.ProjectKey, task.ProjectName, isCheckStage, task.Folder, localPaths, cancellationToken);

    public static async Task CopyAsync(
        string? teamName,
        string? projectKey,
        string? projectName,
        bool isCheckStage,
        string? taskType,
        IEnumerable<string?> localPaths,
        CancellationToken cancellationToken = default)
    {
        if (!F_AppSetting.NasEnabled)
        {
            return;
        }

        var validPaths = localPaths?
            .Where(path => !string.IsNullOrWhiteSpace(path) && File.Exists(path))
            .ToList();

        if (validPaths is null || validPaths.Count == 0)
        {
            return;
        }

        var folder = await FolderAsync(teamName, projectKey, projectName, isCheckStage, taskType, date: null, cancellationToken: cancellationToken);
        if (string.IsNullOrWhiteSpace(folder))
        {
            return;
        }

        foreach (var path in validPaths)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                continue;
            }

            var name = Path.GetFileName(path);
            if (string.IsNullOrWhiteSpace(name))
            {
                continue;
            }

            CopyFileWithFallback(path, folder, name);
        }
    }

    private static void CopyFileWithFallback(string sourcePath, string folder, string name)
    {
        var destPath = Path.Combine(folder, name);
        try
        {
            File.Copy(sourcePath, destPath, overwrite: true);
            return;
        }
        catch
        {
            // Destination file may be open/locked or cannot be overwritten; try appending timestamp
        }

        var ext = Path.GetExtension(name);
        var nameWithoutExt = Path.GetFileNameWithoutExtension(name);
        var timestamp = DateTime.Now.ToString("yyMMddHHmmss");
        var separator = (nameWithoutExt.EndsWith("_") || nameWithoutExt.EndsWith("-")) ? "" : "_";
        var fallbackName = $"{nameWithoutExt}{separator}{timestamp}{ext}";
        var fallbackDest = Path.Combine(folder, fallbackName);

        var counter = 1;
        while (File.Exists(fallbackDest) && counter < 10)
        {
            fallbackName = $"{nameWithoutExt}{separator}{timestamp}_{counter}{ext}";
            fallbackDest = Path.Combine(folder, fallbackName);
            counter++;
        }

        try
        {
            File.Copy(sourcePath, fallbackDest, overwrite: true);
            return;
        }
        catch
        {
            // If standard File.Copy fails (e.g. source file locked by another application), try stream read with FileShare.ReadWrite
        }

        try
        {
            using var sourceStream = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            using var destStream = new FileStream(fallbackDest, FileMode.Create, FileAccess.Write, FileShare.Read);
            sourceStream.CopyTo(destStream);
        }
        catch
        {
        }
    }

    public static Task CopyAsync(string? teamName, string? taskType, IEnumerable<string?> localPaths, CancellationToken cancellationToken = default) =>
        CopyAsync(teamName, null, null, false, taskType, localPaths, cancellationToken);

    public static void Open(string folder)
    {
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
        {
            FileName = "explorer.exe",
            Arguments = "\"" + folder + "\"",
            UseShellExecute = true
        });
    }

    public static string? TeamOf(APEX_M_TaskItem? task) =>
        task?.AssignedToUser?.Team;

    private static string Clean(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string(name.Select(ch => invalid.Contains(ch) ? '_' : ch).ToArray()).Trim().TrimEnd('.');
        return string.IsNullOrWhiteSpace(cleaned) ? "_" : cleaned;
    }
}
