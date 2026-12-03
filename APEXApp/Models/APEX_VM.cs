using APEXApp.Functions;
using APEXApp.Supabase.Functions;
using APEXApp.ViewModels;
using CommunityToolkit.Mvvm.ComponentModel;

namespace APEXApp.Models;

public partial class APEX_VM : ObservableObject
{
    [ObservableProperty]
    private DashboardViewModel dashboardViewModel = new();

    [ObservableProperty]
    private TaskViewModel taskViewModel = new();

    [ObservableProperty]
    private TimeLineViewModel timeLineViewModel = new();

    [ObservableProperty]
    private UserViewModel userViewModel = new();

    [ObservableProperty]
    private ProjectViewModel projectViewModel = new();

    [ObservableProperty]
    private PlanViewModel planViewModel = new();

    [ObservableProperty]
    private MessageViewModel messageViewModel = new();

    [ObservableProperty]
    private NotifyViewModel notifyViewModel = new();

    [ObservableProperty]
    private LeaveViewModel leaveViewModel = new();

    [ObservableProperty]
    private TimeSheetViewModel timeSheetViewModel = new();

    [ObservableProperty]
    private SettingsViewModel settingsViewModel = new();

    [ObservableProperty]
    private SetupViewModel setupViewModel = new();

    public void AttachModels(APEX_M model)
    {
        TaskViewModel.Bind(model, model.Task);
        PlanViewModel.Bind(model, new APEX_M_Task());
        DashboardViewModel.Bind(TaskViewModel, model.Dashboard);
        TimeLineViewModel.Model = model.TimeLine;
        UserViewModel.Bind(model, model.User);
        ProjectViewModel.Bind(model, model.Project);
        ProjectViewModel.ProjectChanged = project =>
        {
            TaskViewModel.SyncProject(project);
            PlanViewModel.SyncProject(project);
        };
        UserViewModel.UserChanged = user =>
        {
            TaskViewModel.SyncUser(user);
            PlanViewModel.SyncUser(user);
            TimeSheetViewModel.SyncUser(user);
        };
        ProjectViewModel.MembersChanged = () =>
        {
            TaskViewModel.LiveProjectUsers();
            PlanViewModel.LiveProjectUsers();
            _ = UserViewModel.LoadProjectUsersAsync(CancellationToken.None);
        };
        UserViewModel.ProjectsChanged = () =>
        {
            _ = ProjectViewModel.LoadCommand.ExecuteAsync(null);
            TaskViewModel.LiveProjectUsers();
            PlanViewModel.LiveProjectUsers();
        };
        MessageViewModel.Bind(model, model.Message);
        TaskViewModel.Messages = MessageViewModel;
        PlanViewModel.Messages = MessageViewModel;
        SetupViewModel.Bind(model, TaskViewModel, PlanViewModel, UserViewModel);
        NotifyViewModel.Bind(model, model.Notify);
        NotifyViewModel.Messages = MessageViewModel;
        NotifyViewModel.Tasks = TaskViewModel;
        TaskViewModel.Notify = NotifyViewModel;
        LeaveViewModel.Bind(model, model.Leave);
        TimeSheetViewModel.Bind(model, model.TimeSheet);
        SettingsViewModel.Bind(model, model.Settings);
        SettingsViewModel.OnAccountSwitchedAsync = async () =>
        {
            try
            {
                await UserViewModel.LoadCommand.ExecuteAsync(null);
                if (ProjectViewModel.LoadCommand.CanExecute(null))
                {
                    await ProjectViewModel.LoadCommand.ExecuteAsync(null);
                }
                if (TaskViewModel.LoadCommand.CanExecute(null))
                {
                    await TaskViewModel.LoadCommand.ExecuteAsync(null);
                }
                await SetupViewModel.LoadStatusColorsAsync();
            }
            catch (Exception ex)
            {
                F_Toast.Push(model, "Reload: " + ex.Message);
            }
        };
        _ = F_Live.RunAsync(hit =>
        {
            switch (hit.Table)
            {
                case "APEX_Task":
                    if (!F_Load.ChatOnly)
                    {
                        TaskViewModel.LiveTask(hit);
                        PlanViewModel.LiveTask(hit);
                        TimeSheetViewModel.LiveTask(hit);
                        UserViewModel.ApplyDots();
                    }

                    break;
                case "APEX_Task_Hold":
                    if (!F_Load.ChatOnly)
                    {
                        TimeSheetViewModel.LiveHold(hit);
                    }

                    break;
                case "APEX_Task_Chat":
                    if (!F_Load.ChatOnly)
                    {
                        TaskViewModel.LiveChat(hit);
                        PlanViewModel.LiveChat(hit);
                    }

                    break;
                case "APEX_Task_File":
                    if (!F_Load.ChatOnly)
                    {
                        TaskViewModel.LiveFile(hit);
                        PlanViewModel.LiveFile(hit);
                    }

                    break;
                case "APEX_Task_Reaction":
                    if (!F_Load.ChatOnly)
                    {
                        TaskViewModel.LiveReaction(hit);
                        PlanViewModel.LiveReaction(hit);
                    }

                    break;
                case "APEX_Project":
                    if (!F_Load.ChatOnly)
                    {
                        ProjectViewModel.Live(hit);
                        TaskViewModel.LiveProject(hit);
                        PlanViewModel.LiveProject(hit);
                        TimeSheetViewModel.LiveProject(hit);
                        SetupViewModel.LiveSheet(hit);
                    }

                    break;
                case "APEX_User":
                    UserViewModel.Live(hit);
                    TaskViewModel.LiveUser(hit);
                    PlanViewModel.LiveUser(hit);
                    TimeSheetViewModel.LiveUser(hit);
                    break;
                case "APEX_Message_Line":
                    MessageViewModel.LiveLine(hit);
                    break;
                case "APEX_Message_File":
                    MessageViewModel.LiveFile(hit);
                    break;
                case "APEX_Message_Member":
                    MessageViewModel.LiveMember(hit);
                    break;
                case "APEX_Message_Room":
                    MessageViewModel.LiveRoom(hit);
                    break;
                case "APEX_Task_Share":
                    _ = TaskViewModel.RefreshShares();
                    _ = PlanViewModel.RefreshShares();
                    break;
                case "APEX_Notify":
                    NotifyViewModel.Live(hit);
                    break;
                case "APEX_Task_Borrow":
                    TaskViewModel.LiveBorrow(hit);
                    PlanViewModel.LiveBorrow(hit);
                    break;
                case "APEX_Leave":
                case "APEX_Leave_Span":
                    LeaveViewModel.Live(hit);
                    break;
                case "APEX_Team":
                case "APEX_Task_Type":
                    SetupViewModel.Live(hit);
                    break;
                case "APEX_Project_User":
                    ProjectViewModel.LiveMembers(hit);
                    UserViewModel.LiveProjects(hit);
                    TaskViewModel.LiveProjectUsers();
                    PlanViewModel.LiveProjectUsers();
                    break;
                case "APEX_Role":
                case "APEX_User_Role":
                    SetupViewModel.Live(hit);
                    break;
                case "APEX_App_Setting":
                    F_AppSetting.Apply(hit.Record);
                    break;
                case "APEX_TimeSheetType":
                    TimeSheetViewModel.LiveType(hit);
                    SetupViewModel.LiveType(hit);
                    break;
                case "APEX_TimeSheet":
                    TimeSheetViewModel.LiveSheet(hit);
                    break;
                case "APEX_Status_Color":
                    SetupViewModel.LiveStatusColor(hit);
                    break;
            }
        }, CancellationToken.None);
    }
}
