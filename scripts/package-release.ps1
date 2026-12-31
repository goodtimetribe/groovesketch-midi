[CmdletBinding()]
param(
    [string] $Version = "0.0.0-local",
    [string] $Runtime,
    [switch] $AllSupported,
    [switch] $SmokeTest
)

$ErrorActionPreference = "Stop"
$supportedRuntimes = @("win-x64", "osx-x64", "osx-arm64", "linux-x64", "linux-arm64")
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$webRoot = Join-Path $repoRoot "src/GrooveSketch.Web"
$frontendDist = Join-Path $webRoot "dist"
$apiProject = Join-Path $repoRoot "src/GrooveSketch.Api/GrooveSketch.Api.csproj"
$artifacts = Join-Path $repoRoot "artifacts"
$launchers = Join-Path $PSScriptRoot "launchers"
$verifyScript = Join-Path $PSScriptRoot "verify-package.ps1"
$normalizedVersion = $Version.TrimStart("v")

function New-UnixArchive {
    param(
        [Parameter(Mandatory = $true)]
        [string] $StagePath,
        [Parameter(Mandatory = $true)]
        [string] $BundleName,
        [Parameter(Mandatory = $true)]
        [string] $ArchivePath
    )

    $directoryMode = [System.IO.UnixFileMode]::UserRead -bor
        [System.IO.UnixFileMode]::UserWrite -bor
        [System.IO.UnixFileMode]::UserExecute -bor
        [System.IO.UnixFileMode]::GroupRead -bor
        [System.IO.UnixFileMode]::GroupExecute -bor
        [System.IO.UnixFileMode]::OtherRead -bor
        [System.IO.UnixFileMode]::OtherExecute
    $fileMode = [System.IO.UnixFileMode]::UserRead -bor
        [System.IO.UnixFileMode]::UserWrite -bor
        [System.IO.UnixFileMode]::GroupRead -bor
        [System.IO.UnixFileMode]::OtherRead
    $executableMode = $fileMode -bor
        [System.IO.UnixFileMode]::UserExecute -bor
        [System.IO.UnixFileMode]::GroupExecute -bor
        [System.IO.UnixFileMode]::OtherExecute
    $relativeRoot = ([IO.Path]::GetFullPath($StagePath) + [IO.Path]::DirectorySeparatorChar).Length

    $archiveStream = [IO.File]::Create($ArchivePath)
    try {
        $gzip = [IO.Compression.GZipStream]::new(
            $archiveStream,
            [IO.Compression.CompressionLevel]::Optimal,
            $false)
        try {
            $tar = [System.Formats.Tar.TarWriter]::new(
                $gzip,
                [System.Formats.Tar.TarEntryFormat]::Pax,
                $false)
            try {
                $rootEntry = [System.Formats.Tar.PaxTarEntry]::new(
                    [System.Formats.Tar.TarEntryType]::Directory,
                    "$BundleName/")
                $rootEntry.Mode = $directoryMode
                $tar.WriteEntry($rootEntry)

                foreach ($directory in Get-ChildItem -LiteralPath $StagePath -Directory -Recurse) {
                    $relativePath = $directory.FullName.Substring($relativeRoot).Replace("\", "/")
                    $entry = [System.Formats.Tar.PaxTarEntry]::new(
                        [System.Formats.Tar.TarEntryType]::Directory,
                        "$BundleName/$relativePath/")
                    $entry.Mode = $directoryMode
                    $tar.WriteEntry($entry)
                }

                foreach ($file in Get-ChildItem -LiteralPath $StagePath -File -Recurse) {
                    $relativePath = $file.FullName.Substring($relativeRoot).Replace("\", "/")
                    $entry = [System.Formats.Tar.PaxTarEntry]::new(
                        [System.Formats.Tar.TarEntryType]::RegularFile,
                        "$BundleName/$relativePath")
                    $entry.Mode = if ($file.Name -in @("GrooveSketch", "Start GrooveSketch.sh", "Start GrooveSketch.command")) {
                        $executableMode
                    } else {
                        $fileMode
                    }
                    $entry.DataStream = [IO.File]::OpenRead($file.FullName)
                    try {
                        $tar.WriteEntry($entry)
                    } finally {
                        $entry.DataStream.Dispose()
                    }
                }
            } finally {
                $tar.Dispose()
            }
        } finally {
            $gzip.Dispose()
        }
    } finally {
        $archiveStream.Dispose()
    }
}

if ($AllSupported) {
    $runtimes = $supportedRuntimes
} elseif ([string]::IsNullOrWhiteSpace($Runtime)) {
    $os = if ([System.Runtime.InteropServices.RuntimeInformation]::IsOSPlatform(
        [System.Runtime.InteropServices.OSPlatform]::Windows)) {
        "win"
    } elseif ([System.Runtime.InteropServices.RuntimeInformation]::IsOSPlatform(
        [System.Runtime.InteropServices.OSPlatform]::OSX)) {
        "osx"
    } else {
        "linux"
    }
    $architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
    $runtimes = @("$os-$architecture")
} else {
    $runtimes = @($Runtime)
}

foreach ($rid in $runtimes) {
    if ($rid -notin $supportedRuntimes) {
        throw "Unsupported runtime '$rid'. Supported runtimes: $($supportedRuntimes -join ', ')."
    }
}

New-Item -ItemType Directory -Path $artifacts -Force | Out-Null
Push-Location $webRoot
try {
    & npm ci --no-audit --fund=false
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
} finally {
    Pop-Location
}

foreach ($rid in $runtimes) {
    $bundleName = "GrooveSketch-MIDI-v$normalizedVersion-$rid"
    $publishPath = Join-Path ([IO.Path]::GetTempPath()) "groovesketch-publish-$rid-$([Guid]::NewGuid().ToString("N"))"
    $stagePath = Join-Path $artifacts $bundleName
    $extension = if ($rid -like "win-*") { ".zip" } else { ".tar.gz" }
    $archivePath = Join-Path $artifacts "$bundleName$extension"

    if ((Test-Path $stagePath) -or (Test-Path $archivePath)) {
        throw "Release output already exists for ${rid}: $archivePath"
    }

    try {
        New-Item -ItemType Directory -Path $publishPath, $stagePath -Force | Out-Null
        & dotnet publish $apiProject `
            --configuration Release `
            --runtime $rid `
            --self-contained true `
            --output $publishPath `
            "-p:Version=$normalizedVersion" `
            "-p:PublishSingleFile=true" `
            "-p:IncludeNativeLibrariesForSelfExtract=true" `
            "-p:DebugType=None" `
            "-p:DebugSymbols=false" `
            "-p:FrontendPublishDirectory=$frontendDist"
        if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed for $rid." }

        Copy-Item -Path (Join-Path $publishPath "*") -Destination $stagePath -Recurse
        $publishedExecutable = if ($rid -like "win-*") {
            Join-Path $publishPath "BasslineGenerator.Api.exe"
        } else {
            Join-Path $publishPath "BasslineGenerator.Api"
        }
        if (-not (Test-Path $publishedExecutable)) {
            throw "The self-contained executable was not produced for $rid."
        }
        $executableName = if ($rid -like "win-*") { "GrooveSketch.exe" } else { "GrooveSketch" }
        Move-Item -LiteralPath (Join-Path $stagePath ([IO.Path]::GetFileName($publishedExecutable))) `
            -Destination (Join-Path $stagePath $executableName)

        $launcherName = if ($rid -like "win-*") {
            "Start GrooveSketch.cmd"
        } elseif ($rid -like "osx-*") {
            "Start GrooveSketch.command"
        } else {
            "Start GrooveSketch.sh"
        }
        Copy-Item -LiteralPath (Join-Path $launchers $launcherName) -Destination $stagePath
        Copy-Item -LiteralPath (Join-Path $repoRoot "LICENSE") -Destination $stagePath
        Copy-Item -LiteralPath (Join-Path $repoRoot "LICENSING.md") -Destination $stagePath

        @"
GrooveSketch MIDI $normalizedVersion ($rid)

Run "$launcherName" to start GrooveSketch and open it in your browser.
No .NET, Node.js, or compilation is required.

The local application uses http://127.0.0.1:5080 and stores no generated
MIDI or request data on disk. Keep this terminal/window open while using it.
"@ | Set-Content -LiteralPath (Join-Path $stagePath "README.txt") -Encoding utf8

        if ($rid -like "win-*") {
            Compress-Archive -Path $stagePath -DestinationPath $archivePath
        } else {
            New-UnixArchive -StagePath $stagePath -BundleName $bundleName -ArchivePath $archivePath
        }

        Remove-Item -LiteralPath $stagePath -Recurse -Force
        & "$PSHOME/pwsh" -NoProfile -File $verifyScript `
            -Archive $archivePath `
            -ExpectedRuntime $rid
        if ($LASTEXITCODE -ne 0) { throw "Package verification failed for $rid." }
        if ($SmokeTest) {
            & "$PSHOME/pwsh" -NoProfile -File $verifyScript `
                -Archive $archivePath `
                -ExpectedRuntime $rid `
                -SmokeTest
            if ($LASTEXITCODE -ne 0) { throw "Package smoke test failed for $rid." }
        }

        $hash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $([IO.Path]::GetFileName($archivePath))" |
            Set-Content -LiteralPath "$archivePath.sha256" -Encoding ascii
    } finally {
        Remove-Item -LiteralPath $publishPath -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path $stagePath) {
            Remove-Item -LiteralPath $stagePath -Recurse -Force
        }
    }
}

Write-Host "Release packages are available in $artifacts"
