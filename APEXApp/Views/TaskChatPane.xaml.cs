using System.Windows;
using System.Windows.Controls;
using APEXApp.Models;
using APEXApp.ViewModels;

namespace APEXApp.Views;

public partial class TaskChatPane : UserControl
{
    public static readonly DependencyProperty ThreadProperty = DependencyProperty.Register(
        nameof(Thread),
        typeof(APEX_M_MessageThread),
        typeof(TaskChatPane));

    public static readonly DependencyProperty MessageProperty = DependencyProperty.Register(
        nameof(Message),
        typeof(MessageViewModel),
        typeof(TaskChatPane));

    public APEX_M_MessageThread? Thread
    {
        get => (APEX_M_MessageThread?)GetValue(ThreadProperty);
        set => SetValue(ThreadProperty, value);
    }

    public MessageViewModel? Message
    {
        get => (MessageViewModel?)GetValue(MessageProperty);
        set => SetValue(MessageProperty, value);
    }

    public TaskChatPane()
    {
        InitializeComponent();
    }
}
