!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!addplugindir /x86-unicode "${__FILEDIR__}\native"

Var CapriDialog
Var CapriChoice
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro CapriShow Mode
  CapriUI::Show /NOUNLOAD "$CapriDialog" "${Mode}" "${VERSION}" "$INSTDIR" "$APPDATA\capri-desktop$\r$\n$APPDATA\Capri"
!macroend

!macro CapriPage Mode
  nsDialogs::Create 1018
  Pop $CapriDialog
  ${If} $CapriDialog == error
    MessageBox MB_ICONSTOP "Не удалось открыть мастер Capri."
    Quit
  ${EndIf}
  GetDlgItem $0 $HWNDPARENT 3
  EnableWindow $0 0
  !insertmacro CapriShow "${Mode}"
  nsDialogs::Show
!macroend

; Keep the NSIS installation engine and read its actual progress control.
!macro CapriProgress Prefix Mode
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW ${Prefix}CapriProgress
  Function ${Prefix}CapriProgress
    SetAutoClose true
    FindWindow $CapriDialog "#32770" "" $HWNDPARENT
    !insertmacro CapriShow "${Mode}"
  FunctionEnd
!macroend

!macro customWelcomePage
  Page custom CapriWelcome CapriInstall
  Function CapriWelcome
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    ${If} $INSTDIR == ""
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Capri"
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      !insertmacro CapriPage "repair"
    ${Else}
      !insertmacro CapriPage "install"
    ${EndIf}
  FunctionEnd
  Function CapriInstall
    CapriUI::Choice /NOUNLOAD
    Pop $CapriChoice
    ${If} $CapriChoice == "remove"
      ClearErrors
      ExecShell "open" "$INSTDIR\${UNINSTALL_FILENAME}" "/currentuser"
      ${If} ${Errors}
        MessageBox MB_ICONSTOP "Не удалось запустить удаление Capri."
        Abort
      ${EndIf}
      Quit
    ${EndIf}
  FunctionEnd
  !insertmacro CapriProgress "" "installing"
!macroend

!macro customFinishPage
  Page custom CapriDone CapriFinish
  Function CapriDone
    !insertmacro CapriPage "done"
  FunctionEnd
  Function CapriFinish
    CapriUI::Choice /NOUNLOAD
    Pop $CapriChoice
    ${If} $CapriChoice == "launch"
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
    ${EndIf}
  FunctionEnd
!macroend

!macro customUnWelcomePage
  UninstPage custom un.CapriWelcome un.CapriConfirm
  Function un.CapriWelcome
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    !insertmacro CapriPage "uninstall"
  FunctionEnd
  Function un.CapriConfirm
    CapriUI::Choice /NOUNLOAD
    Pop $CapriChoice
    ${If} $CapriChoice != "keep"
    ${AndIf} $CapriChoice != "erase"
      Abort
    ${EndIf}
  FunctionEnd
  !insertmacro CapriProgress "un." "removing"
!macroend

!macro customUninstallPage
  UninstPage custom un.CapriDone
  Function un.CapriDone
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    ${If} $CapriChoice == "erase"
      SetShellVarContext current
      ClearErrors
      RMDir /r "$APPDATA\capri-desktop"
      RMDir /r "$APPDATA\Capri"
      ${If} ${Errors}
        MessageBox MB_ICONEXCLAMATION "Часть данных осталась в AppData. Закройте программы, которые используют эти файлы."
      ${EndIf}
    ${EndIf}
    !insertmacro CapriPage "removed"
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_PRE un.CapriSkipFinish
  Function un.CapriSkipFinish
    Abort
  FunctionEnd
!macroend
