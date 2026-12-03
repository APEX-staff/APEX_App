$ErrorActionPreference = "Stop"
$root = "D:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit\APEXApp\SupabaseData"
$source = Join-Path $root "NMK_Task_rows.csv"
Copy-Item -Path $source -Destination (Join-Path $root "APEX_Task_rows.csv") -Force
$rows = Import-Csv -Path $source

$emailToId = @{}
$userIds = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$userCsvPath = Join-Path $root "APEX_User_import.csv"
if (Test-Path $userCsvPath) {
  $users = Import-Csv -Path $userCsvPath
  foreach ($u in $users) {
    if (-not [string]::IsNullOrWhiteSpace($u.id)) {
      [void]$userIds.Add($u.id.Trim())
    }
    if (-not [string]::IsNullOrWhiteSpace($u.email) -and -not [string]::IsNullOrWhiteSpace($u.id)) {
      $emailToId[$u.email.Trim().ToLowerInvariant()] = $u.id.Trim()
    }
  }
}

$projectIds = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$projectCsvPath = Join-Path $root "APEX_Project_import.csv"
if (Test-Path $projectCsvPath) {
  foreach ($p in (Import-Csv -Path $projectCsvPath)) {
    if (-not [string]::IsNullOrWhiteSpace($p.id)) {
      [void]$projectIds.Add($p.id.Trim())
    }
  }
}

function Keep-Fk([string]$value, $set) {
  if ([string]::IsNullOrWhiteSpace($value)) { return $null }
  $t = $value.Trim()
  if ($set.Count -eq 0 -or $set.Contains($t)) { return $t }
  return $null
}

function Convert-Ts([string]$value) {
  if ([string]::IsNullOrWhiteSpace($value)) { return $null }
  if ($value.StartsWith("0001-01-01")) { return $null }
  $value = $value.Replace(" ", "T")
  if ($value.EndsWith("+00")) { return $value.Substring(0, $value.Length - 3) + "Z" }
  if ($value.EndsWith("+00:00")) { return $value.Substring(0, $value.Length - 6) + "Z" }
  return $value
}

function Coalesce-Ts([string[]]$values) {
  foreach ($v in $values) {
    $t = Convert-Ts $v
    if ($null -ne $t) { return $t }
  }
  return "2020-01-01T00:00:00Z"
}

function Sql-TsReq($iso) {
  return (Sql-Str $iso) + "::timestamptz"
}

function Sql-Str($value) {
  if ($null -eq $value -or [string]::IsNullOrWhiteSpace([string]$value)) { return "null" }
  return "'" + ([string]$value -replace "'", "''") + "'"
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

function Sql-Num($value) {
  if ($null -eq $value) { return "null" }
  if ($value -is [string] -and [string]::IsNullOrWhiteSpace($value)) { return "null" }
  return ([string]$value)
}

function Csv-Escape($value) {
  if ($null -eq $value) { return "" }
  $s = [string]$value
  if ($s.Length -eq 0) { return "" }
  if ($s.Contains('"') -or $s.Contains(',') -or $s.Contains("`n") -or $s.Contains("`r")) {
    return '"' + ($s.Replace('"', '""')) + '"'
  }
  return $s
}

function Write-NullFriendlyCsv($path, $rows, $headers) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  $sw = New-Object System.IO.StreamWriter($path, $false, $utf8)
  try {
    $sw.WriteLine(($headers | ForEach-Object { Csv-Escape $_ }) -join ",")
    foreach ($row in @($rows)) {
      $vals = foreach ($h in $headers) { Csv-Escape $row.$h }
      $sw.WriteLine(($vals -join ","))
    }
  } finally {
    $sw.Close()
  }
}

function Map-Status([string]$old) {
  switch ($old.Trim()) {
    "0" { return 0 }
    "1" { return $null }
    "2" { return $null }
    "3" { return 1 }
    "4" { return 3 }
    "5" { return 4 }
    "6" { return 2 }
    "7" { return 1 }
    "10" { return 5 }
    default { return 1 }
  }
}

function Hours-Between([string]$startIso, [string]$endIso) {
  if ([string]::IsNullOrWhiteSpace($startIso) -or [string]::IsNullOrWhiteSpace($endIso)) { return $null }
  try {
    $a = [datetimeoffset]::Parse($startIso)
    $b = [datetimeoffset]::Parse($endIso)
    $h = [math]::Round(($b - $a).TotalHours, 4)
    if ($h -lt 0) { return $null }
    return $h
  } catch {
    return $null
  }
}

