param([ValidateSet('Start', 'Stop', 'Restart')][string]$Action = 'Start',
      [ValidateSet('default','local-preview')][string]$Profile = 'default')

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDirectory = Join-Path $projectRoot 'backend'
$runtimeDirectory = Join-Path $projectRoot '.local'
$runtimeJar = Join-Path $runtimeDirectory 'backend-runtime.jar'
New-Item -ItemType Directory -Force -Path $runtimeDirectory | Out-Null
. (Join-Path $PSScriptRoot 'Local-WebRuntime.ps1')

# An exclusive file handle serializes our launchers, including the time before
# Spring Boot binds its port. A crashed script releases the handle automatically.
try {
    $lifecycleLock = [System.IO.File]::Open((Join-Path $runtimeDirectory 'backend.lifecycle.lock'),
        [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
} catch { throw 'Another backend start/stop operation is running. Wait for it to finish.' }

try {
    $backend = if (Test-Up24LocalPort 8080) { Find-Up24Backend -ProjectRoot $projectRoot }
    if ($backend -and $Action -eq 'Start') {
        Wait-Up24Backend -TimeoutSeconds 30
        Write-Output "Backend already running and healthy: http://127.0.0.1:8080 (PID $($backend.Id))."
        return
    }
    if ($Action -ne 'Stop') {
        $mavenPath = (Get-Command mvn.cmd -ErrorAction Stop).Source
        $javaPath = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin/java.exe' }
            else { (Get-Command java.exe -ErrorAction Stop).Source }
        if (-not (Test-Path -LiteralPath $javaPath -PathType Leaf)) {
            throw 'Set JAVA_HOME to a JDK with bin/java.exe before launching the backend.'
        }
        # Build before stopping a healthy instance so a packaging error leaves it available.
        Push-Location $backendDirectory
        try {
            & $mavenPath -q '-Dmaven.test.skip=true' package
            if ($LASTEXITCODE -ne 0) { throw 'Backend packaging failed. Review the Maven output.' }
        } finally { Pop-Location }
        $pom = [xml](Get-Content -LiteralPath (Join-Path $backendDirectory 'pom.xml') -Raw)
        $packageName = '{0}-{1}.jar' -f $pom.project.artifactId, $pom.project.version
        $builtJar = Join-Path (Join-Path $backendDirectory 'target') $packageName
        if (-not (Test-Path -LiteralPath $builtJar -PathType Leaf)) {
            throw "The backend build did not produce $packageName."
        }
    }
    if ($backend) {
        Stop-Up24VerifiedProcess -Verified $backend
        $releaseDeadline = [DateTime]::UtcNow.AddSeconds(10)
        while ((Test-Up24LocalPort 8080) -and [DateTime]::UtcNow -lt $releaseDeadline) {
            Start-Sleep -Milliseconds 250
        }
        if (Test-Up24LocalPort 8080) { throw 'Port 8080 is still occupied after stopping the verified backend.' }
        Remove-Item -LiteralPath (Join-Path $runtimeDirectory 'backend.pid') -ErrorAction SilentlyContinue
        Write-Output "Stopped this repository's backend (PID $($backend.Id))."
    } elseif ($Action -eq 'Stop') {
        Write-Output 'The backend is already stopped.'
    }
    if ($Action -eq 'Stop') { return }

    & (Join-Path $PSScriptRoot 'Start-LocalDatabase.ps1')
    if (Test-Up24LocalPort 8080) { throw 'A process claimed port 8080 during backend setup.' }
    # Keep the running JAR outside target so Maven can replace its build output.
    Copy-Item -LiteralPath $builtJar -Destination $runtimeJar -Force
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $stdout = Join-Path $runtimeDirectory "backend-$stamp.out.log"
    $stderr = Join-Path $runtimeDirectory "backend-$stamp.err.log"
    $launch = @{
        FilePath = $javaPath
        ArgumentList = @('-jar', ('"' + $runtimeJar + '"'), '--server.port=8080', "--spring.profiles.active=$Profile")
        WorkingDirectory = $backendDirectory
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = $stdout
        RedirectStandardError = $stderr
    }
    $launcher = Start-Process @launch
    Write-Output "Starting backend. Logs: $stdout and $stderr"
    try {
        Wait-Up24Backend -Launcher $launcher
        $backend = Find-Up24Backend -ProjectRoot $projectRoot
        if ($backend.Id -ne $launcher.Id) { throw 'A different process answered on port 8080.' }
    } catch {
        Stop-Up24VerifiedProcess -Verified $launcher
        throw
    }
    $backend.Id | Set-Content -LiteralPath (Join-Path $runtimeDirectory 'backend.pid')
    Write-Output "Backend ready: http://127.0.0.1:8080 (PID $($backend.Id))."
} finally { $lifecycleLock.Dispose() }
