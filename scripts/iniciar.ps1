param([switch]$Simulador)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $argsCompose = @('compose')
    if ($Simulador) { $argsCompose += @('--profile', 'simulador') }
    & docker @argsCompose up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose no pudo iniciar el laboratorio.' }
    Write-Host 'Tablero: http://localhost:8000/'
    if (!$Simulador -and $env:OS -eq 'Windows_NT' -and (Test-Path -LiteralPath '.iot-local/red.xml')) {
        & .\aprovisionar-esp32.ps1 -VerRed
    }
} finally { Pop-Location }
