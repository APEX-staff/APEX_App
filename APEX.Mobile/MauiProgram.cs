using APEX.Core.Api;
using APEX.Core.Services;
using APEX.Mobile.Services;
using APEX.Mobile.ViewModels;
using APEX.Mobile.Views;

namespace APEX.Mobile;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        var builder = MauiApp.CreateBuilder();
        builder.UseMauiApp<App>();

        builder.Services.AddSingleton<ApexClient>();
        builder.Services.AddSingleton<AuthService>();
        builder.Services.AddSingleton<MessageService>();
        builder.Services.AddSingleton<TaskService>();
        builder.Services.AddSingleton<AppSession>();
        builder.Services.AddTransient<LoginViewModel>();
        builder.Services.AddTransient<ThreadsViewModel>();
        builder.Services.AddTransient<ChatViewModel>();
        builder.Services.AddTransient<TasksViewModel>();
        builder.Services.AddTransient<AssignViewModel>();
        builder.Services.AddTransient<LoginPage>();
        builder.Services.AddTransient<ThreadsPage>();
        builder.Services.AddTransient<ChatPage>();
        builder.Services.AddTransient<TasksPage>();
        builder.Services.AddTransient<AssignPage>();
        builder.Services.AddSingleton<AppShell>();
        return builder.Build();
    }
}
