using System.Net;
using APEXApp;
using System.Runtime.InteropServices;

namespace APEXApp.Functions;

public static class F_Mail
{
    public static void SendAssigned(string? toEmail, string? taskName, string? onlyName, string? description, DateTime start, DateTime end, string? assigner)
    {
        if (!F_AppSetting.MailEnabled || string.IsNullOrWhiteSpace(toEmail))
        {
            return;
        }

        var name = Html(onlyName);
        var html = $@"
        <div style='font-family:Verdana; font-size:12px;'>
        <p>Hello,</p>
        <p>You have been assigned a new task in the system.</p>
        <ul style='margin:0; padding-left:0px;'>
          <li><b>Task:</b> {name}</li>
          <li><b>Description:</b> {Html(description)}</li>
          <li><b>Deadline:</b> {start:dd/MM/yyyy HH:mm} - {end:dd/MM/yyyy HH:mm}</li>
          <li><b>Assigned by:</b> {Html(assigner)}</li>
        </ul>
        <p>Please review the task and complete it on schedule.</p>
        <p>Thank you and Best Regards,</p>
        </div>";
        Start(toEmail, "[TASK] : " + (taskName ?? name), html);
    }

    public static void SendComplete(string? toEmail, string? taskName, string? onlyName, string? description, DateTime end, string? assigner)
    {
        if (!F_AppSetting.MailEnabled || string.IsNullOrWhiteSpace(toEmail))
        {
            return;
        }

        var name = Html(onlyName);
        var html = $@"
        <div style='font-family:Verdana; font-size:12px;'>
        <p>Hello,</p>
        <p>This is to inform you that the task below has been marked as completed.</p>
        <ul style='margin:0; padding-left:0px;'>
          <li><b>Task:</b> {name}</li>
          <li><b>Description:</b> {Html(description)}</li>
          <li><b>Completion date:</b> {end:dd/MM/yyyy HH:mm}</li>
          <li><b>Confirmed by:</b> {Html(assigner)}</li>
        </ul>
        <p>Thank you for your effort.</p>
        <p>Best Regards,</p>
        </div>";
        Start(toEmail, "[TASK] : " + (taskName ?? name), html);
    }

    public static void SendBorrow(string? toEmail, string? taskName, string? project, string? requester, string? borrowed, string? reason, string? approver)
    {
        if (!F_AppSetting.MailEnabled || string.IsNullOrWhiteSpace(toEmail))
        {
            return;
        }

        var html = $@"
        <div style='font-family:Verdana; font-size:12px;'>
        <p>Hello,</p>
        <p>A task is borrowing a person from another team and is waiting for approval.</p>
        <ul style='margin:0; padding-left:0px;'>
          <li><b>Task:</b> {Html(taskName)}</li>
          <li><b>Project:</b> {Html(project)}</li>
          <li><b>Requested by:</b> {Html(requester)}</li>
          <li><b>Person:</b> {Html(borrowed)}</li>
          <li><b>Reason:</b> {Html(reason)}</li>
          <li><b>Approver:</b> {Html(approver)}</li>
        </ul>
        <p>Best Regards,</p>
        </div>";
        Start(toEmail, "[BORROW] : " + (taskName ?? borrowed), html);
    }

    public static void SendTimesheet(string? toEmail, string subject, string html)
    {
        if (!F_AppSetting.MailEnabled || string.IsNullOrWhiteSpace(toEmail))
        {
            return;
        }

        Start(toEmail, subject, html);
    }

