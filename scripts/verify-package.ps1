[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $Archive,
    [Parameter(Mandatory = $true)]
    [string] $ExpectedRuntime,
    [switch] $SmokeTest
)

$ErrorActionPreference = "Stop"
$archivePath = (Resolve-Path $Archive).Path
$extractPath = Join-Path ([IO.Path]::GetTempPath()) "groovesketch-verify-$([Guid]::NewGuid().ToString("N"))"
New-Item -ItemType Directory -Path $extractPath | Out-Null

try {
    if ($archivePath.EndsWith(".zip")) {
        Expand-Archive -Path $archivePath -DestinationPath $extractPath
    } elseif ($archivePath.EndsWith(".tar.gz")) {
        & tar -xzf $archivePath -C $extractPath
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to extract '$archivePath'."
        }
    } else {
        throw "Unsupported archive: $archivePath"
    }

    $bundleRoots = @(Get-ChildItem -Path $extractPath -Directory)
    if ($bundleRoots.Count -ne 1) {
        throw "Archive must contain exactly one top-level bundle directory."
    }
    $bundle = $bundleRoots[0].FullName
    $required = @(
        "README.txt",
        "LICENSE",
        "LICENSING.md",
        "wwwroot/index.html",
        $(if ($ExpectedRuntime -like "win-*") {
            "GrooveSketch.exe"
        } else {
            "GrooveSketch"
        }),
        $(if ($ExpectedRuntime -like "win-*") {
            "Start GrooveSketch.cmd"
        } elseif ($ExpectedRuntime -like "osx-*") {
            "Start GrooveSketch.command"
        } else {
            "Start GrooveSketch.sh"
        })
    )

    foreach ($relativePath in $required) {
        if (-not (Test-Path -LiteralPath (Join-Path $bundle $relativePath))) {
            throw "Release bundle is missing '$relativePath'."
        }
    }

    if ($SmokeTest) {
        $executable = Join-Path $bundle $(if ($ExpectedRuntime -like "win-*") {
            "GrooveSketch.exe"
        } else {
            "GrooveSketch"
        })
        $url = "http://127.0.0.1:5099"
        $process = Start-Process -FilePath $executable -ArgumentList @(
            "--urls", $url,
            "--LocalApp:OpenBrowserOnStart=false"
        ) -WorkingDirectory $bundle -NoNewWindow -PassThru

        try {
            $health = $null
            for ($attempt = 0; $attempt -lt 40; $attempt++) {
                Start-Sleep -Milliseconds 250
                try {
                    $health = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 2
                    break
                } catch {
                    if ($process.HasExited) {
                        throw "GrooveSketch exited with code $($process.ExitCode) during smoke testing."
                    }
                }
            }
            if ($null -eq $health -or $health.status -ne "healthy") {
                throw "The packaged API did not become healthy."
            }
            $page = Invoke-WebRequest -Uri "$url/" -TimeoutSec 5
            if ($page.StatusCode -ne 200 -or $page.Content -notmatch "<!doctype html") {
                throw "The packaged frontend did not serve its index page."
            }
        } finally {
            if (-not $process.HasExited) {
                Stop-Process -Id $process.Id -Force
                $process.WaitForExit()
            }
        }
    }

    Write-Host "Verified $([IO.Path]::GetFileName($archivePath)) ($ExpectedRuntime)."
} finally {
    Remove-Item -LiteralPath $extractPath -Recurse -Force
}
