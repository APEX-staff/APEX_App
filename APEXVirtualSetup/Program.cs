using File = WixSharp.File;
using WixSharp;

namespace APEXVirtualSetup;

public static class Program
{
    private static void Main()
    {
        var publish = @"D:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\Releases\APEXTest";
        var stopScript = System.IO.File.ReadAllText(System.IO.Path.Combine(AppContext.BaseDirectory, "Stop.vbs"));
        var startScript = System.IO.File.ReadAllText(System.IO.Path.Combine(AppContext.BaseDirectory, "Start.vbs"));
        var removeScript = System.IO.File.ReadAllText(System.IO.Path.Combine(AppContext.BaseDirectory, "Remove.vbs"));
        var desktop = new FileShortcut("APEXTest", "%Desktop%")
        {
            Description = "APEXTest",
            WorkingDirectory = "INSTALLDIR"
        };
        var startup = new FileShortcut("APEXTest", "%Startup%")
        {
            Arguments = "--background",
            Description = "APEXTest",
            WorkingDirectory = "INSTALLDIR"
        };
        startup.Attributes["Show"] = "minimized";
        var project = new Project("APEXTest",
            new Dir(@"%LocalAppData%\APEXTest",
                new File(System.IO.Path.Combine(publish, "APEXTest.exe"), desktop, startup),
                new Files(publish + @"\*.*", path => !path.EndsWith(@"\APEXTest.exe", StringComparison.OrdinalIgnoreCase))))
        {
            GUID = new Guid("6C4B1E2A-9F0D-4C3A-8B71-2E5A9D0C4F18"),
            OutDir = @"D:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\Releases",
            OutFileName = "APEXTest",
            Platform = Platform.x64,
            Description = "Install APEXTest beside APEXApp and start with Windows.",
            Version = new Version(1, 0, 7),
            InstallScope = InstallScope.perUser,
            UI = WUI.WixUI_Minimal,
            MajorUpgrade = new MajorUpgrade
            {
                AllowSameVersionUpgrades = true,
                Schedule = UpgradeSchedule.afterInstallInitialize,
                DowngradeErrorMessage = "A newer version has already been installed."
            },
            ControlPanelInfo =
            {
                Manufacturer = "APEX",
                Comments = "APEXTest desktop app"
            }
        };

        var stop = new ScriptAction(stopScript) { Name = "StopAPEXTest" };
        stop.Return = Return.ignore;
        stop.When = When.Before;
        stop.Step = Step.InstallFiles;
        stop.Condition = new Condition("NOT REMOVE");
        stop.Sequence = Sequence.InstallExecuteSequence;
        var start = new ScriptAction(startScript) { Name = "StartAPEXTest" };
        start.Return = Return.ignore;
        start.When = When.After;
        start.Step = Step.InstallFinalize;
        start.Condition = new Condition("NOT REMOVE");
        start.Sequence = Sequence.InstallExecuteSequence;
        var removeUi = new ScriptAction(removeScript) { Name = "RemoveAPEX" };
        removeUi.Return = Return.ignore;
        removeUi.When = When.Before;
        removeUi.Step = Step.ExecuteAction;
        removeUi.Condition = new Condition("REMOVE=\"ALL\"");
        removeUi.Sequence = Sequence.InstallUISequence;
        var removeExec = new ScriptAction(removeScript) { Name = "RemoveAPEXExec" };
        removeExec.Return = Return.ignore;
        removeExec.When = When.Before;
        removeExec.Step = Step.RemoveFiles;
        removeExec.Condition = new Condition("REMOVE=\"ALL\" AND NOT UPGRADINGPRODUCTCODE");
        removeExec.Sequence = Sequence.InstallExecuteSequence;
        project.Actions = new WixSharp.Action[] { stop, start, removeUi, removeExec };

        Compiler.LightOptions += " -sice:ICE57 -sice:ICE80";
        Compiler.WixSourceSaved += path => System.IO.File.Copy(path, @"D:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEXVirtualSetup\last.wxs", true);
        project.BuildMsi();
        Console.WriteLine("MSI ready.");
    }
}
