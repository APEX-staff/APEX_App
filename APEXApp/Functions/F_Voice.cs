using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace APEXApp.Functions;

public static class F_Voice
{
    [DllImport("winmm.dll", CharSet = CharSet.Auto)]
    private static extern int mciSendString(string command, StringBuilder? buffer, int bufferSize, IntPtr hwndCallback);

    public static bool Start()
    {
        mciSendString("close apexrec", null, 0, IntPtr.Zero);
        if (mciSendString("open new type waveaudio alias apexrec", null, 0, IntPtr.Zero) != 0)
        {
            return false;
        }

        mciSendString("set apexrec bitspersample 16", null, 0, IntPtr.Zero);
        mciSendString("set apexrec channels 1", null, 0, IntPtr.Zero);
        mciSendString("set apexrec samplespersec 16000", null, 0, IntPtr.Zero);
        mciSendString("set apexrec alignment 2", null, 0, IntPtr.Zero);
        mciSendString("set apexrec bytespersec 32000", null, 0, IntPtr.Zero);
        return mciSendString("record apexrec", null, 0, IntPtr.Zero) == 0;
    }

    public static string? StopToWav()
    {
        var path = Path.Combine(Path.GetTempPath(), "apex-voice-" + Guid.NewGuid().ToString("N") + ".wav");
        mciSendString("stop apexrec", null, 0, IntPtr.Zero);
        var save = mciSendString("save apexrec \"" + path + "\"", null, 0, IntPtr.Zero);
        mciSendString("close apexrec", null, 0, IntPtr.Zero);
        return save == 0 && File.Exists(path) ? path : null;
    }

    public static void Cancel()
    {
        mciSendString("stop apexrec", null, 0, IntPtr.Zero);
        mciSendString("close apexrec", null, 0, IntPtr.Zero);
    }
}