$keptIds = [System.Collections.Generic.HashSet[string]]::new()
$mapped = foreach ($r in $rows) {
  $st = Map-Status $r.status
  if ($null -eq $st) { continue }
  $id = $r.id.Trim()
  [void]$keptIds.Add($id)
  $plannedStart = Convert-Ts $r.date_start
  $plannedEnd = Convert-Ts $r.date_end
  $started = Convert-Ts $r.date_started
  $completed = Convert-Ts $r.date_complete
  $checked = Convert-Ts $r.date_checked
  $seen = $null
  if ($r.status.Trim() -eq "7") { $seen = Convert-Ts $r.date_accepted }
  $byId = $null
  if (-not [string]::IsNullOrWhiteSpace($r.create_by)) {
    $key = $r.create_by.Trim().ToLowerInvariant()
    if ($emailToId.ContainsKey($key)) { $byId = $emailToId[$key] }
  }
  $hoursPlanned = Hours-Between $plannedStart $plannedEnd
  $hoursComplete = $null
  if ($st -eq 0) { $hoursComplete = Hours-Between $started $completed }
  $createdAt = Coalesce-Ts @($r.created_at, $r.update_at, $r.date_start, $r.date_started)
  $updateAt = Coalesce-Ts @($r.update_at, $createdAt)
  [pscustomobject]@{
    Raw = $r
    Id = $id
    Status = $st
    CreatedAt = $createdAt
    UpdateAt = $updateAt
    PlannedStart = $plannedStart
    PlannedEnd = $plannedEnd
    StartedAt = $started
    CompletedAt = $completed
    CheckedAt = $checked
    SeenAt = $seen
    AssignedById = Keep-Fk $byId $userIds
    HoursPlanned = $hoursPlanned
    HoursComplete = $hoursComplete
  }
}

$mapped = @($mapped)
$byId = @{}
foreach ($m in $mapped) { $byId[$m.Id] = $m }
$depthMemo = @{}
function Get-TaskDepth([string]$id) {
  if ($depthMemo.ContainsKey($id)) { return [int]$depthMemo[$id] }
  $depthMemo[$id] = 0
  $node = $byId[$id]
  if ($null -eq $node) { return 0 }
  $p = $node.Raw.parent_id
  if ([string]::IsNullOrWhiteSpace($p)) {
    $depthMemo[$id] = 0
    return 0
  }
  $parentKey = $p.Trim()
  if (-not $keptIds.Contains($parentKey) -or $parentKey -eq $id) {
    $depthMemo[$id] = 0
    return 0
  }
  $d = 1 + (Get-TaskDepth $parentKey)
  $depthMemo[$id] = $d
  return $d
}
$mapped = @($mapped | Sort-Object { Get-TaskDepth $_.Id }, Id)

$taskCsv = foreach ($m in $mapped) {
  $r = $m.Raw
  $parent = $r.parent_id
  if ([string]::IsNullOrWhiteSpace($parent) -or -not $keptIds.Contains($parent.Trim())) { $parent = $null }
  else { $parent = $parent.Trim() }
  $co = if ([string]$r.is_onlychecked -match "^(True|true|1)$") { "true" } else { "false" }
  $toId = Keep-Fk $r.user_id $userIds
  $proj = Keep-Fk $r.project_id $projectIds
  [pscustomobject]@{
    id = $m.Id
    created_at = $m.CreatedAt
    update_at = $m.UpdateAt
    name = $r.name
    detail = $r.detail
    folder = $r.folder
    project_id = $proj
    parent_id = $parent
    assigned_to_id = $toId
    assigned_by_id = $m.AssignedById
    create_by = $r.create_by
    update_by = $r.update_by
    status = $m.Status
    check_only = $co
    area = $r.area
    planned_start = $m.PlannedStart
    planned_end = $m.PlannedEnd
    started_at = $m.StartedAt
    checked_at = $m.CheckedAt
    completed_at = $m.CompletedAt
    seen_at = $m.SeenAt
    hours_planned = $m.HoursPlanned
    hours_complete = $m.HoursComplete
    layout = $null
  }
}

$taskHeaders = @(
  "id","created_at","update_at","name","detail","folder","project_id","parent_id",
  "assigned_to_id","assigned_by_id","create_by","update_by","status","check_only","area",
  "planned_start","planned_end","started_at","checked_at","completed_at","seen_at",
  "hours_planned","hours_complete","layout"
)
Write-NullFriendlyCsv (Join-Path $root "APEX_Task_import.csv") $taskCsv $taskHeaders

