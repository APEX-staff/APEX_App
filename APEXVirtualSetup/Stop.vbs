Function StopAPEXTest()
  On Error Resume Next
  Dim sh
  Set sh = CreateObject("WScript.Shell")
  sh.Run "taskkill /F /IM APEXTest.exe", 0, True
  StopAPEXTest = 1
End Function
