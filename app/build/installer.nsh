; Before the program goes for good it takes its stop points and the `cairvio` command off the computer (src/engine/computer.ts):
; a stop point that can't find its command would hold every agent. A newer version going over an older one leaves them alone.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --leave'
  ${endIf}
!macroend

; An update leaves the shortcut in the Start menu as it is, and the installer opens Cairvio through it. One that points somewhere else
; (Electron writes it too, at the first notice of any packaged copy: src/main/alone.ts) would open the wrong program. So it is written again.
!macro customInstall
  ${if} ${FileExists} "$newStartMenuLink"
  ${orIfNot} ${isUpdated}
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${endIf}
  StrCpy $launchLink "$appExe"
!macroend
