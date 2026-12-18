param([string]$Puerto)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'usb.ps1')
$raiz = Split-Path $PSScriptRoot -Parent
$build = Join-Path $raiz 'firmware/esp32/build'
if (!(Test-Path (Join-Path $build 'flasher_args.json'))) { throw 'Ejecuta compilar.ps1 primero.' }
$puertoReal = Obtener-Puerto $Puerto
Escribir-Firmware (Obtener-PythonFlash $raiz) $puertoReal $build
