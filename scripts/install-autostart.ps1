# One time: makes Windows start the LMS and the WhatsApp assistant by itself every time you sign in to this PC.
# Only for your own Windows account; no admin rights needed. Undo:  Unregister-ScheduledTask -TaskName 'Al Midrar LMS assistant'
$script = Join-Path $PSScriptRoot 'start-assistant.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'Al Midrar LMS assistant' -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Starts the Al Midrar LMS on port 3011 and its WhatsApp assistant.' -Force | Out-Null
Write-Output 'Done: the LMS and the WhatsApp assistant will start by themselves when you sign in.'
