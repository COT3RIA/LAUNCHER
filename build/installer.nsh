!ifndef BUILD_UNINSTALLER
Var signatureUI
!macro customInit
  ${IfNot} ${Silent}
    InitPluginsDir
    File /oname=$PLUGINSDIR\Signature.exe "${BUILD_RESOURCES_DIR}\Signature.exe"
    ClearErrors
    ExecWait '"$PLUGINSDIR\Signature.exe" choose "$INSTDIR"' $0
    IfErrors uiFailed
    StrCmp $0 2 uiCancel
    StrCmp $0 0 0 uiFailed
    ReadINIStr $1 "$PLUGINSDIR\choice.ini" "Setup" "Directory"
    StrCmp $1 "" uiFailed
    StrCpy $INSTDIR "$1"
    StrCpy $signatureUI "1"
    SetSilent silent
    Goto uiReady
    uiFailed:
      MessageBox MB_ICONSTOP|MB_OK "COTERIA HUB: unable to open the setup window."
    uiCancel:
      SetErrorLevel 1
      Quit
    uiReady:
  ${EndIf}
!macroend

; Restore interactive prompts after skipping the default banner.
!include "getProcessInfo.nsh"
Var pid
!macro customCheckAppRunning
  ${If} $signatureUI == "1"
    SetSilent normal
  ${EndIf}
  !insertmacro _CHECK_APP_RUNNING
  ${If} $signatureUI == "1"
    System::Call 'kernel32::GetCurrentProcessId() i.r0'
    ClearErrors
    Exec '"$PLUGINSDIR\Signature.exe" progress "$INSTDIR" $0'
    IfErrors 0 +3
      MessageBox MB_ICONSTOP|MB_OK "COTERIA HUB: unable to display progress."
      Abort
  ${EndIf}
!macroend

!macro customInstall
  ${If} $signatureUI == "1"
    WriteINIStr "$PLUGINSDIR\status.ini" "Setup" "Complete" "1"
    StrCpy $0 0
    ${Do}
      ${If} ${FileExists} "$PLUGINSDIR\closed"
        ${ExitDo}
      ${EndIf}
      Sleep 50
      IntOp $0 $0 + 1
    ${LoopUntil} $0 >= 80
    ; electron-builder already handles explicit --force-run.
    ${IfNot} ${isForceRun}
      SetOutPath "$INSTDIR"
      launchHub:
        ClearErrors
        ${If} ${isUpdated}
          Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --updated'
        ${Else}
          Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
        ${EndIf}
        ${If} ${Errors}
          MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Не удалось запустить $INSTDIR\${APP_EXECUTABLE_FILENAME}. Попробовать ещё раз?" IDRETRY launchHub
        ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
!endif
