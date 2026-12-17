param([switch]$Package,[switch]$Offline)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!$Offline -and (Get-Command git -ErrorAction SilentlyContinue) -and (Test-Path '..\.git')) {
    if ((git branch --show-current) -eq 'overkill-ue5' -and (git remote get-url origin) -match '[:/]szilagyi93/draum-test(\.git)?$') {
        git pull --ff-only origin overkill-ue5
        if ($LASTEXITCODE) { throw 'Update failed. Check local changes or use OVERKILL.bat -Offline.' }
    }
}
$reg = Get-ItemProperty 'HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.6' -ErrorAction SilentlyContinue
$ue = @($env:UE_ROOT, $reg.InstalledDirectory, "$env:ProgramFiles\Epic Games\UE_5.6") |
    Where-Object { $_ -and (Test-Path "$_\Engine\Build\BatchFiles\Build.bat") } | Select-Object -First 1
if (!$ue) { throw 'Install Unreal Engine 5.6 and Visual Studio 2022 Game development with C++ (Windows SDK). For custom paths set UE_ROOT.' }
$bin = "$ue\Engine\Binaries\Win64"
$tools = "$ue\Engine\Build\BatchFiles"
$project = "$PSScriptRoot\Overkill.uproject"
& "$tools\Build.bat" OverkillEditor Win64 Development "-Project=$project" -WaitMutex
if ($LASTEXITCODE) { throw 'Editor module build failed.' }
$materials = @('Shell','Wet','Tube','Core') | ForEach-Object { "$PSScriptRoot\Content\Club\$_.uasset" }
if ($materials | Where-Object { !(Test-Path $_) }) {
    $scriptArg = '-script="' + "$PSScriptRoot\MakeMaterials.py" + '"'
    & "$bin\UnrealEditor-Cmd.exe" $project -run=pythonscript $scriptArg -unattended -nop4 -NullRHI -stdout -FullStdOutLogOutput
    if ($LASTEXITCODE -or ($materials | Where-Object { !(Test-Path $_) })) { throw 'Material creation failed. Check Saved\Logs.' }
}
if ($Package) {
    & "$tools\RunUAT.bat" BuildCookRun "-project=$project" -noP4 -platform=Win64 -clientconfig=Development -build -cook -stage -pak -archive "-archivedirectory=$PSScriptRoot\Archive" -unattended
    if ($LASTEXITCODE) { throw 'Packaging failed.' }
    $exe = Get-ChildItem "$PSScriptRoot\Archive" -Recurse -Filter Overkill.exe | Sort-Object { $_.FullName.Length } | Select-Object -First 1
    if (!$exe) { throw 'Missing packaged executable.' }
    Start-Process -FilePath $exe.FullName -WorkingDirectory $exe.DirectoryName
} else {
    Start-Process -FilePath "$bin\UnrealEditor.exe" -ArgumentList ('"'+$project+'" -game -windowed -ResX=1600 -ResY=900 -NoSplash') -WorkingDirectory $PSScriptRoot
}
