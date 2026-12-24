Option Explicit
Dim sh, fs, project, log, command, result, q, runtime
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
project = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = project
q = Chr(34)
log = fs.BuildPath(fs.GetSpecialFolder(2), "capri-startup-" & fs.GetTempName & ".log")
command = "cmd.exe /d /s /c " & q & q & project & "\Start Capri.cmd" & q & " --background --prepare-only > " & q & log & q & " 2>&1" & q
result = sh.Run(command, 0, True)
If result <> 0 Then
  MsgBox "Capri could not start (exit " & result & "). Details: " & log, vbExclamation, "Capri"
  WScript.Quit result
End If

runtime = project & "\node_modules\electron\dist\Capri.exe"
If Not fs.FileExists(runtime) Then runtime = project & "\node_modules\electron\dist\electron.exe"
On Error Resume Next
sh.Run q & runtime & q & " " & q & project & q, 1, False
If Err.Number <> 0 Then
  MsgBox "Capri could not start: " & Err.Description & ". Details: " & log, vbExclamation, "Capri"
  WScript.Quit 1
End If
If fs.FileExists(log) Then fs.DeleteFile log
