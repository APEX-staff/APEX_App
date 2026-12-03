using System.Text.Json.Serialization;

namespace APEXApp.Supabase.Models;

public sealed class APEX_UserDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("created_at")]
    public DateTimeOffset? CreatedAt { get; set; }

    [JsonPropertyName("update_at")]
    public DateTimeOffset? UpdateAt { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("team")]
    public string? Team { get; set; }

    [JsonPropertyName("color")]
    public string? Color { get; set; }

    [JsonPropertyName("email")]
    public string? Email { get; set; }

    [JsonPropertyName("create_by")]
    public string? CreateBy { get; set; }

    [JsonPropertyName("update_by")]
    public string? UpdateBy { get; set; }

    [JsonPropertyName("create_by_id")]
    public Guid? CreateById { get; set; }

    [JsonPropertyName("update_by_id")]
    public Guid? UpdateById { get; set; }

    [JsonPropertyName("user_role")]
    public string? UserRole { get; set; }

    [JsonPropertyName("location")]
    public string? Location { get; set; }

    [JsonPropertyName("image")]
    public string? Image { get; set; }

    [JsonPropertyName("full_name")]
    public string? FullName { get; set; }

    [JsonPropertyName("position")]
    public string? Position { get; set; }

    [JsonPropertyName("manager_id")]
    public Guid? ManagerId { get; set; }

    [JsonPropertyName("level")]
    public int Level { get; set; }

    [JsonPropertyName("layout")]
    public string? Layout { get; set; }

    [JsonPropertyName("password")]
    public string? Password { get; set; }
}

public sealed class APEX_RoleDto
{
    [JsonPropertyName("id")]
    public Guid Id { get; set; }

    [JsonPropertyName("code")]
    public string? Code { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("sort_order")]
    public int SortOrder { get; set; }

    [JsonPropertyName("rank")]
    public int Rank { get; set; }

    [JsonPropertyName("see_all")]
    public bool SeeAll { get; set; }

    [JsonPropertyName("see_tasks")]
    public bool SeeTasks { get; set; }

    [JsonPropertyName("interact")]
    public bool Interact { get; set; } = true;

    [JsonPropertyName("can_assign")]
    public bool CanAssign { get; set; }

    [JsonPropertyName("can_write")]
    public bool CanWrite { get; set; }

    [JsonPropertyName("can_delete")]
    public bool CanDelete { get; set; }

    [JsonPropertyName("can_setup")]
    public bool CanSetup { get; set; }

    [JsonPropertyName("see_deleted")]
    public bool SeeDeleted { get; set; }

    [JsonPropertyName("can_purge")]
    public bool CanPurge { get; set; }

    [JsonPropertyName("can_manage_admins")]
    public bool CanManageAdmins { get; set; }

    [JsonPropertyName("can_approve")]
    public bool CanApprove { get; set; }

    [JsonPropertyName("can_cc")]
    public bool CanCc { get; set; }

    [JsonPropertyName("show_approved")]
    public bool ShowApproved { get; set; }

    [JsonPropertyName("show_quota")]
    public bool ShowQuota { get; set; }

    [JsonPropertyName("project_add")]
    public bool ProjectAdd { get; set; }

    [JsonPropertyName("project_edit")]
    public bool ProjectEdit { get; set; }

    [JsonPropertyName("project_delete")]
    public bool ProjectDelete { get; set; }

    [JsonPropertyName("user_add")]
    public bool UserAdd { get; set; }

    [JsonPropertyName("user_edit")]
    public bool UserEdit { get; set; }

    [JsonPropertyName("user_delete")]
    public bool UserDelete { get; set; }
}

public sealed class APEX_UserRoleDto
{
    [JsonPropertyName("user_id")]
    public Guid UserId { get; set; }

    [JsonPropertyName("role_id")]
    public Guid RoleId { get; set; }
}
