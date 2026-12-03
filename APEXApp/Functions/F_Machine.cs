using System.Diagnostics;
using Microsoft.Win32;

namespace APEXApp.Functions;

public static class F_Machine
{
    public static string? OutlookEmail()
    {
        foreach (var candidate in Candidates())
        {
            if (IsEmail(candidate))
            {
                return candidate!.Trim();
            }
        }

        return null;
    }

    private static IEnumerable<string?> Candidates()
    {
        yield return ReadWhoAmIUpn();
        yield return ReadOfficeIdentity();
        yield return ReadOutlookCom();
    }

    private static bool IsEmail(string? value) =>
        !string.IsNullOrWhiteSpace(value) && value.Contains('@') && value.Contains('.');

    private static string? ReadWhoAmIUpn()
    {
        try
        {
            var start = new ProcessStartInfo("whoami", "/upn")
            {
                RedirectStandardOutput = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var process = Process.Start(start);
            var text = process?.StandardOutput.ReadToEnd();
            process?.WaitForExit(2000);
            return text?.Trim();
        }
        catch
        {
            return null;
        }
    }

    private static string? ReadOfficeIdentity()
    {
        try
        {
            using var identities = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Office\16.0\Common\Identity\Identities");
            if (identities is null)
            {
                return null;
            }

            foreach (var name in identities.GetSubKeyNames())
            {
                using var key = identities.OpenSubKey(name);
                var email = key?.GetValue("EmailAddress") as string
                    ?? key?.GetValue("Email") as string
                    ?? key?.GetValue("UPN") as string;
                if (IsEmail(email))
                {
                    return email;
                }
            }
        }
        catch
        {
        }

        return null;
    }

    private static string? ReadOutlookCom()
    {
        try
        {
            var type = Type.GetTypeFromProgID("Outlook.Application");
            if (type is null)
            {
                return null;
            }

            dynamic? app = Activator.CreateInstance(type);
            if (app is null)
            {
                return null;
            }

            foreach (dynamic account in app.Session.Accounts)
            {
                string? smtp = account.SmtpAddress as string;
                if (IsEmail(smtp))
                {
                    return smtp;
                }
            }
        }
        catch
        {
        }

        return null;
    }
}
