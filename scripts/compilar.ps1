param([switch]$Configurar)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if ($Configurar) {
        docker compose run --rm esp32-builder idf.py menuconfig
        if ($LASTEXITCODE -ne 0) { throw 'Error al configurar ESP-IDF.' }
    }
    docker compose run --rm -T esp32-builder idf.py build
    if ($LASTEXITCODE -ne 0) { throw 'Error al compilar el firmware.' }
} finally { Pop-Location }
