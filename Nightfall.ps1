[CmdletBinding()]
param([switch]$VerifyOnly)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$repo = 'szilagyi93/draum-test'
$branch = 'plasma-native'
$buildDir = Join-Path $PSScriptRoot 'build'
$exe = Join-Path $buildDir 'PlasmaCity.exe'
$marker = Join-Path $buildDir 'nightfall.version'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GH_PROMPT_DISABLED = '1'
function Read-CliResult([string]$program, [string[]]$parameters) {
    $out = & $program @parameters
    if ($LASTEXITCODE -ne 0) { throw "$program $($parameters[0]) failed" }
    return ($out -join [Environment]::NewLine).Trim()
}
function Confirm-GameFile([string]$path) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { return $false }
    $stream = [IO.File]::OpenRead($path)
    try { return ($stream.Length -gt 1000000 -and $stream.ReadByte() -eq 77 -and $stream.ReadByte() -eq 90) }
    finally { $stream.Dispose() }
}
try {
    if (Get-Process -Name PlasmaCity -ErrorAction SilentlyContinue) { throw 'Plasma City is already running.' }
    if ((Read-CliResult git @('branch','--show-current')) -ne $branch) { throw 'Run this from the plasma-native branch.' }
    $remote = Read-CliResult git @('remote','get-url','origin')
    if ($remote -notmatch '^(https://github\.com/|git@github\.com:)szilagyi93/draum-test(\.git)?/?$') { throw 'Unexpected origin.' }
    try {
        Write-Host '[1/3] Updating plasma-native...'
        Read-CliResult git @('pull','--ff-only','origin',$branch)
        Write-Host '[2/3] Checking Windows builds...'
        $runs = Read-CliResult gh @('run','list','--repo',$repo,'--branch',$branch,'--event','push','--status','success','--limit','10','--json','databaseId,headSha,workflowName') | ConvertFrom-Json
        $selected = $null
        foreach ($run in $runs) {
            if ($run.workflowName -ne 'Plasma City Windows') { continue }
            & git merge-base --is-ancestor $run.headSha HEAD
            if ($LASTEXITCODE -eq 0) { $selected = $run; break }
        }
        if (!$selected) { throw 'No compatible build yet.' }
        $version = [string]$selected.databaseId
        $saved = if (Test-Path -LiteralPath $marker) { Get-Content -LiteralPath $marker -First 1 } else { '' }
        if ($saved -ne $version -or !(Confirm-GameFile $exe)) {
            [IO.Directory]::CreateDirectory($buildDir) | Out-Null
            $stage = Join-Path $buildDir ([guid]::NewGuid().ToString('N'))
            try {
                Read-CliResult gh @('run','download',$version,'--repo',$repo,'--name','PlasmaCity-Windows','--dir',$stage)
                $candidate = Join-Path $stage 'PlasmaCity.exe'
                if (!(Confirm-GameFile $candidate)) { throw 'Incomplete download.' }
                if (Test-Path -LiteralPath $exe) {
                    [IO.File]::Replace($candidate,$exe,(Join-Path $buildDir 'PlasmaCity.previous.exe'))
                } else { [IO.File]::Move($candidate,$exe) }
                Set-Content -LiteralPath $marker -Value $version -Encoding ASCII
            } finally {
                if ((Split-Path $stage -Parent) -eq $buildDir -and (Test-Path -LiteralPath $stage)) {
                    Remove-Item -LiteralPath $stage -Recurse -Force
                }
            }
        }
        Write-Host "Windows build $version ready."
    } catch {
        if ($VerifyOnly -or !(Confirm-GameFile $exe)) { throw }
        Write-Warning "$_ - starting installed version."
    }
    if (!$VerifyOnly) {
        Write-Host '[3/3] Launching Nightfall...'
        Start-Process -FilePath $exe -WorkingDirectory $buildDir
    }
} catch {
    Write-Host "$_  Check git, gh auth status and your network." -ForegroundColor Red
    exit 1
}
