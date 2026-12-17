param([switch]$Package,[switch]$Offline,[switch]$Check)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!$Offline -and (Get-Command git -ErrorAction SilentlyContinue) -and (Test-Path '..\.git')) {
    if ((git branch --show-current) -eq 'overkill-ue5' -and (git remote get-url origin) -match '[:/]szilagyi93/draum-test(\.git)?$') {
        git pull --ff-only origin overkill-ue5
        if ($LASTEXITCODE) { throw 'Update failed. Check local changes or use OVERKILL.bat -Offline.' }
    }
}
$reg = Get-ItemProperty 'HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.6' -ErrorAction SilentlyContinue
$roots = @($env:UE_ROOT, $reg.InstalledDirectory, "$env:ProgramFiles\Epic Games\UE_5.6")
$cache = "$PSScriptRoot\Saved\UE56.path"
foreach ($editor in (Get-Process -Name UnrealEditor -ErrorAction SilentlyContinue)) {
    if ($editor.Path -match '^(.*)\\Engine\\Binaries\\Win64\\UnrealEditor\.exe"$env:ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat"
if (Test-Path -LiteralPath $list) {
    try {
        $apps = (Get-Content -LiteralPath $list -Raw -Encoding UTF8 | ConvertFrom-Json).InstallationList
        foreach ($app in $apps) {
            if ($app.AppName -like 'UE_*' -or $app.AppName -like '*UnrealEngine*') {
                Write-Host "Epic: $($app.AppName) - $($app.InstallLocation)"
                $roots += $app.InstallLocation
            }
        }
    } catch { Write-Warning "Nem olvashato: $list" }
}
foreach ($disk in [IO.DriveInfo]::GetDrives()) {
    if ($disk.DriveType -eq 'Fixed' -and $disk.IsReady) {
        foreach ($dir in 'Epic Games','Program Files\Epic Games','Games\Epic Games','Games','UnrealEngine','') {
            foreach ($folder in 'UE_5.6','UE_5.6.1','Unreal Engine 5.6.1') {
                $roots += "$($disk.Name)$dir\$folder"
            }
        }
    }
}
$ue = $null
foreach ($root in ($roots | Where-Object { $_ } | Select-Object -Unique)) {
    if (!(Test-Path -LiteralPath "$root\Engine\Build\BatchFiles\Build.bat" -PathType Leaf)) { continue }
    try { $v = Get-Content -LiteralPath "$root\Engine\Build\Build.version" -Raw | ConvertFrom-Json }
    catch { Write-Warning "Hianyzo Build.version: $root"; continue }
    if ($v.MajorVersion -ne 5 -or $v.MinorVersion -ne 6) { Write-Warning "Eltero UE verzio: $root"; continue }
    if (!(Test-Path -LiteralPath "$root\Engine\Binaries\Win64\UnrealEditor.exe") -or
        !(Test-Path -LiteralPath "$root\Engine\Binaries\Win64\UnrealEditor-Cmd.exe")) {
        Write-Warning "Hianyos editor: $root"; continue
    }
    $ue = $root
    break
}
$vswhere = [Environment]::GetFolderPath('ProgramFilesX86') + '\Microsoft Visual Studio\Installer\vswhere.exe'
$vs = $null
if (Test-Path -LiteralPath $vswhere) {
    $vs = & $vswhere -products '*' -version '[17.8,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -latest -property installationPath
}
if ($vs) { Write-Host "VS 2022 C++: $vs" }
else { Write-Warning 'VS 2022 C++ nem talalhato. Visual Studio Installer > Game development with C++ (MSVC v143).' }
$kits = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots' -ErrorAction SilentlyContinue).KitsRoot10
$sdk = $null
if ($kits) {
    $sdk = Get-ChildItem "$kits\Include" -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^10\.0\.\d+\.\d+$' -and [version]$_.Name -ge [version]'10.0.19041.0' -and (Test-Path "$($_.FullName)\um\Windows.h") -and (Test-Path "$kits\Lib\$($_.Name)\um\x64\kernel32.lib") } |
        Sort-Object Name -Descending | Select-Object -First 1
}
if ($sdk) { Write-Host "Windows SDK: $($sdk.Name)" }
else { Write-Warning 'Windows SDK nem talalhato. Visual Studio Installer > Windows 10/11 SDK.' }
if (!$ue) {
    Write-Host 'Inditsd el az Epicben az Unreal Engine 5.6.1-et (Launch), majd futtasd ujra az OVERKILL.bat fajlt, amig az editor nyitva van.'
    Write-Host 'Egyedi mappa eseten CMD pelda: set "UE_ROOT=D:\Epic Games\UE_5.6"'
    exit 2
}
Write-Host "UE 5.6: $ue"
if ($Check) { exit 0 }
try {
    [void][IO.Directory]::CreateDirectory("$PSScriptRoot\Saved")
    Set-Content -LiteralPath $cache -Value $ue -Encoding UTF8
} catch { Write-Warning 'Az UE utvonalat nem sikerult menteni.' }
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
) {
        $roots += $Matches[1]
    }
}
if (Test-Path -LiteralPath $cache) { $roots += Get-Content -LiteralPath $cache -Encoding UTF8 -TotalCount 1 }
$manifests = "$env:ProgramData\Epic\EpicGamesLauncher\Data\Manifests"
foreach ($item in (Get-ChildItem -LiteralPath $manifests -Filter '*.item' -File -ErrorAction SilentlyContinue)) {
    try {
        $info = Get-Content -LiteralPath $item.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($info.LaunchExecutable -match 'UnrealEditor\.exe"$env:ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat"
if (Test-Path -LiteralPath $list) {
    try {
        $apps = (Get-Content -LiteralPath $list -Raw -Encoding UTF8 | ConvertFrom-Json).InstallationList
        foreach ($app in $apps) {
            if ($app.AppName -like 'UE_*') {
                Write-Host "Epic: $($app.AppName) - $($app.InstallLocation)"
                if ($app.AppName -eq 'UE_5.6') { $roots += $app.InstallLocation }
            }
        }
    } catch { Write-Warning "Nem olvashato: $list" }
}
foreach ($disk in [IO.DriveInfo]::GetDrives()) {
    if ($disk.DriveType -eq 'Fixed' -and $disk.IsReady) {
        foreach ($dir in 'Epic Games','Program Files\Epic Games','Games\Epic Games','Games','UnrealEngine','') {
            $roots += "$($disk.Name)$dir\UE_5.6"
        }
    }
}
$ue = $null
foreach ($root in ($roots | Where-Object { $_ } | Select-Object -Unique)) {
    if (!(Test-Path -LiteralPath "$root\Engine\Build\BatchFiles\Build.bat" -PathType Leaf)) { continue }
    try { $v = Get-Content -LiteralPath "$root\Engine\Build\Build.version" -Raw | ConvertFrom-Json }
    catch { Write-Warning "Hianyzo Build.version: $root"; continue }
    if ($v.MajorVersion -ne 5 -or $v.MinorVersion -ne 6) { Write-Warning "Eltero UE verzio: $root"; continue }
    if (!(Test-Path -LiteralPath "$root\Engine\Binaries\Win64\UnrealEditor.exe") -or
        !(Test-Path -LiteralPath "$root\Engine\Binaries\Win64\UnrealEditor-Cmd.exe")) {
        Write-Warning "Hianyos editor: $root"; continue
    }
    $ue = $root
    break
}
$vswhere = [Environment]::GetFolderPath('ProgramFilesX86') + '\Microsoft Visual Studio\Installer\vswhere.exe'
$vs = $null
if (Test-Path -LiteralPath $vswhere) {
    $vs = & $vswhere -products '*' -version '[17.8,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -latest -property installationPath
}
if ($vs) { Write-Host "VS 2022 C++: $vs" }
else { Write-Warning 'VS 2022 C++ nem talalhato. Visual Studio Installer > Game development with C++ (MSVC v143).' }
$kits = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots' -ErrorAction SilentlyContinue).KitsRoot10
$sdk = $null
if ($kits) {
    $sdk = Get-ChildItem "$kits\Include" -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^10\.0\.\d+\.\d+$' -and [version]$_.Name -ge [version]'10.0.19041.0' -and (Test-Path "$($_.FullName)\um\Windows.h") -and (Test-Path "$kits\Lib\$($_.Name)\um\x64\kernel32.lib") } |
        Sort-Object Name -Descending | Select-Object -First 1
}
if ($sdk) { Write-Host "Windows SDK: $($sdk.Name)" }
else { Write-Warning 'Windows SDK nem talalhato. Visual Studio Installer > Windows 10/11 SDK.' }
if (!$ue) {
    Write-Host 'UE 5.6 nem talalhato. Epic Games Launcher > Unreal Engine > Library > + > 5.6 > Install.'
    Write-Host 'Egyedi mappa eseten CMD pelda: set "UE_ROOT=D:\Epic Games\UE_5.6"'
    exit 2
}
Write-Host "UE 5.6: $ue"
if ($Check) { exit 0 }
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
 -or $info.DisplayName -like 'Unreal Engine 5.6*' -or $info.AppName -like 'UE_5.6*') {
            $roots += $info.InstallLocation
        }
    } catch { continue }
}
$list = "$env:ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat"
if (Test-Path -LiteralPath $list) {
    try {
        $apps = (Get-Content -LiteralPath $list -Raw -Encoding UTF8 | ConvertFrom-Json).InstallationList
        foreach ($app in $apps) {
            if ($app.AppName -like 'UE_*') {
                Write-Host "Epic: $($app.AppName) - $($app.InstallLocation)"
                if ($app.AppName -eq 'UE_5.6') { $roots += $app.InstallLocation }
            }
        }
    } catch { Write-Warning "Nem olvashato: $list" }
}
foreach ($disk in [IO.DriveInfo]::GetDrives()) {
    if ($disk.DriveType -eq 'Fixed' -and $disk.IsReady) {
        foreach ($dir in 'Epic Games','Program Files\Epic Games','Games\Epic Games','Games','UnrealEngine','') {
            $roots += "$($disk.Name)$dir\UE_5.6"
        }
    }
}
$ue = $null
foreach ($root in ($roots | Where-Object { $_ } | Select-Object -Unique)) {
    if (!(Test-Path -LiteralPath "$root\Engine\Build\BatchFiles\Build.bat" -PathType Leaf)) { continue }
    try { $v = Get-Content -LiteralPath "$root\Engine\Build\Build.version" -Raw | ConvertFrom-Json }
    catch { Write-Warning "Hianyzo Build.version: $root"; continue }
    if ($v.MajorVersion -ne 5 -or $v.MinorVersion -ne 6) { Write-Warning "Eltero UE verzio: $root"; continue }
    if (!(Test-Path -LiteralPath "$root\Engine\Binaries\Win64\UnrealEditor.exe") -or
        !(Test-Path -LiteralPath "$root\Engine\Binaries\Win64\UnrealEditor-Cmd.exe")) {
        Write-Warning "Hianyos editor: $root"; continue
    }
    $ue = $root
    break
}
$vswhere = [Environment]::GetFolderPath('ProgramFilesX86') + '\Microsoft Visual Studio\Installer\vswhere.exe'
$vs = $null
if (Test-Path -LiteralPath $vswhere) {
    $vs = & $vswhere -products '*' -version '[17.8,18.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -latest -property installationPath
}
if ($vs) { Write-Host "VS 2022 C++: $vs" }
else { Write-Warning 'VS 2022 C++ nem talalhato. Visual Studio Installer > Game development with C++ (MSVC v143).' }
$kits = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots' -ErrorAction SilentlyContinue).KitsRoot10
$sdk = $null
if ($kits) {
    $sdk = Get-ChildItem "$kits\Include" -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^10\.0\.\d+\.\d+$' -and [version]$_.Name -ge [version]'10.0.19041.0' -and (Test-Path "$($_.FullName)\um\Windows.h") -and (Test-Path "$kits\Lib\$($_.Name)\um\x64\kernel32.lib") } |
        Sort-Object Name -Descending | Select-Object -First 1
}
if ($sdk) { Write-Host "Windows SDK: $($sdk.Name)" }
else { Write-Warning 'Windows SDK nem talalhato. Visual Studio Installer > Windows 10/11 SDK.' }
if (!$ue) {
    Write-Host 'UE 5.6 nem talalhato. Epic Games Launcher > Unreal Engine > Library > + > 5.6 > Install.'
    Write-Host 'Egyedi mappa eseten CMD pelda: set "UE_ROOT=D:\Epic Games\UE_5.6"'
    exit 2
}
Write-Host "UE 5.6: $ue"
if ($Check) { exit 0 }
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
