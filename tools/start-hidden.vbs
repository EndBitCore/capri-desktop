Option Explicit
Dim sh, fs, project, entry
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
project = fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName))
entry = fs.BuildPath(project, "Start Capri.vbs")
sh.Run """" & WScript.FullName & """ """ & entry & """", 0, False
