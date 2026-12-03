Function StartAPEXTest()
  On Error Resume Next
  Dim sh, exe, q
  Set sh = CreateObject("WScript.Shell")
  q = Chr(34)
  exe = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\APEXTest\APEXTest.exe"
  sh.Run q & exe & q & " --background", 1, False
  StartAPEXTest = 1
End Function
