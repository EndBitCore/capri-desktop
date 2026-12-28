Option Explicit
Dim sh, fs, project, command, result, q, runtime
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
project = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = project
q = Chr(34)
runtime = fs.BuildPath(project, "node_modules\electron\dist\Capri.exe")

If Not RuntimeReady() Then
  ' Keep the bootstrap console hidden when started through the graphical launcher.
  command = "cmd.exe /d /s /c " & q & q & project & "\Start Capri.cmd" & q & " --background --prepare-only" & q
  result = sh.Run(command, 0, True)
  If result <> 0 Then
    MsgBox "Capri setup failed (exit " & result & "). Run Start Capri.cmd to retry.", vbExclamation, "Capri"
    WScript.Quit result
  End If
End If

If Not fs.FileExists(runtime) Then runtime = fs.BuildPath(project, "node_modules\electron\dist\electron.exe")
On Error Resume Next
sh.Run q & runtime & q & " " & q & project & q, 1, False
If Err.Number <> 0 Then
  MsgBox "Capri could not start: " & Err.Description, vbExclamation, "Capri"
  WScript.Quit 1
End If

Function RuntimeReady()
  Dim file, input, system, current, check
  RuntimeReady = False
  If Not fs.FileExists(runtime) Then Exit Function
  current = fs.GetFile(runtime).DateLastModified

  For Each input In Array("node_modules\electron\dist\electron.exe", "assets\icons\capri.ico", "scripts\capri-runtime.cjs")
    file = fs.BuildPath(project, input)
    If Not fs.FileExists(file) Then Exit Function
    If fs.GetFile(file).DateLastModified > current Then Exit Function
  Next

  check = "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File " & q & fs.BuildPath(project, "tools\check-bootstrap.ps1") & q
  If sh.Run(check, 0, True) <> 0 Then Exit Function

  system = fs.BuildPath(fs.GetSpecialFolder(0), "System32")
  If Not fs.FileExists(fs.BuildPath(system, "vcruntime140_1.dll")) Then Exit Function
  If Not fs.FileExists(fs.BuildPath(system, "msvcp140.dll")) Then Exit Function
  RuntimeReady = True
End Function