    public static void SendLeaveRequest(string? toEmail, string? ccEmail, string? applicantName, string? approverName, string? kind, string? whenText, string? hoursText, string? reason)
    {
        if (string.IsNullOrWhiteSpace(toEmail))
        {
            return;
        }

        var html = $@"
        <div style='font-family:Segoe UI, Helvetica, Arial, sans-serif; font-size:13px; color:#1e293b; line-height:1.6;'>
          <p>Dear <b>{Html(approverName)}</b>,</p>
          <p>I would like to submit a leave request with the following details:</p>
          <div style='background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 16px; margin:12px 0;'>
            <table style='border-collapse:collapse; width:100%; font-size:13px;'>
              <tr>
                <td style='padding:6px 0; width:130px; color:#64748b; font-weight:600;'>Employee:</td>
                <td style='padding:6px 0; color:#0f172a; font-weight:600;'>{Html(applicantName)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Leave Type:</td>
                <td style='padding:6px 0; color:#0f172a;'>{Html(kind)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Time:</td>
                <td style='padding:6px 0; color:#0f172a; font-weight:600;'>{Html(whenText)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Duration:</td>
                <td style='padding:6px 0; color:#0f172a;'>{Html(hoursText)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Reason:</td>
                <td style='padding:6px 0; color:#0f172a;'>{Html(reason)}</td>
              </tr>
            </table>
          </div>
          <p>Please review and approve my request.</p>
          <p style='margin-top:20px;'>Best Regards,<br/><b>{Html(applicantName)}</b></p>
        </div>";
        Start(toEmail, ccEmail, $"[LEAVE APPLICATION] Leave Request - {applicantName}", html);
    }

    public static void SendLeaveApproved(string? toEmail, string? ccEmail, string? applicantName, string? approverName, string? kind, string? whenText, string? hoursText, string? reason)
    {
        if (string.IsNullOrWhiteSpace(toEmail))
        {
            return;
        }

        var html = $@"
        <div style='font-family:Segoe UI, Helvetica, Arial, sans-serif; font-size:13px; color:#1e293b; line-height:1.6;'>
          <p>Dear <b>{Html(applicantName)}</b>,</p>
          <p>Your leave request has been <span style='color:#15803d; font-weight:bold;'>APPROVED</span> with details as follows:</p>
          <div style='background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 16px; margin:12px 0;'>
            <table style='border-collapse:collapse; width:100%; font-size:13px;'>
              <tr>
                <td style='padding:6px 0; width:130px; color:#64748b; font-weight:600;'>Employee:</td>
                <td style='padding:6px 0; color:#0f172a; font-weight:600;'>{Html(applicantName)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Approved by:</td>
                <td style='padding:6px 0; color:#0f172a; font-weight:600;'>{Html(approverName)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Leave Type:</td>
                <td style='padding:6px 0; color:#0f172a;'>{Html(kind)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Time:</td>
                <td style='padding:6px 0; color:#0f172a; font-weight:600;'>{Html(whenText)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Duration:</td>
                <td style='padding:6px 0; color:#0f172a;'>{Html(hoursText)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Reason:</td>
                <td style='padding:6px 0; color:#0f172a;'>{Html(reason)}</td>
              </tr>
              <tr>
                <td style='padding:6px 0; color:#64748b; font-weight:600;'>Status:</td>
                <td style='padding:6px 0; color:#15803d; font-weight:bold;'>Approved</td>
              </tr>
            </table>
          </div>
          <p>This automated email serves as official confirmation of the leave approval.</p>
          <p style='margin-top:20px;'>Best Regards,<br/><b>{Html(approverName)}</b></p>
        </div>";
        Start(toEmail, ccEmail, $"[LEAVE APPROVED] Leave Request Approved - {applicantName}", html);
    }

    private static string Html(string? value) => WebUtility.HtmlEncode(value ?? string.Empty);

    private static void Start(string toEmail, string subject, string html) => Start(toEmail, null, subject, html);

    private static void Start(string toEmail, string? ccEmail, string subject, string html)
    {
        var thread = new Thread(() =>
        {
            try
            {
                Send(toEmail, ccEmail, subject, html);
            }
            catch (Exception ex)
            {
                var host = System.Windows.Application.Current?.MainWindow?.DataContext is APEXViewModel vm ? vm.APEX_M : null;
                System.Windows.Application.Current?.Dispatcher.BeginInvoke(() => F_Toast.Push(host, ex.Message));
            }
        })
        {
            IsBackground = true
        };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
    }

    private static void Send(string toEmail, string? ccEmail, string subject, string html)
    {
        var type = Type.GetTypeFromProgID("Outlook.Application");
        if (type is null)
        {
            throw new InvalidOperationException("Outlook is not available.");
        }

        object? app = null;
        object? mail = null;
        try
        {
            app = Activator.CreateInstance(type);
            mail = type.InvokeMember("CreateItem", System.Reflection.BindingFlags.InvokeMethod, null, app, [0]);
            var mailType = mail!.GetType();
            mailType.InvokeMember("To", System.Reflection.BindingFlags.SetProperty, null, mail, [toEmail]);
            if (!string.IsNullOrWhiteSpace(ccEmail))
            {
                mailType.InvokeMember("CC", System.Reflection.BindingFlags.SetProperty, null, mail, [ccEmail]);
            }
            mailType.InvokeMember("Subject", System.Reflection.BindingFlags.SetProperty, null, mail, [subject]);
            mailType.InvokeMember("HTMLBody", System.Reflection.BindingFlags.SetProperty, null, mail, [html]);
            mailType.InvokeMember("Send", System.Reflection.BindingFlags.InvokeMethod, null, mail, null);
        }
        finally
        {
            if (mail is not null)
            {
                Marshal.ReleaseComObject(mail);
            }

            if (app is not null)
            {
                Marshal.ReleaseComObject(app);
            }
        }
    }
}
