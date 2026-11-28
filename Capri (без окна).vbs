' Starts Capri with no console window at all (after the first run of "Start Capri.cmd" installed everything).
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
If Not CreateObject("Scripting.FileSystemObject").FileExists(dir & "\node_modules\electron\dist\electron.exe") Then
  sh.Run """" & dir & "\Start Capri.cmd""", 1, False
Else
  sh.Run """" & dir & "\node_modules\electron\dist\electron.exe"" """ & dir & """", 0, False
End If
