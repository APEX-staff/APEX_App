Function RemoveAPEX()
  RemoveAPEX = DoRemove()
End Function

Function RemoveAPEXExec()
  RemoveAPEXExec = DoRemove()
End Function

Function DoRemove()
  On Error Resume Next
  Dim sh
  Set sh = CreateObject("WScript.Shell")
  sh.Run "taskkill /F /IM APEXTest.exe", 0, True
  DoRemove = 1
End Function
