!macro customPageAfterChangeDir
  Page custom CapriConfirm
  Function CapriConfirm
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    nsDialogs::Create 1018
    Pop $0
    StrCpy $1 "Установить"
    StrCpy $2 ""
    ReadRegStr $3 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ${If} ${FileExists} "$3\Capri.exe"
    ${AndIf} $3 != ""
      ReadRegStr $2 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
      StrCpy $1 "Обновить"
      StrCpy $2 "Установленная версия  $2"
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$1 Capri ${VERSION}" "Проверьте версию и папку программы."
    ${NSD_CreateLabel} 0 8u 100% 14u "$2"
    ${NSD_CreateLabel} 0 26u 100% 14u "Версия установщика  ${VERSION}"
    ${NSD_CreateLabel} 0 50u 100% 36u "$INSTDIR"
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$1"
    nsDialogs::Show
  FunctionEnd
!macroend
