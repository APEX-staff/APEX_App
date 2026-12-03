using APEX.Mobile.ViewModels;

namespace APEX.Mobile.Views;

public partial class ChatPage : ContentPage
{
    public ChatPage() : this(App.Services.GetRequiredService<ChatViewModel>())
    {
    }

    public ChatPage(ChatViewModel vm)
    {
        InitializeComponent();
        BindingContext = vm;
    }

    protected override async void OnAppearing()
    {
        base.OnAppearing();
        if (BindingContext is ChatViewModel vm)
        {
            await vm.LoadAsync();
            if (vm.Lines.Count > 0)
            {
                ChatList.ScrollTo(vm.Lines[^1], position: ScrollToPosition.End, animate: false);
            }
        }
    }
}