$holds = [System.Collections.Generic.List[object]]::new()
$files = [System.Collections.Generic.List[object]]::new()
foreach ($m in $mapped) {
  $r = $m.Raw
  $interrupted = [string]$r.is_interrupted -match "^(True|true|1)$"
  if ($m.Status -eq 5 -or $interrupted) {
    $hs = $m.StartedAt
    if ([string]::IsNullOrWhiteSpace($hs)) { $hs = Convert-Ts $r.created_at }
    if ([string]::IsNullOrWhiteSpace($hs)) { $hs = $m.PlannedStart }
    $he = $null
    if ($m.Status -ne 5) { $he = $m.CompletedAt }
    $holds.Add([pscustomobject]@{
      id = [guid]::NewGuid().ToString()
      task_id = $m.Id
      caused_by_task_id = $null
      status = 5
      start = $hs
      end = $he
    })
  }
  $json = $r.file_attach
  if (-not [string]::IsNullOrWhiteSpace($json) -and $json.Trim() -notin @("[]", "")) {
    try {
      $arr = $json | ConvertFrom-Json
      foreach ($f in @($arr)) {
        $files.Add([pscustomobject]@{
          id = [guid]::NewGuid().ToString()
          task_id = $m.Id
          file_name = $f.Name
          storage_key = $f.Id
        })
      }
    } catch { }
  }
}

Write-NullFriendlyCsv (Join-Path $root "APEX_Task_Hold_import.csv") $holds @("id","task_id","caused_by_task_id","status","start","end")
Write-NullFriendlyCsv (Join-Path $root "APEX_Task_File_import.csv") $files @("id","task_id","file_name","storage_key")

$taskValues = foreach ($m in $mapped) {
  $r = $m.Raw
  $parent = $r.parent_id
  if ([string]::IsNullOrWhiteSpace($parent) -or -not $keptIds.Contains($parent.Trim())) { $parent = $null }
  $co = if ([string]$r.is_onlychecked -match "^(True|true|1)$") { "true" } else { "false" }
  $parts = @(
    (Sql-Uuid $m.Id),
    (Sql-TsReq $m.CreatedAt),
    (Sql-TsReq $m.UpdateAt),
    (Sql-Str $r.name),
    (Sql-Str $r.detail),
    (Sql-Str $r.folder),
    (Sql-Uuid (Keep-Fk $r.project_id $projectIds)),
    "null",
    (Sql-Uuid (Keep-Fk $r.user_id $userIds)),
    (Sql-Uuid $m.AssignedById),
    (Sql-Str $r.create_by),
    (Sql-Str $r.update_by),
    ([string]$m.Status),
    $co,
    (Sql-Num $r.area),
    (Sql-Ts $r.date_start),
    (Sql-Ts $r.date_end),
    (Sql-Ts $r.date_started),
    (Sql-Ts $r.date_checked),
    (Sql-Ts $r.date_complete),
    $(if ($null -eq $m.SeenAt) { "null" } else { (Sql-Str $m.SeenAt) + "::timestamptz" }),
    (Sql-Num $m.HoursPlanned),
    (Sql-Num $m.HoursComplete),
    "null"
  )
  "  (" + ($parts -join ", ") + ")"
}

$insertHead = @"
-- Seed APEX_Task. Requires APEX_Task + APEX_User + APEX_Project.
insert into public."APEX_Task" (
  id, created_at, update_at, name, detail, folder, project_id, parent_id,
  assigned_to_id, assigned_by_id, create_by, update_by, status, check_only, area,
  planned_start, planned_end, started_at, checked_at, completed_at, seen_at,
  hours_planned, hours_complete, layout
) values
"@
$insertTail = @"

on conflict (id) do update set
  created_at = excluded.created_at,
  update_at = excluded.update_at,
  name = excluded.name,
  detail = excluded.detail,
  folder = excluded.folder,
  project_id = excluded.project_id,
  assigned_to_id = excluded.assigned_to_id,
  assigned_by_id = excluded.assigned_by_id,
  create_by = excluded.create_by,
  update_by = excluded.update_by,
  status = excluded.status,
  check_only = excluded.check_only,
  area = excluded.area,
  planned_start = excluded.planned_start,
  planned_end = excluded.planned_end,
  started_at = excluded.started_at,
  checked_at = excluded.checked_at,
  completed_at = excluded.completed_at,
  seen_at = excluded.seen_at,
  hours_planned = excluded.hours_planned,
  hours_complete = excluded.hours_complete,
  layout = excluded.layout;
"@

