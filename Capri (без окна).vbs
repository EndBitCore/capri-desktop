' Start the dependency checks and Capri without a console window.
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.Run "wscript.exe """ & dir & "\tools\start-hidden.vbs""", 0, False
