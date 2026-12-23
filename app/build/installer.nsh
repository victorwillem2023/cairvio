; Before the program goes for good it takes its stop points and the `cairvio` command off the computer (src/engine/computer.ts):
; a stop point that can't find its command would hold every agent. A newer version going over an older one leaves them alone.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --leave'
  ${endIf}
!macroend
