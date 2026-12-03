# Shared CSV writer: empty cells are unquoted (Postgres NULL), never "".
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
