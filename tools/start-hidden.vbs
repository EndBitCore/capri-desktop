Option Explicit
Dim sh, fs, project, log, command, result, q
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
project = fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = project
q = Chr(34)
log = sh.ExpandEnvironmentStrings("%TEMP%") & "\capri-startup.log"
command = "cmd.exe /d /s /c " & q & q & project & "\Start Capri.cmd" & q & " --background > " & q & log & q & " 2>&1" & q
result = sh.Run(command, 0, True)
If result <> 0 Then MsgBox "Capri could not start. Details: " & log, vbExclamation, "Capri"