$chunkSize = 150
$chunkDir = Join-Path $root "APEX_Task_seed"
if (Test-Path $chunkDir) { Remove-Item $chunkDir -Recurse -Force }
New-Item -ItemType Directory -Path $chunkDir | Out-Null
$list = @($taskValues)
$part = 0
for ($i = 0; $i -lt $list.Count; $i += $chunkSize) {
  $part++
  $end = [Math]::Min($i + $chunkSize, $list.Count) - 1
  $slice = $list[$i..$end]
  $name = "APEX_Task_seed_{0:D2}.sql" -f $part
  Set-Content -Path (Join-Path $chunkDir $name) -Value ($insertHead + ($slice -join ",`n") + $insertTail) -Encoding utf8
}

$parentUpdates = foreach ($m in $mapped) {
  $parent = $m.Raw.parent_id
  if ([string]::IsNullOrWhiteSpace($parent) -or -not $keptIds.Contains($parent.Trim())) { continue }
  "update public.`"APEX_Task`" set parent_id = " + (Sql-Uuid $parent.Trim()) + " where id = " + (Sql-Uuid $m.Id) + ";"
}
if (@($parentUpdates).Count -gt 0) {
  $plink = @($parentUpdates)
  $ppart = 0
  for ($i = 0; $i -lt $plink.Count; $i += 400) {
    $ppart++
    $end = [Math]::Min($i + 400, $plink.Count) - 1
    $slice = $plink[$i..$end]
    $name = "APEX_Task_parent_{0:D2}.sql" -f $ppart
    Set-Content -Path (Join-Path $chunkDir $name) -Value ($slice -join "`n") -Encoding utf8
  }
}

$holdValues = foreach ($h in $holds) {
  $endSql = if ([string]::IsNullOrWhiteSpace($h.end)) { "null" } else { (Sql-Str $h.end) + "::timestamptz" }
  $cause = if ([string]::IsNullOrWhiteSpace($h.caused_by_task_id)) { "null" } else { (Sql-Uuid $h.caused_by_task_id) }
  "  (" + ((Sql-Uuid $h.id) + ", " + (Sql-Uuid $h.task_id) + ", " + $cause + ", 5, " + (Sql-Str $h.start) + "::timestamptz, " + $endSql) + ")"
}

$fileValues = foreach ($f in $files) {
  "  (" + ((Sql-Uuid $f.id) + ", " + (Sql-Uuid $f.task_id) + ", " + (Sql-Str $f.file_name) + ", " + (Sql-Str $f.storage_key)) + ")"
}

if ($holds.Count -gt 0) {
  $holdSql = @"
insert into public."APEX_Task_Hold" (id, task_id, caused_by_task_id, status, start, "end") values
$($holdValues -join ",`n")
on conflict (id) do nothing;
"@
  Set-Content -Path (Join-Path $chunkDir "APEX_Task_Hold_seed.sql") -Value $holdSql -Encoding utf8
}

if ($files.Count -gt 0) {
  $fileList = @($fileValues)
  $fpart = 0
  $fileHead = "insert into public.`"APEX_Task_File`" (id, task_id, file_name, storage_key) values`n"
  $fileTail = "`non conflict (id) do nothing;`n"
  for ($i = 0; $i -lt $fileList.Count; $i += $chunkSize) {
    $fpart++
    $end = [Math]::Min($i + $chunkSize, $fileList.Count) - 1
    $slice = $fileList[$i..$end]
    $name = "APEX_Task_File_seed_{0:D2}.sql" -f $fpart
    Set-Content -Path (Join-Path $chunkDir $name) -Value ($fileHead + ($slice -join ",`n") + $fileTail) -Encoding utf8
  }
}

$readme = @"
-- Chay lan luot (SQL Editor), dung copy ca file APEX_Task_seed.sql cu (qua lon).
-- 1) APEX_Task_seed_01.sql ... het cac file task (parent_id de null)
-- 2) APEX_Task_parent_01.sql ... gan parent sau khi tat ca task da co
-- 3) APEX_Task_Hold_seed.sql neu co
-- 4) APEX_Task_File_seed_01.sql ...
"@
Set-Content -Path (Join-Path $chunkDir "README.txt") -Value $readme -Encoding utf8

# No single giant seed file (SQL Editor rejects it).
$legacy = Join-Path $root "APEX_Task_seed.sql"
if (Test-Path $legacy) { Remove-Item $legacy -Force }

Write-Output "tasks=$($mapped.Count) skipped_draft=$(( $rows.Count - $mapped.Count )) holds=$($holds.Count) files=$($files.Count) sql_task_parts=$part"
