; Winlator/Wine sering salah mengira RV Launcher masih berjalan, jadi pemeriksaannya
; hanya dilewati di Wine. Di Windows asli pemeriksaan bawaan tetap dipakai.
!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  Push $0
  StrCpy $0 ""
  System::Call "ntdll::wine_get_version() t .r0 ? c"
  ${if} $0 == "error"
    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
  ${endIf}
  Pop $0
!macroend
