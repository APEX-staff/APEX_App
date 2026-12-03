$ErrorActionPreference = "Stop"
$root = "D:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEXApp\SupabaseData"
$rows = Import-Csv -Path (Join-Path $root "APEX_User_rows.csv")

function Convert-Ts([string]$value) {
  if ([string]::IsNullOrWhiteSpace($value)) { return $null }
  if ($value.StartsWith("0001-01-01")) { return "2020-01-01T00:00:00Z" }
  $value = $value.Replace(" ", "T")
  if ($value.EndsWith("+00")) { return $value.Substring(0, $value.Length - 3) + "Z" }
  if ($value.EndsWith("+00:00")) { return $value.Substring(0, $value.Length - 6) + "Z" }
  return $value
}

function Sql-Str($value) {
  if ([string]::IsNullOrWhiteSpace($value)) { return "null" }
  return "'" + ($value -replace "'", "''") + "'"
}

function Sql-Ts($value) {
  $t = Convert-Ts $value
  if ($null -eq $t) { return "null" }
  return (Sql-Str $t) + "::timestamptz"
}

function Sql-Uuid($value) {
  if ([string]::IsNullOrWhiteSpace($value)) { return "null" }
  return (Sql-Str $value.Trim()) + "::uuid"
}

function Sql-Int($value) {
  if ([string]::IsNullOrWhiteSpace($value)) { return "0" }
  return [int]$value
}

$csvCols = @("id","created_at","update_at","name","team","color","email","create_by","update_by","user_role","location","image","full_name","position","level","layout","password")
$csvPath = Join-Path $root "APEX_User_import.csv"
$csvRows = foreach ($r in $rows) {
  [pscustomobject]@{
    id = $r.id.Trim()
    created_at = Convert-Ts $r.created_at
    update_at = Convert-Ts $r.update_at
    name = $r.name
    team = $r.team
    color = $r.color
    email = $r.email
    create_by = $r.create_by
    update_by = $r.update_by
    user_role = $r.user_role
    location = $r.location
    image = $r.image
    full_name = $r.full_name
    position = $r.position
    level = if ([string]::IsNullOrWhiteSpace($r.level)) { "0" } else { $r.level }
    layout = $r.layout
    password = $r.password
  }
}
$csvRows | Export-Csv -Path $csvPath -NoTypeInformation -Encoding utf8

$values = foreach ($r in $rows) {
  $parts = @(
    (Sql-Uuid $r.id),
    (Sql-Ts $r.created_at),
    (Sql-Ts $r.update_at),
    (Sql-Str $r.name),
    (Sql-Str $r.team),
    (Sql-Str $r.color),
    (Sql-Str $r.email),
    (Sql-Str $r.create_by),
    (Sql-Str $r.update_by),
    (Sql-Str $r.user_role),
    (Sql-Str $r.location),
    (Sql-Str $r.image),
    (Sql-Str $r.full_name),
    (Sql-Str $r.position),
    (Sql-Uuid $r.manager_id),
    (Sql-Int $r.level),
    (Sql-Str $r.layout),
    (Sql-Str $r.password)
  )
  "  (" + ($parts -join ", ") + ")"
}

$sql = @"
-- Seed APEX_User (safe for SQL Editor). Requires APEX_User + APEX_Role already created.
insert into public."APEX_User" (
  id, created_at, update_at, name, team, color, email, create_by, update_by,
  user_role, location, image, full_name, position, manager_id, level, layout, password
) values
$($values -join ",`n")
on conflict (id) do update set
  created_at = excluded.created_at,
  update_at = excluded.update_at,
  name = excluded.name,
  team = excluded.team,
  color = excluded.color,
  email = excluded.email,
  create_by = excluded.create_by,
  update_by = excluded.update_by,
  user_role = excluded.user_role,
  location = excluded.location,
  image = excluded.image,
  full_name = excluded.full_name,
  position = excluded.position,
  manager_id = excluded.manager_id,
  level = excluded.level,
  layout = excluded.layout,
  password = excluded.password;

insert into public."APEX_User_Role" (user_id, role_id)
select u.id, r.id
from public."APEX_User" u
join public."APEX_Role" r
  on r.code = case lower(trim(u.user_role))
    when 'user' then 'user'
    when 'leader' then 'leader'
    when 'admin' then 'admin'
    when 'adminapp' then 'admin_app'
    else 'user'
  end
where u.user_role is not null
  and trim(u.user_role) <> ''
on conflict (user_id, role_id) do nothing;
"@

Set-Content -Path (Join-Path $root "APEX_User_seed.sql") -Value $sql -Encoding utf8
Write-Output "rows=$($rows.Count)"
Write-Output $csvPath
