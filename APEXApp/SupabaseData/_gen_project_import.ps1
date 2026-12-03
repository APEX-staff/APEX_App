$ErrorActionPreference = "Stop"
$root = "D:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEXApp\SupabaseData"
$source = Join-Path $root "NMK_Project_rows.csv"
$rowsPath = Join-Path $root "APEX_Project_rows.csv"
Copy-Item -Path $source -Destination $rowsPath -Force
$rows = Import-Csv -Path $rowsPath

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

$csvPath = Join-Path $root "APEX_Project_import.csv"
$csvRows = foreach ($r in $rows) {
  [pscustomobject]@{
    id = $r.id.Trim()
    created_at = Convert-Ts $r.created_at
    update_at = Convert-Ts $r.update_at
    name = $r.name
    key = $r.key
    color = $r.color
    create_by = $r.create_by
    update_by = $r.update_by
    description = $r.description
    image = $r.image
    revit_version = $r.revit_version
    layout = $r.layout
  }
}
$csvRows | Export-Csv -Path $csvPath -NoTypeInformation -Encoding utf8

$values = foreach ($r in $rows) {
  $parts = @(
    (Sql-Uuid $r.id),
    (Sql-Ts $r.created_at),
    (Sql-Ts $r.update_at),
    (Sql-Str $r.name),
    (Sql-Str $r.key),
    (Sql-Str $r.color),
    (Sql-Str $r.create_by),
    (Sql-Str $r.update_by),
    (Sql-Str $r.description),
    (Sql-Str $r.image),
    (Sql-Str $r.revit_version),
    (Sql-Str $r.layout)
  )
  "  (" + ($parts -join ", ") + ")"
}

$sql = @"
-- Seed APEX_Project (safe for SQL Editor). Requires APEX_Project already created.
insert into public."APEX_Project" (
  id, created_at, update_at, name, key, color, create_by, update_by,
  description, image, revit_version, layout
) values
$($values -join ",`n")
on conflict (id) do update set
  created_at = excluded.created_at,
  update_at = excluded.update_at,
  name = excluded.name,
  key = excluded.key,
  color = excluded.color,
  create_by = excluded.create_by,
  update_by = excluded.update_by,
  description = excluded.description,
  image = excluded.image,
  revit_version = excluded.revit_version,
  layout = excluded.layout;
"@

Set-Content -Path (Join-Path $root "APEX_Project_seed.sql") -Value $sql -Encoding utf8
Write-Output "rows=$($rows.Count)"
Write-Output $csvPath
