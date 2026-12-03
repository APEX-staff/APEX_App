Function InstallAPEX()
  InstallAPEX = DoInstall()
End Function

Function InstallAPEXExec()
  InstallAPEXExec = DoInstall()
End Function

Function DoInstall()
  On Error Resume Next
  Dim sh, fso, src, dest, code, exe, q
  Set sh = CreateObject("WScript.Shell")
  Set fso = CreateObject("Scripting.FileSystemObject")
  q = Chr(34)
  src = "Z:\00. TOOLS\00.APEX App\APEXTest"
  dest = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\APEXTest"
  exe = dest & "\APEXTest.exe"
  If Not fso.FolderExists(src) Then
    MsgBox "Cannot find the APEXTest folder:" & vbCrLf & src, 48, "APEXTest"
    DoInstall = 3
    Exit Function
  End If
  If Not fso.FileExists(src & "\APEXTest.exe") Then
    MsgBox "APEXTest.exe is not in:" & vbCrLf & src, 48, "APEXTest"
    DoInstall = 3
    Exit Function
  End If
  sh.Run "taskkill /F /IM APEXTest.exe", 0, True
  MkDir fso, dest
  code = sh.Run("robocopy " & q & src & q & " " & q & dest & q & " /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP", 0, True)
  If code >= 8 Then
    MsgBox "Copy failed from:" & vbCrLf & src, 48, "APEXTest"
    DoInstall = 3
    Exit Function
  End If
  MakeLink sh, ShellFolder(sh, "Startup") & "\APEXTest.lnk", exe, dest, "--background", 7
  MakeLink sh, sh.ExpandEnvironmentStrings("%APPDATA%") & "\Microsoft\Windows\Start Menu\Programs\Startup\APEXTest.lnk", exe, dest, "--background", 7
  MakeLink sh, ShellFolder(sh, "Desktop") & "\APEXTest.lnk", exe, dest, "", 1
  MakeLink sh, sh.ExpandEnvironmentStrings("%USERPROFILE%") & "\Desktop\APEXTest.lnk", exe, dest, "", 1
  sh.Run q & exe & q & " --background", 1, False
  MsgBox "APEXTest is installed.", 64, "APEXTest"
  DoInstall = 1
End Function

Sub MkDir(fso, path)
  If fso.FolderExists(path) Then Exit Sub
  Dim parent
  parent = fso.GetParentFolderName(path)
  If Len(parent) > 0 Then MkDir fso, parent
  fso.CreateFolder path
End Sub

Function ShellFolder(sh, name)
  On Error Resume Next
  Dim path
  path = sh.RegRead("HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders\" & name)
  If Len(path) = 0 Then
    path = sh.RegRead("HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders\" & name)
    ShellFolder = path
    Exit Function
  End If
  ShellFolder = sh.ExpandEnvironmentStrings(path)
End Function

Sub MakeLink(sh, path, exe, workDir, args, style)
  On Error Resume Next
  If Len(path) < 4 Then Exit Sub
  Dim link
  Set link = sh.CreateShortcut(path)
  link.TargetPath = exe
  link.Arguments = args
  link.WorkingDirectory = workDir
  link.WindowStyle = style
  link.Description = "APEXTest"
  link.Save
End Sub
