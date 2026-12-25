# AgentBox Student based on GoldCage by jidouqie. ASCII for Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$cli = @($args)
if ($cli.Count -eq 1 -and $cli[0] -eq 'config') { $cli = @('setup') }
if ($env:NO_BROWSER -eq '1') { $cli += '--no-open' }
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
$node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
if (!$node -or [int](& $node -p 'parseInt(process.versions.node)') -lt 22) {
    $sha = if ($arch -eq 'arm64') { 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f' } else { '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc' }
    $dist = "node-v24.24.0-win-$arch"
    $node = Join-Path $PWD ".agentbox\tools\$dist\node.exe"
    if (!(Test-Path -LiteralPath $node)) {
        Write-Host 'Downloading Node.js to this project and verifying SHA-256...'
        $toolDir = New-Item -ItemType Directory -Path '.agentbox\tools' -Force
        $zip = Join-Path $toolDir.FullName "$dist.zip"
        try {
            & curl.exe -qfSL --retry 2 "https://nodejs.org/dist/v24.24.0/$dist.zip" -o $zip
            if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $zip).Hash -ne $sha) { throw 'Node.js download or SHA-256 verification failed.' }
            Expand-Archive -LiteralPath $zip -DestinationPath $toolDir.FullName -Force
        } finally { Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue }
    }
}
$env:Path += ";$env:ProgramFiles\Docker\Docker\resources\bin"
if (!(Get-Command docker.exe -ErrorAction SilentlyContinue)) {
    Write-Host 'Installing Docker Desktop. Confirm the installer, terms and system prompts on your PC.'
    if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
        & winget.exe install --exact --id Docker.DockerDesktop --source winget
    } else {
        $target = if ($arch -eq 'arm64') { 'arm64' } else { 'amd64' }
        $file = Join-Path $env:TEMP ("Docker-" + [guid]::NewGuid() + '.exe')
        try {
            & curl.exe -qfSL --retry 2 "https://desktop.docker.com/win/main/$target/Docker%20Desktop%20Installer.exe" -o $file
            if ($LASTEXITCODE -ne 0) { throw 'Could not download Docker Desktop.' }
            $sig = Get-AuthenticodeSignature -LiteralPath $file
            if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'CN="?Docker,? Inc') { throw 'Docker signature check failed.' }
            Start-Process -FilePath $file -ArgumentList 'install' -Wait
        } finally { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue }
    }
    if (!(Get-Command docker.exe -ErrorAction SilentlyContinue)) { throw 'Finish Docker Desktop setup, restart Windows if asked, then run start.bat again.' }
}
& $node agentbox.mjs @cli
exit $LASTEXITCODE
